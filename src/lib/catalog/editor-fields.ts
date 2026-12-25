/**
 * The product editor's fields ("Ürün Ekle" and "Düzenle") — client-safe: the
 * screen and the server run the same checks. The names are the ones of
 * product_editor_state / save_product_editor (migration 0029): a save names
 * only the fields that were changed, so nothing else of the product is touched.
 */

import { isCodeProductSlug, slugify, standardOptionLabel, variantKindFor, type DeliveryType } from "../data";
import { checkDetails, EMPTY_ALLERGENS, parseAllergenCell, type AllergenInfo } from "./allergens";
import {
  isCategory,
  isUuid,
  isValidPrice,
  OPTION_LABEL_MAX,
  optionFits,
  optionListProblem,
  OWN_OPTION_KEY,
  PRODUCT_LIMITS,
  productSlug,
  publishProblems,
} from "./rules";
import { BRANCH_IDS, type BranchId, type ProductStatus } from "./types";
import { DERIVED_WEIGHT_KEYS, KG_KEY, RETIRED_SIZE_KEYS } from "./weight";
import { isWorldCountry, WORLD_NOTE_MAX, type WorldCountry } from "./world-flavours";

/** `on: false` — kept with its price, but not for sale */
export type EditorOption = { key: string; label: string | null; price: number | null; on: boolean };
/** a further photo; `option`: shown while that option is chosen */
export type EditorPhoto = { image: string; alt: string | null; option: string | null };
export type EditorAllergens = Required<AllergenInfo>;
export type EditorBadges = { chef: boolean; bestseller: boolean; world: { country: WorldCountry | null; note: string | null } | null };

/** Every field a product has in the panel. null (or an empty list) = not filled in: the site's own rule applies. */
export type EditorFields = {
  name: string;
  categorySlug: string | null;
  shortDescription: string;
  longDescription: string | null;
  published: boolean;
  displayOrder: number | null;
  isNew: boolean;
  isGift: boolean;
  productCode: string | null;
  ingredients: string | null;
  allergens: EditorAllergens;
  /** the older free-text note */
  allergenNote: string | null;
  storageInfo: string | null;
  infoNote: string | null;
  salesUnit: string | null;
  options: EditorOption[];
  defaultOption: string | null;
  imageId: string | null;
  imageAlt: string | null;
  gallery: EditorPhoto[];
  /** the text labels; the three badges are `badges` */
  labelIds: string[];
  badges: EditorBadges;
  campaignIds: string[];
  cakeMessage: boolean;
  card: boolean | null;
  candle: boolean | null;
  orderNote: boolean | null;
  deliveryType: DeliveryType | null;
  deliveryNote: string | null;
  branchStock: Partial<Record<BranchId, boolean>>;
  seoTitle: string | null;
  seoDescription: string | null;
};

export type EditorField = keyof EditorFields;

/** What the editor only shows. */
export type EditorMeta = {
  id: string;
  slug: string;
  /** published once: the address no longer follows the name */
  slugLocked: boolean;
  status: ProductStatus;
  createdAt: string;
  createdBy: string | null;
  updatedAt: string;
  updatedBy: string | null;
  publishedAt: string | null;
  /** photo id -> address */
  images: Record<string, string>;
};

export type EditorState = { fields: EditorFields; meta: EditorMeta };

/** What the connected database can store. */
export type EditorSupport = {
  /** migration 0029: every field; without it only the ones that existed before it */
  full: boolean;
  /** 0027: a product's campaigns are known */
  campaigns: boolean;
  /** 0028: the country and story of Dünya Lezzetleri can be changed */
  country: boolean;
};

export type EditorErrors = Partial<Record<EditorField | "form", string>>;

export const EDITOR_LIMITS = {
  longDescription: 4000,
  storageInfo: 1000,
  infoNote: 1000,
  deliveryNote: 1000,
  salesUnit: 20,
  imageAlt: 160,
  seoTitle: 120,
  seoDescription: 320,
  displayOrder: 9999,
  options: 12,
  photos: 40,
  ownAllergens: 12,
  ownAllergenMin: 2,
  ownAllergenMax: 60,
} as const;

/** A product as it starts in "Ürün Ekle". */
export const NEW_PRODUCT: EditorFields = {
  name: "",
  categorySlug: null,
  shortDescription: "",
  longDescription: null,
  published: false,
  displayOrder: null,
  isNew: false,
  isGift: false,
  productCode: null,
  ingredients: null,
  allergens: { ...EMPTY_ALLERGENS, customContains: [], customMayContain: [] },
  allergenNote: null,
  storageInfo: null,
  infoNote: null,
  salesUnit: null,
  options: [],
  defaultOption: null,
  imageId: null,
  imageAlt: null,
  gallery: [],
  labelIds: [],
  badges: { chef: false, bestseller: false, world: null },
  campaignIds: [],
  cakeMessage: false,
  card: null,
  candle: null,
  orderNote: null,
  deliveryType: null,
  deliveryNote: null,
  branchStock: {},
  seoTitle: null,
  seoDescription: null,
};

/* -------------------------------------------------------------------------- */
/* what changed                                                                */
/* -------------------------------------------------------------------------- */

/** The same value, whatever the order of an object's keys (the database sorts them its own way). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
}

export const changedFields = (from: EditorFields, to: EditorFields): EditorField[] =>
  (Object.keys(NEW_PRODUCT) as EditorField[]).filter((k) => !sameValue(from[k], to[k]));

export function pickFields(fields: EditorFields, keys: readonly EditorField[]): Partial<EditorFields> {
  return Object.fromEntries(keys.map((k) => [k, fields[k]])) as Partial<EditorFields>;
}

/** The fields migration 0029 brings; without it they can't be stored. */
export const UPDATE_FIELDS: ReadonlySet<EditorField> = new Set<EditorField>([
  "longDescription", "displayOrder", "storageInfo", "infoNote", "salesUnit", "defaultOption", "imageAlt", "gallery", "campaignIds",
  "card", "candle", "orderNote", "deliveryType", "deliveryNote", "seoTitle", "seoDescription",
]);

/** Does this change need migration 0029? (one of its fields, an allergen in one's own words, an option off sale) */
export function needsUpdate(to: Partial<EditorFields>): boolean {
  return (
    (Object.keys(to) as EditorField[]).some((k) => UPDATE_FIELDS.has(k)) ||
    Boolean(to.allergens && to.allergens.customContains.length + to.allergens.customMayContain.length > 0) ||
    Boolean(to.options?.some((o) => !o.on)) ||
    (to.options?.length ?? 0) > 6
  );
}

/* -------------------------------------------------------------------------- */
/* options                                                                     */
/* -------------------------------------------------------------------------- */

/** What the customer can choose from: the options on sale, 500 g and 750 g along with 1 kg. */
export function sellableKeys(options: readonly EditorOption[]): string[] {
  const on = options.filter((o) => o.on && o.key !== "").map((o) => o.key);
  return on.includes(KG_KEY) ? [...on.filter((k) => k !== KG_KEY), ...DERIVED_WEIGHT_KEYS, KG_KEY] : on;
}

/**
 * How a product is sold, read from its options: one price, by the kilogram
 * (1 kg stored, 500 g and 750 g worked out), or a list to choose from.
 */
export type SellingWay = "single" | "weight" | "list";

export function sellingWay(options: readonly EditorOption[], categorySlug: string | null): SellingWay {
  const on = options.filter((o) => o.on);
  if (on.length === 1 && on[0].key === "") return "single";
  if (on.length === 1 && on[0].key === KG_KEY) return "weight";
  if (options.length > 0) return "list";
  const kind = categorySlug ? variantKindFor(categorySlug) : "none";
  return kind === "none" ? "single" : kind === "weight" ? "weight" : "list";
}

/** A key for an option in Merkez's own words: made from its name once, kept when it is renamed. */
export function optionKeyFor(label: string, options: readonly EditorOption[]): string {
  const base = slugify(label).slice(0, 34).replace(/^-+|-+$/g, "") || "secenek";
  const taken = (k: string) => options.some((o) => o.key === k) || sizeKeyIsReserved(k);
  for (let n = 1; ; n++) {
    const key = n === 1 ? base : `${base}-${n}`;
    if (!taken(key)) return key;
  }
}
const sizeKeyIsReserved = (k: string) => k === KG_KEY || DERIVED_WEIGHT_KEYS.has(k) || RETIRED_SIZE_KEYS.has(k) || standardOptionLabel(k) !== null;

/** What the single price is called once it stands in a list. */
const singleName = (salesUnit: string | null) => salesUnit ?? "Adet";

/** The single price can't stand beside other options: it becomes one of them, with a name. */
export function inList(options: readonly EditorOption[], salesUnit: string | null): EditorOption[] {
  return options.map((o) => (o.key === "" && o.on ? { ...o, key: optionKeyFor(singleName(salesUnit), options), label: singleName(salesUnit) } : o));
}

/**
 * The options of a product sold another way. A lone price goes along; what no
 * longer fits stays off sale with its price (`keepOff` false: it is left out,
 * for a database that can't keep it).
 */
export function sellAs(way: SellingWay, options: readonly EditorOption[], salesUnit: string | null, keepOff: boolean): EditorOption[] {
  if (way === "list") return inList(options, salesUnit);
  const key = way === "single" ? "" : KG_KEY;
  const on = options.filter((o) => o.on);
  const moved = on.length === 1 && (on[0].key === "" || on[0].key === KG_KEY) ? on[0] : null;
  const main: EditorOption = { key, label: null, price: moved?.price ?? options.find((o) => o.key === key)?.price ?? null, on: true };
  const rest = options.filter((o) => o !== moved && o.key !== key);
  return [main, ...(keepOff ? rest.map((o) => ({ ...o, on: false })) : [])];
}

/** Another category: an option that went by the old category's name for it keeps that name as its own. */
export function withCategory(options: readonly EditorOption[], categorySlug: string | null): EditorOption[] {
  return options.map((o) => {
    if (o.label || !categorySlug || optionFits(categorySlug, { key: o.key })) return o;
    const label = standardOptionLabel(o.key);
    return label ? { ...o, label } : o;
  });
}

/** The further photos once the options changed: one of an option that is gone becomes one of the product's own. */
export function photosFor(options: readonly EditorOption[], { gallery, imageId }: Pick<EditorFields, "gallery" | "imageId">): EditorPhoto[] {
  const known = new Set([...options.map((o) => o.key), ...sellableKeys(options)]);
  const loose = (g: EditorPhoto) => g.option === null || !known.has(g.option);
  return gallery.flatMap((g, i) => {
    if (!loose(g) || g.option === null) return [g];
    // already the main photo, or among the product's own ones
    if (g.image === imageId || gallery.some((x, j) => x.image === g.image && (x.option === null || (j < i && loose(x))))) return [];
    return [{ ...g, option: null }];
  });
}

/** The options on sale, as a product stores them. */
export const sizesOf = (options: readonly EditorOption[]) =>
  options.filter((o) => o.on).map((o) => ({ key: o.key, price: o.price, ...(o.label ? { label: o.label } : {}) }));

/* -------------------------------------------------------------------------- */
/* checks                                                                      */
/* -------------------------------------------------------------------------- */

class FieldProblem extends Error {}
function refuse(message: string): never {
  throw new FieldProblem(message);
}

const INVALID = "Geçersiz bilgi; alanı yeniden doldurun.";

const textOf = (v: unknown): string => (v === null || v === undefined ? "" : typeof v === "string" ? v : refuse(INVALID));
const within = (t: string, max: number, name: string): string => (t.length <= max ? t : refuse(`${name} en fazla ${max} karakter olabilir (şu an ${t.length}).`));
/** one line, spaces tidied */
const line = (v: unknown, max: number, name: string) => within(textOf(v).replace(/\s+/g, " ").trim(), max, name);
/** several lines: paragraphs stay, spaces are tidied */
const paragraphs = (v: unknown, max: number, name: string) =>
  within(textOf(v).replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), max, name) || null;
const flag = (v: unknown): boolean => (typeof v === "boolean" ? v : refuse(INVALID));
const maybeFlag = (v: unknown): boolean | null => (v === null ? null : flag(v));
const ids = (v: unknown, max: number): string[] => {
  if (!Array.isArray(v) || !v.every(isUuid) || v.length > max) refuse(INVALID);
  return [...new Set(v as string[])];
};

const lower = (s: string) => s.toLocaleLowerCase("tr");

/** Allergens in Merkez's own words; one the list already has is chosen there. */
function ownAllergens(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) refuse(INVALID);
  const names = v.map((x) => line(x, EDITOR_LIMITS.ownAllergenMax, "Özel alerjen adı"));
  for (const name of names) {
    if (name.length < EDITOR_LIMITS.ownAllergenMin) refuse(`Özel alerjen adı en az ${EDITOR_LIMITS.ownAllergenMin} karakter olmalı.`);
    const known = parseAllergenCell(name);
    if (known.unknown.length === 0) refuse(`“${name}” listede var; listeden seçin.`);
  }
  if (new Set(names.map(lower)).size !== names.length) refuse("Aynı özel alerjen iki kez yazılmış.");
  if (names.length > EDITOR_LIMITS.ownAllergens) refuse(`En fazla ${EDITOR_LIMITS.ownAllergens} özel alerjen eklenebilir.`);
  return names;
}

const CHECKS: { [K in EditorField]: (v: unknown) => EditorFields[K] } = {
  name(v) {
    const name = line(v, PRODUCT_LIMITS.nameMax, "Ürün adı");
    if (name.length < PRODUCT_LIMITS.nameMin || !productSlug(name)) refuse(`Ürün adı ${PRODUCT_LIMITS.nameMin}–${PRODUCT_LIMITS.nameMax} karakter olmalı.`);
    if (isCodeProductSlug(productSlug(name))) refuse("Bu adla bir ürün zaten var.");
    return name;
  },
  categorySlug: (v) => (v === null || v === "" ? null : isCategory(v) ? v : refuse("Geçerli bir kategori seçin.")),
  shortDescription: (v) => line(v, PRODUCT_LIMITS.shortMax, "Kısa açıklama"),
  longDescription: (v) => paragraphs(v, EDITOR_LIMITS.longDescription, "Ürün açıklaması"),
  published: flag,
  displayOrder: (v) =>
    v === null ? null : typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= EDITOR_LIMITS.displayOrder ? v : refuse(`Gösterim sırası 1–${EDITOR_LIMITS.displayOrder} arasında bir tam sayı olmalı.`),
  isNew: flag,
  isGift: flag,
  productCode(v) {
    const r = checkDetails({ productCode: v });
    return r.ok ? r.value.productCode : refuse(r.errors.productCode ?? INVALID);
  },
  ingredients(v) {
    const r = checkDetails({ ingredients: textOf(v) });
    return r.ok ? r.value.ingredients : refuse(r.errors.ingredients ?? INVALID);
  },
  allergens(v) {
    const own = (v && typeof v === "object" ? v : {}) as { customContains?: unknown; customMayContain?: unknown };
    const r = checkDetails({ allergens: v });
    if (!r.ok) refuse(r.errors.warning ?? r.errors.allergens ?? INVALID);
    const { allergens } = (r as { value: { allergens: AllergenInfo } }).value;
    const customContains = ownAllergens(own.customContains);
    // "içerir" wins, as for the others
    const customMayContain = ownAllergens(own.customMayContain).filter((x) => !customContains.some((y) => lower(x) === lower(y)));
    if (allergens.status === "unknown" && customContains.length + customMayContain.length > 0) refuse("Alerjen eklemek için önce “Alerjen bilgisi girildi” seçeneğini işaretleyin.");
    return { ...allergens, customContains, customMayContain };
  },
  allergenNote: (v) => line(v, PRODUCT_LIMITS.allergensMax, "Alerjen notu") || null,
  storageInfo: (v) => paragraphs(v, EDITOR_LIMITS.storageInfo, "Saklama koşulları"),
  infoNote: (v) => paragraphs(v, EDITOR_LIMITS.infoNote, "Ürün bilgilendirmesi"),
  salesUnit: (v) => line(v, EDITOR_LIMITS.salesUnit, "Satış birimi") || null,
  options(v) {
    if (!Array.isArray(v)) refuse(INVALID);
    const list = (v as unknown[]).map((raw): EditorOption => {
      const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      if (typeof o.key !== "string" || (o.key !== "" && !OWN_OPTION_KEY.test(o.key)) || typeof o.on !== "boolean") refuse(INVALID);
      const label = line(o.label, OPTION_LABEL_MAX, "Seçenek adı") || null;
      const price = o.price ?? null;
      if (price !== null && !isValidPrice(price)) {
        refuse(`${label ?? "Seçenek"} fiyatı 0'dan büyük, en fazla ${PRODUCT_LIMITS.maxPrice.toLocaleString("tr-TR")} TL ve en fazla iki ondalık olmalı.`);
      }
      return { key: o.key as string, label, price: price as number | null, on: o.on as boolean };
    });
    if (list.length > EDITOR_LIMITS.options) refuse(`Bir üründe en fazla ${EDITOR_LIMITS.options} seçenek olabilir.`);
    if (new Set(list.map((o) => o.key)).size !== list.length) refuse("Aynı seçenek iki kez eklenmiş.");
    const names = list.flatMap((o) => (o.label ? [lower(o.label)] : []));
    if (new Set(names).size !== names.length) refuse("İki seçeneğin adı aynı.");
    const problem = optionListProblem(list.filter((o) => o.on)) ?? optionListProblem(list.filter((o) => !o.on));
    return problem ? refuse(problem) : list;
  },
  defaultOption: (v) => (v === null || v === "" ? null : typeof v === "string" && OWN_OPTION_KEY.test(v) ? v : refuse(INVALID)),
  imageId: (v) => (v === null || v === "" ? null : isUuid(v) ? v : refuse("Görsel geçersiz; yeniden yükleyin.")),
  imageAlt: (v) => line(v, EDITOR_LIMITS.imageAlt, "Görselin alternatif metni") || null,
  gallery(v) {
    if (!Array.isArray(v)) refuse(INVALID);
    const list = (v as unknown[]).map((raw): EditorPhoto => {
      const g = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      if (!isUuid(g.image)) refuse("Görsel geçersiz; yeniden yükleyin.");
      const option = g.option === null || g.option === undefined || g.option === "" ? null : g.option;
      if (option !== null && (typeof option !== "string" || !OWN_OPTION_KEY.test(option))) refuse(INVALID);
      return { image: g.image as string, alt: line(g.alt, EDITOR_LIMITS.imageAlt, "Görselin alternatif metni") || null, option: option as string | null };
    });
    if (list.length > EDITOR_LIMITS.photos) refuse(`En fazla ${EDITOR_LIMITS.photos} ek görsel olabilir.`);
    return new Set(list.map((g) => `${g.image}|${g.option ?? ""}`)).size === list.length ? list : refuse("Aynı görsel iki kez eklenmiş.");
  },
  labelIds: (v) => ids(v, 20),
  badges(v) {
    const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const base = { chef: flag(b.chef), bestseller: flag(b.bestseller) };
    if (b.world === null) return { ...base, world: null };
    const w = (b.world && typeof b.world === "object" ? b.world : {}) as Record<string, unknown>;
    if (!isWorldCountry(w.country)) refuse("Dünya Lezzetleri rozeti için ülke seçin.");
    return { ...base, world: { country: w.country as WorldCountry, note: line(w.note, WORLD_NOTE_MAX, "Kısa hikâye") || null } };
  },
  campaignIds: (v) => ids(v, 100),
  cakeMessage: flag,
  card: maybeFlag,
  candle: maybeFlag,
  orderNote: maybeFlag,
  deliveryType: (v) => (v === null || v === "address" || v === "pickup" ? v : refuse(INVALID)),
  deliveryNote: (v) => paragraphs(v, EDITOR_LIMITS.deliveryNote, "Teslimat bilgisi"),
  branchStock(v) {
    if (!v || typeof v !== "object" || Array.isArray(v)) refuse(INVALID);
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.some(([k, on]) => !(BRANCH_IDS as readonly string[]).includes(k) || typeof on !== "boolean")) refuse("Şube stok seçimi geçersiz.");
    return Object.fromEntries(entries) as EditorFields["branchStock"];
  },
  seoTitle: (v) => line(v, EDITOR_LIMITS.seoTitle, "SEO başlığı") || null,
  seoDescription: (v) => line(v, EDITOR_LIMITS.seoDescription, "Meta açıklaması") || null,
};

/**
 * The changed fields as they will be stored, or what is wrong with them.
 * `current`: the product before the change. Only what the change touches is
 * checked, so an older product that lacks something can still be edited.
 */
export function checkEditorChanges(current: EditorFields, changes: Record<string, unknown>): { ok: true; to: Partial<EditorFields> } | { ok: false; errors: EditorErrors } {
  const errors: EditorErrors = {};
  const to: Partial<EditorFields> = {};
  for (const [key, value] of Object.entries(changes)) {
    if (!Object.hasOwn(CHECKS, key)) {
      errors.form = "Geçersiz istek; sayfayı yenileyin.";
      continue;
    }
    const field = key as EditorField;
    try {
      Object.assign(to, { [field]: CHECKS[field](value) });
    } catch (err) {
      if (!(err instanceof FieldProblem)) throw err;
      errors[field] = err.message;
    }
  }

  const next: EditorFields = { ...current, ...to };
  const touched = (...keys: EditorField[]) => keys.some((k) => k in to);
  const { categorySlug } = next;
  if (!errors.options && touched("options", "categorySlug") && isCategory(categorySlug)) {
    const odd = next.options.find((o) => !optionFits(categorySlug, { key: o.key, ...(o.label ? { label: o.label } : {}) }));
    if (odd) errors.options = "Bu kategoride kullanılamayan bir seçenek var; seçeneğe ad verin veya seçeneği kaldırın.";
  }
  if (!errors.defaultOption && touched("options", "defaultOption") && next.defaultOption !== null && !sellableKeys(next.options).includes(next.defaultOption)) {
    errors.defaultOption = "Varsayılan seçenek satışta değil; satıştaki bir seçeneği seçin.";
  }
  if (!errors.gallery && touched("options", "gallery")) {
    const known = new Set([...next.options.map((o) => o.key), ...sellableKeys(next.options)]);
    if (next.gallery.some((g) => g.option !== null && !known.has(g.option))) errors.gallery = "Bir görsel artık olmayan bir seçeneğe bağlı; seçimini güncelleyin.";
  }
  // on the site a product stays complete
  if (next.published && touched("published", "categorySlug", "options", "branchStock")) {
    const { sizes, categorySlug: noCategory, branchStock } = publishProblems({ categorySlug, sizes: sizesOf(next.options), branchStock: next.branchStock });
    if (noCategory) errors.categorySlug ??= noCategory;
    if (sizes) errors.options ??= sizes;
    if (branchStock) errors.branchStock ??= branchStock;
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, to };
}
