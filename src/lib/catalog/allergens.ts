/**
 * Allergen information for a product — the one registry the storefront, the
 * panel, the Excel import and the database (migration 0018) share.
 * Client-safe: no server imports.
 *
 * Rules (product request 2026-12):
 *   - a product shows only the allergens Merkez entered for it; a product with
 *     nothing entered is NOT shown as allergen-free ("henüz girilmedi");
 *   - "İçerir" (contains) and "Eser miktarda içerebilir" (may contain) are kept
 *     apart and never overlap;
 *   - tree nuts have their own kinds (fındık, Antep fıstığı, ceviz, badem,
 *     diğer); a nut kind implies "sert kabuklu meyveler";
 *   - lactose is NOT the milk allergen: it is its own field (içerir / laktozsuz);
 *   - nothing is guessed from the ingredients text.
 *
 * Adding an allergen later: add it to ALLERGENS (id: lowercase a–z, 0–9, _),
 * give it an icon in `components/product/AllergenIcon.tsx` (a missing icon
 * falls back to its initial) and, if it should be read from Excel, aliases.
 * The database checks only the id's shape, so no migration is needed.
 */

export type AllergenId = string;

export type AllergenDef = {
  id: AllergenId;
  /** short name, used next to the icon and in sentences */
  label: string;
  /** the full name (tooltips, the panel) */
  fullLabel: string;
  /** light circle behind the icon / dark stroke on it — readable on cream */
  bg: string;
  fg: string;
  /** names accepted in Excel, besides the labels (normalised with `normalizeName`) */
  aliases: string[];
};

export const ALLERGENS: AllergenDef[] = [
  {
    id: "gluten",
    label: "Gluten",
    fullLabel: "Gluten içeren tahıllar",
    bg: "#F2E6C6",
    fg: "#74561A",
    aliases: ["glüten", "gluten içeren tahıllar", "gluten iceren tahillar", "buğday", "bugday", "buğday (gluten)", "arpa", "çavdar", "cavdar", "yulaf", "buğday unu", "wheat"],
  },
  {
    id: "milk",
    label: "Süt",
    fullLabel: "Süt ve süt ürünleri",
    bg: "#DDE7EF",
    fg: "#2E4A61",
    aliases: ["süt", "süt ürünü", "süt ürünleri", "süt ve süt ürünleri", "süt ürünleri içerir", "milk", "dairy"],
  },
  {
    id: "egg",
    label: "Yumurta",
    fullLabel: "Yumurta",
    bg: "#F3DFC3",
    fg: "#76461A",
    aliases: ["yumurta", "yumurta ürünleri", "egg", "eggs"],
  },
  {
    id: "tree_nuts",
    label: "Sert kabuklu meyveler",
    fullLabel: "Sert kabuklu meyveler",
    bg: "#E7DBCE",
    fg: "#573A26",
    aliases: ["sert kabuklu meyve", "sert kabuklu meyveler", "sert kabuklu yemiş", "sert kabuklu yemişler", "kabuklu yemiş", "kabuklu yemişler", "tree nuts", "nuts"],
  },
  {
    id: "peanut",
    label: "Yer fıstığı",
    fullLabel: "Yer fıstığı",
    bg: "#EEDCC7",
    fg: "#6A4325",
    aliases: ["yer fıstığı", "yerfıstığı", "yer fistigi", "yerfistigi", "peanut", "peanuts"],
  },
  {
    id: "soy",
    label: "Soya",
    fullLabel: "Soya",
    bg: "#DEE6D6",
    fg: "#3D5335",
    aliases: ["soya", "soya fasulyesi", "soya lesitini", "soy"],
  },
  {
    id: "sesame",
    label: "Susam",
    fullLabel: "Susam",
    bg: "#ECE3D2",
    fg: "#5B4D36",
    aliases: ["susam", "susam tohumu", "tahin", "sesame"],
  },
  {
    id: "sulphites",
    label: "Sülfitler",
    fullLabel: "Sülfitler (kükürt dioksit)",
    bg: "#E5E1EE",
    fg: "#4A4168",
    aliases: ["sülfit", "sülfitler", "kükürt dioksit", "kukurt dioksit", "so2", "so₂", "e220", "sulphites", "sulfites"],
  },
  { id: "mustard", label: "Hardal", fullLabel: "Hardal", bg: "#EFE3BE", fg: "#6B5514", aliases: ["hardal tohumu", "mustard"] },
  { id: "celery", label: "Kereviz", fullLabel: "Kereviz", bg: "#DEE8D4", fg: "#41562F", aliases: ["celery"] },
  { id: "fish", label: "Balık", fullLabel: "Balık", bg: "#D9E4E9", fg: "#2C4C5C", aliases: ["balık ürünleri", "fish"] },
  { id: "crustaceans", label: "Kabuklular", fullLabel: "Kabuklular (karides, yengeç, ıstakoz)", bg: "#EFD9D2", fg: "#7A3A2A", aliases: ["kabuklu deniz ürünleri", "karides", "yengeç", "ıstakoz", "crustaceans"] },
  { id: "molluscs", label: "Yumuşakçalar", fullLabel: "Yumuşakçalar (midye, kalamar, ahtapot)", bg: "#E4DDE6", fg: "#51415A", aliases: ["yumuşakça", "midye", "kalamar", "ahtapot", "molluscs"] },
  { id: "lupin", label: "Acı bakla", fullLabel: "Acı bakla (lupin)", bg: "#E6E3CE", fg: "#565027", aliases: ["lupin", "termiye", "acı bakla ürünleri"] },
];

export const ALLERGEN_BY_ID = new Map(ALLERGENS.map((a) => [a.id, a]));

/** Tree nut kinds — each implies "tree_nuts". */
export type NutDef = { id: string; label: string; aliases: string[] };

export const NUTS: NutDef[] = [
  { id: "hazelnut", label: "Fındık", aliases: ["fındık", "findik", "hazelnut"] },
  { id: "pistachio", label: "Antep fıstığı", aliases: ["antep fıstığı", "antep fistigi", "antepfıstığı", "fıstık (antep)", "pistachio"] },
  { id: "walnut", label: "Ceviz", aliases: ["ceviz", "walnut"] },
  { id: "almond", label: "Badem", aliases: ["badem", "almond"] },
  {
    id: "other_nuts",
    label: "Diğer sert kabuklu meyveler",
    aliases: ["diğer sert kabuklu meyveler", "diğer", "kaju", "kaju fıstığı", "pekan", "pekan cevizi", "makademya", "macadamia", "brezilya cevizi", "kestane", "cashew", "pecan"],
  },
];

export const NUT_BY_ID = new Map(NUTS.map((n) => [n.id, n]));

export type LactoseInfo = "contains" | "free" | null;

export const LACTOSE_LABEL: Record<"contains" | "free", string> = {
  contains: "Laktoz içerir",
  free: "Laktozsuz",
};

/**
 * What Merkez entered for one product.
 *   status "unknown"  — nothing declared yet: the page says so, no icons;
 *   status "declared" — the lists are the product's (empty = no allergen
 *                       declared, shown as such in words, never as an icon).
 */
export type AllergenInfo = {
  status: "unknown" | "declared";
  contains: AllergenId[];
  mayContain: AllergenId[];
  nutsContain: string[];
  nutsMayContain: string[];
  /** allergens outside the registry, in Merkez's own words (0029) */
  customContains?: string[];
  customMayContain?: string[];
  lactose: LactoseInfo;
  /** the product's own written allergen note ("Buğday, süt ... içerir.") */
  warning: string | null;
};

/** The full extra information a product carries (table `product_details`). */
export type ProductDetailsFields = {
  /** unique product code (Excel key), upper case; null = none */
  productCode: string | null;
  ingredients: string | null;
  allergens: AllergenInfo;
};

export const EMPTY_ALLERGENS: AllergenInfo = {
  status: "unknown",
  contains: [],
  mayContain: [],
  nutsContain: [],
  nutsMayContain: [],
  lactose: null,
  warning: null,
};

export const DETAIL_LIMITS = {
  ingredientsMax: 2000,
  warningMax: 500,
  codeMax: 40,
} as const;

const ID_SHAPE = /^[a-z][a-z0-9_]{1,30}$/;
export const CODE_SHAPE = /^[A-Z0-9][A-Z0-9._-]{0,39}$/;

/** "fb-12 " -> "FB-12"; "" -> null; a code that can't be one -> undefined */
export function normalizeProductCode(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string" && typeof raw !== "number") return undefined;
  const t = String(raw).trim().toLocaleUpperCase("tr").replace(/İ/g, "I").replace(/\s+/g, "");
  if (!t) return null;
  return CODE_SHAPE.test(t) ? t : undefined;
}

const uniq = (list: string[]) => [...new Set(list)];

/** Registry order (gluten, süt, ...), unknown ids last — a stable order everywhere. */
export function orderAllergens(ids: string[]): string[] {
  const order = ALLERGENS.map((a) => a.id);
  return uniq(ids).sort((a, b) => {
    const x = order.indexOf(a);
    const y = order.indexOf(b);
    return (x < 0 ? 999 : x) - (y < 0 ? 999 : y) || a.localeCompare(b);
  });
}

function orderNuts(ids: string[]): string[] {
  const order = NUTS.map((n) => n.id);
  return uniq(ids).sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

export type AllergenErrors = Partial<Record<"allergens" | "ingredients" | "warning" | "productCode", string>>;

const text = (v: unknown) => (typeof v === "string" ? v.replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim() : "");

/**
 * A details payload from the panel or the import -> clean fields, or errors.
 * The same rules as migration 0018's constraints; unknown allergen or nut ids
 * are refused (never dropped).
 */
export function checkDetails(raw: unknown): { ok: true; value: ProductDetailsFields } | { ok: false; errors: AllergenErrors } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const a = (r.allergens && typeof r.allergens === "object" ? r.allergens : {}) as Record<string, unknown>;
  const errors: AllergenErrors = {};

  const productCode = normalizeProductCode(r.productCode);
  if (productCode === undefined) errors.productCode = "Ürün kodu yalnızca harf, rakam, nokta, tire ve alt çizgi içerebilir (en fazla 40 karakter).";

  const ingredients = text(r.ingredients) || null;
  if (ingredients && ingredients.length > DETAIL_LIMITS.ingredientsMax) errors.ingredients = `İçindekiler en fazla ${DETAIL_LIMITS.ingredientsMax} karakter olabilir.`;

  const warning = text(a.warning) || null;
  if (warning && warning.length > DETAIL_LIMITS.warningMax) errors.warning = `Alerjen uyarısı en fazla ${DETAIL_LIMITS.warningMax} karakter olabilir.`;

  const list = (v: unknown): string[] | null => (v === undefined || v === null ? [] : Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]) : null);
  const contains = list(a.contains);
  const mayContain = list(a.mayContain);
  const nutsContain = list(a.nutsContain);
  const nutsMayContain = list(a.nutsMayContain);
  const status = a.status === "declared" ? "declared" : a.status === "unknown" || a.status === undefined ? "unknown" : null;
  const lactose = a.lactose === "contains" || a.lactose === "free" ? a.lactose : a.lactose === null || a.lactose === undefined || a.lactose === "" ? null : undefined;

  if (!contains || !mayContain || !nutsContain || !nutsMayContain || status === null || lactose === undefined) {
    errors.allergens = "Alerjen bilgisi geçersiz.";
    return { ok: false, errors };
  }
  const unknownIds = [...contains, ...mayContain].filter((id) => !ID_SHAPE.test(id) || !ALLERGEN_BY_ID.has(id));
  const unknownNuts = [...nutsContain, ...nutsMayContain].filter((id) => !NUT_BY_ID.has(id));
  if (unknownIds.length > 0 || unknownNuts.length > 0) errors.allergens = "Tanınmayan alerjen seçimi var.";

  // a nut kind implies tree nuts; "contains" wins over "may contain"
  const c = new Set(contains);
  const nc = new Set(nutsContain);
  if (nc.size > 0) c.add("tree_nuts");
  const nm = new Set(nutsMayContain.filter((n) => !nc.has(n)));
  const m = new Set(mayContain.filter((id) => !c.has(id)));
  if (nm.size > 0 && !c.has("tree_nuts")) m.add("tree_nuts");

  if (status === "unknown" && (c.size > 0 || m.size > 0 || lactose !== null)) {
    errors.allergens = "Alerjen seçmek için önce “Alerjen bilgisi girildi” seçeneğini işaretleyin.";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      productCode: productCode ?? null,
      ingredients,
      allergens: {
        status,
        contains: orderAllergens([...c]),
        mayContain: orderAllergens([...m]),
        nutsContain: orderNuts([...nc]),
        nutsMayContain: orderNuts([...nm]),
        lactose,
        warning,
      },
    },
  };
}

/* -------------------------------------------------------------------------- */
/* words                                                                       */
/* -------------------------------------------------------------------------- */

/** "Gluten, Süt ve Yumurta" */
export function joinTr(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ve ${items[items.length - 1]}`;
}

/** The label of an allergen with its nut kinds: "Sert kabuklu meyveler (Antep fıstığı, Fındık)". */
export function allergenLabel(id: string, nuts: string[] = []): string {
  const def = ALLERGEN_BY_ID.get(id);
  const base = def?.label ?? id;
  if (id !== "tree_nuts" || nuts.length === 0) return base;
  return `${base} (${nuts.map((n) => NUT_BY_ID.get(n)?.label ?? n).join(", ")})`;
}

export function containsText(info: AllergenInfo): string {
  return joinTr([...info.contains.map((id) => allergenLabel(id, info.nutsContain)), ...(info.customContains ?? [])]);
}

export function mayContainText(info: AllergenInfo): string {
  const parts = info.mayContain.map((id) => allergenLabel(id, id === "tree_nuts" ? info.nutsMayContain : []));
  // nut kinds that are only "may contain" while tree nuts are "contains" still need saying
  if (!info.mayContain.includes("tree_nuts") && info.nutsMayContain.length > 0) parts.push(allergenLabel("tree_nuts", info.nutsMayContain));
  return joinTr([...parts, ...(info.customMayContain ?? [])]);
}

export function hasAllergenInfo(info: AllergenInfo | null | undefined): info is AllergenInfo {
  return Boolean(info && info.status === "declared");
}

/* -------------------------------------------------------------------------- */
/* names from Excel                                                            */
/* -------------------------------------------------------------------------- */

/** lower case the Turkish way, ı/i, ş/s … folded, spaces collapsed */
export function normalizeName(s: string): string {
  return s
    .toLocaleLowerCase("tr")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .replace(/₂/g, "2")
    .replace(/[“”"'’()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Hit = { kind: "allergen"; id: string } | { kind: "nut"; id: string };

const ALIAS_INDEX: Map<string, Hit> = (() => {
  const m = new Map<string, Hit>();
  for (const a of ALLERGENS) for (const n of [a.id, a.label, a.fullLabel, ...a.aliases]) m.set(normalizeName(n), { kind: "allergen", id: a.id });
  for (const n of NUTS) for (const x of [n.id, n.label, ...n.aliases]) m.set(normalizeName(x), { kind: "nut", id: n.id });
  return m;
})();

const NONE_WORDS = new Set(["yok", "yoktur", "alerjen yok", "alerjen icermez", "icermez", "hicbiri", "-", "none"]);
/** words that are not the milk allergen and must not be read as one */
const NOT_AN_ALLERGEN: Record<string, string> = {
  laktoz: "“Laktoz” süt alerjeni değildir; laktoz bilgisini “Laktoz” sütununa yazın (İçerir / Laktozsuz).",
  "laktoz intoleransi": "Laktoz intoleransı süt alerjisiyle aynı bilgi değildir; “Laktoz” sütununu kullanın.",
  fistik: "“Fıstık” belirsiz: “Antep fıstığı” mı, “Yer fıstığı” mı? Açıkça yazın.",
};

export type ParsedAllergenCell = {
  /** the cell was empty */
  empty: boolean;
  /** "yok" / "içermez" was written: declared, nothing in it */
  none: boolean;
  allergens: string[];
  nuts: string[];
  /** the values that matched, as written -> what they became (for the preview) */
  matches: { written: string; became: string }[];
  /** values that matched nothing — the row is refused, never silently skipped */
  unknown: { written: string; hint: string | null }[];
};

/**
 * One Excel cell of allergen names: "Gluten; SÜT, yumurta, Antep Fıstığı".
 * Separated by comma, semicolon, slash, line break; "X ve Y" is split only
 * when the whole text isn't a known name ("süt ve süt ürünleri" stays one).
 * Case and Turkish letters don't matter. Nothing unknown is dropped.
 */
export function parseAllergenCell(raw: string): ParsedAllergenCell {
  const out: ParsedAllergenCell = { empty: true, none: false, allergens: [], nuts: [], matches: [], unknown: [] };
  const cell = raw.trim();
  if (!cell) return out;
  out.empty = false;
  if (NONE_WORDS.has(normalizeName(cell))) {
    out.none = true;
    return out;
  }
  const pieces = cell.split(/[,;\/|\n·•]+/).map((p) => p.trim()).filter(Boolean);
  const take = (written: string): boolean => {
    const key = normalizeName(written).replace(/^(icerir|icerebilir|eser miktarda)\s*:?\s*/, "");
    const hit = ALIAS_INDEX.get(key);
    if (!hit) return false;
    if (hit.kind === "allergen") {
      out.allergens.push(hit.id);
      out.matches.push({ written, became: ALLERGEN_BY_ID.get(hit.id)!.fullLabel });
    } else {
      out.nuts.push(hit.id);
      out.allergens.push("tree_nuts");
      out.matches.push({ written, became: `Sert kabuklu meyveler — ${NUT_BY_ID.get(hit.id)!.label}` });
    }
    return true;
  };
  for (const piece of pieces) {
    if (take(piece)) continue;
    const parts = piece.split(/\s+ve\s+|\s+&\s+/i).map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      const missing = parts.filter((p) => !take(p));
      for (const p of missing) out.unknown.push({ written: p, hint: NOT_AN_ALLERGEN[normalizeName(p)] ?? null });
      continue;
    }
    out.unknown.push({ written: piece, hint: NOT_AN_ALLERGEN[normalizeName(piece)] ?? null });
  }
  out.allergens = orderAllergens(out.allergens);
  out.nuts = orderNuts(out.nuts);
  return out;
}

/** "İçerir" / "Laktozsuz" / "" -> the lactose field; undefined = can't read */
export function parseLactoseCell(raw: string): LactoseInfo | undefined {
  const v = normalizeName(raw);
  if (!v) return null;
  if (["icerir", "laktoz icerir", "var", "evet", "contains"].includes(v)) return "contains";
  if (["laktozsuz", "icermez", "yok", "hayir", "laktoz icermez", "free", "lactose free"].includes(v)) return "free";
  return undefined;
}
