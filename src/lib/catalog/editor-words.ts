/**
 * The product editor in words — client-safe: field names, and a field's value
 * as one readable text, for "Değişiklik Geçmişi" and for a field somebody
 * else changed meanwhile.
 */

import { categories, standardOptionLabel, type DeliveryType } from "../data";
import { formatTL } from "../cart-utils";
import { containsText, LACTOSE_LABEL, mayContainText, type AllergenInfo } from "./allergens";
import { NEW_PRODUCT, type EditorAllergens, type EditorField, type EditorFields, type EditorOption } from "./editor-fields";
import { productCategoryId } from "./taxonomy";
import { KG_KEY, WEIGHT_STEPS } from "./weight";
import { isWorldCountry, WORLD_COUNTRIES } from "./world-flavours";

export const EDITOR_TABS = [
  { id: "genel", label: "Genel Bilgiler" },
  { id: "icerik", label: "İçerik ve Alerjenler" },
  { id: "fiyat", label: "Fiyat ve Boyutlar" },
  { id: "gorsel", label: "Görseller ve Videolar" },
  { id: "rozet", label: "Rozetler ve Kampanyalar" },
  { id: "siparis", label: "Sipariş Seçenekleri" },
  { id: "seo", label: "SEO Ayarları" },
] as const;

export type EditorTab = (typeof EDITOR_TABS)[number]["id"];

/** Every field's name on the screen, and the tab it is edited on. */
export const EDITOR_FIELD: Record<EditorField, { label: string; tab: EditorTab }> = {
  name: { label: "Ürün adı", tab: "genel" },
  categorySlug: { label: "Kategori", tab: "genel" },
  shortDescription: { label: "Kısa açıklama", tab: "genel" },
  longDescription: { label: "Ürün açıklaması", tab: "genel" },
  published: { label: "Yayın durumu", tab: "genel" },
  displayOrder: { label: "Gösterim sırası", tab: "genel" },
  isNew: { label: "Yeni", tab: "genel" },
  isGift: { label: "Hediyelik", tab: "genel" },
  productCode: { label: "Ürün kodu", tab: "genel" },
  ingredients: { label: "İçindekiler", tab: "icerik" },
  allergens: { label: "Alerjenler", tab: "icerik" },
  allergenNote: { label: "Kısa alerjen notu (eski alan)", tab: "icerik" },
  storageInfo: { label: "Saklama koşulları", tab: "icerik" },
  infoNote: { label: "Ürün bilgilendirmesi", tab: "icerik" },
  salesUnit: { label: "Satış birimi", tab: "fiyat" },
  options: { label: "Fiyat ve seçenekler", tab: "fiyat" },
  defaultOption: { label: "Varsayılan seçenek", tab: "fiyat" },
  imageId: { label: "Ana görsel", tab: "gorsel" },
  imageAlt: { label: "Ana görselin alternatif metni", tab: "gorsel" },
  gallery: { label: "Ek görseller", tab: "gorsel" },
  labelIds: { label: "Yazı etiketleri", tab: "rozet" },
  badges: { label: "Rozetler", tab: "rozet" },
  campaignIds: { label: "Kampanyalar", tab: "rozet" },
  cakeMessage: { label: "Pasta üzerine yazı", tab: "siparis" },
  card: { label: "Kutlama kartı", tab: "siparis" },
  candle: { label: "Mum", tab: "siparis" },
  orderNote: { label: "Sipariş notu", tab: "siparis" },
  deliveryType: { label: "Teslimat uygunluğu", tab: "siparis" },
  deliveryNote: { label: "Teslimat bilgisi", tab: "siparis" },
  branchStock: { label: "Şube stokları", tab: "siparis" },
  seoTitle: { label: "SEO başlığı", tab: "seo" },
  seoDescription: { label: "Meta açıklaması", tab: "seo" },
};

/** how the panel names the ways a product is handed over */
export const DELIVERY_WAY_LABEL: Record<DeliveryType | "both", string> = {
  both: "Adrese teslim ve mağazadan teslim",
  address: "Yalnızca adrese teslim",
  pickup: "Yalnızca mağazadan teslim",
};

/** Names that are not in the values themselves (`options`: what an option's key is called now). */
export type EditorNames = { labels: Record<string, string>; campaigns: Record<string, string>; branches: Record<string, string>; options?: Record<string, string> };

const EMPTY = "—";
const list = (items: string[]) => (items.length > 0 ? items.join(", ") : EMPTY);
const plain = (v: unknown) => (v === null || v === undefined || v === "" ? EMPTY : String(v));
const onOff = (v: unknown) => (v === null || v === undefined ? "Otomatik" : v ? "Açık" : "Kapalı");

/** "Porsiyon", "4–6 Kişilik", "1 kg"; the single price has no name of its own */
export function optionName(o: { key: string; label?: string | null }): string {
  return o.label || (o.key === "" ? "Tek fiyat" : (WEIGHT_STEPS.find((w) => w.id === o.key)?.label ?? standardOptionLabel(o.key) ?? o.key));
}

const categoryName = (slug: unknown) => (typeof slug === "string" ? (categories.find((c) => c.slug === (productCategoryId(slug) ?? slug))?.name ?? slug) : EMPTY);
const optionText = (o: { key: string; label?: string | null; price?: number | null }) =>
  `${optionName(o)}${o.key === KG_KEY ? " fiyatı" : ""}: ${o.price ? formatTL(o.price) : "fiyat yok"}`;
const allergenText = (a: AllergenInfo) =>
  a.status === "unknown"
    ? "Bilgi girilmedi"
    : [
        `İçerir: ${containsText(a) || EMPTY}`,
        mayContainText(a) && `Eser miktarda: ${mayContainText(a)}`,
        a.lactose && LACTOSE_LABEL[a.lactose],
        a.warning && `Uyarı: ${a.warning}`,
      ]
        .filter(Boolean)
        .join(" · ");
const worldText = (w: { country?: unknown; note?: unknown }) =>
  [isWorldCountry(w.country) && WORLD_COUNTRIES[w.country].name, w.note && `“${w.note}”`].filter(Boolean).join(" · ");

/** One field's value as the screen says it. */
export function fieldText(field: EditorField, fields: Partial<EditorFields>, names: EditorNames): string {
  const f = { ...NEW_PRODUCT, ...fields };
  switch (field) {
    case "categorySlug":
      return categoryName(f.categorySlug);
    case "published":
      return f.published ? "Yayında" : "Yayında değil";
    case "isNew":
    case "isGift":
    case "cakeMessage":
      return f[field] ? "Açık" : "Kapalı";
    case "card":
    case "candle":
    case "orderNote":
      return onOff(f[field]);
    case "allergens":
      return allergenText(f.allergens);
    case "options":
      return list(f.options.map((o) => `${optionText(o)}${o.on ? "" : " (satışta değil)"}`));
    case "defaultOption":
      return f.defaultOption === null ? "Otomatik" : (names.options?.[f.defaultOption] ?? optionName(f.options.find((o) => o.key === f.defaultOption) ?? { key: f.defaultOption }));
    case "imageId":
      return f.imageId ? "Yüklü görsel" : "Görsel yok";
    case "gallery":
      return f.gallery.length > 0 ? `${f.gallery.length} görsel` : EMPTY;
    case "labelIds":
      return list(f.labelIds.map((id) => names.labels[id] ?? "Silinmiş etiket"));
    case "badges":
      return list([
        ...(f.badges.world ? [["Dünya Lezzetleri", worldText(f.badges.world)].filter(Boolean).join(" · ")] : []),
        ...(f.badges.bestseller ? ["Çok Satanlar"] : []),
        ...(f.badges.chef ? ["Şefin İmza Lezzeti"] : []),
      ]);
    case "campaignIds":
      return list(f.campaignIds.map((id) => names.campaigns[id] ?? "Silinmiş kampanya"));
    case "deliveryType":
      return DELIVERY_WAY_LABEL[f.deliveryType ?? "both"];
    case "branchStock":
      return list(Object.entries(f.branchStock).map(([b, on]) => `${names.branches[b] ?? b}: ${on ? "Aktif" : "Pasif"}`));
    default:
      return plain(f[field]);
  }
}

/* -------------------------------------------------------------------------- */
/* the change log                                                              */
/* -------------------------------------------------------------------------- */

/** a changed column -> the editor's field and that field's value */
const COLUMN: Record<string, [EditorField, (v: never) => unknown]> = {
  name: ["name", (v) => v],
  category_slug: ["categorySlug", (v) => v],
  short_description: ["shortDescription", (v) => v],
  long_description: ["longDescription", (v) => v],
  display_order: ["displayOrder", (v) => v],
  is_new: ["isNew", (v) => v],
  is_gift: ["isGift", (v) => v],
  product_code: ["productCode", (v) => v],
  ingredients: ["ingredients", (v) => v],
  allergens: ["allergenNote", (v) => v],
  storage_info: ["storageInfo", (v) => v],
  info_note: ["infoNote", (v) => v],
  sales_unit: ["salesUnit", (v) => v],
  sizes: ["options", (v: Omit<EditorOption, "on">[] | null) => (v ?? []).map((o) => ({ ...o, on: true }))],
  default_option: ["defaultOption", (v) => v],
  image_id: ["imageId", (v) => v],
  image_alt: ["imageAlt", (v) => v],
  gallery: ["gallery", (v) => v ?? []],
  cake_message: ["cakeMessage", (v) => v],
  card: ["card", (v) => v],
  candle: ["candle", (v) => v],
  order_note: ["orderNote", (v) => v],
  delivery_type: ["deliveryType", (v) => v],
  delivery_note: ["deliveryNote", (v) => v],
  branch_stock: ["branchStock", (v) => v ?? {}],
  seo_title: ["seoTitle", (v) => v],
  seo_description: ["seoDescription", (v) => v],
  campaigns: ["campaignIds", (v) => v ?? []],
};

/** the allergen columns are one field on the screen, each with its own line here */
const ALLERGEN_COLUMN: Record<string, [string, keyof EditorAllergens]> = {
  allergens_contains: ["Alerjenler — içerir", "contains"],
  nuts_contains: ["Sert kabuklu türleri — içerir", "nutsContain"],
  custom_contains: ["Özel alerjenler — içerir", "customContains"],
  allergens_may_contain: ["Alerjenler — eser miktarda", "mayContain"],
  nuts_may_contain: ["Sert kabuklu türleri — eser miktarda", "nutsMayContain"],
  custom_may_contain: ["Özel alerjenler — eser miktarda", "customMayContain"],
};

const STATUS_TEXT: Record<string, string> = { draft: "Taslak", published: "Yayında", unpublished: "Yayında değil" };

export type ChangeLine = { what: string; before: string; after: string };

/** One line of `product_change_log` as the panel shows it. */
export function changeLine(field: string, before: unknown, after: unknown, names: EditorNames): ChangeLine {
  const both = (what: string, text: (v: unknown) => string): ChangeLine => ({ what, before: text(before), after: text(after) });
  const [kind, key = ""] = field.split(":", 2);
  if (field === "created") return { what: "Ürün oluşturuldu", before: EMPTY, after: plain(after) };
  if (field === "status") return both("Yayın durumu", (v) => STATUS_TEXT[String(v)] ?? EMPTY);
  if (field === "is_best_seller") return both("Çok Satan (eski işaret)", (v) => (v ? "Açık" : "Kapalı"));
  if (field === "allergen_status") return both("Alerjen bilgisi", (v) => (v === "declared" ? "Girildi" : "Girilmedi"));
  if (field === "allergen_warning") return both("Alerjen uyarısı", plain);
  if (field === "lactose") return both("Laktoz", (v) => (v === "contains" || v === "free" ? LACTOSE_LABEL[v] : EMPTY));
  if (field === "paused_sizes") return both("Satışta olmayan seçenekler", (v) => list(((v ?? []) as EditorOption[]).map(optionText)));
  if (field in ALLERGEN_COLUMN) {
    const [what, part] = ALLERGEN_COLUMN[field];
    const words = (v: unknown) => {
      const info = { ...NEW_PRODUCT.allergens, [part]: v ?? [] };
      return /may/i.test(part) ? mayContainText(info) : part === "nutsContain" ? containsText({ ...info, contains: (v as string[] | null)?.length ? ["tree_nuts"] : [] }) : containsText(info);
    };
    return both(what, (v) => words(v) || EMPTY);
  }
  if (kind === "price") return both(`Fiyat — ${optionName({ key })}`, (v) => (v === null || v === undefined ? "Katalog fiyatı" : formatTL(Number(v))));
  if (kind === "stock") return both(`Şube stoğu — ${names.branches[key] ?? key}`, (v) => (v ? "Aktif" : "Pasif"));
  if (field === "label") {
    const name = String(((after ?? before) as { name?: string } | null)?.name ?? "Etiket");
    return both(`Rozet / etiket: ${name}`, (v) => (v ? worldText(v as { country?: unknown; note?: unknown }) || "Var" : "Yok"));
  }
  const column = COLUMN[field];
  if (!column) return both(field, (v) => (typeof v === "object" && v !== null ? JSON.stringify(v) : plain(v)));
  const [editorField, toField] = column;
  return both(EDITOR_FIELD[editorField].label, (v) => fieldText(editorField, { [editorField]: toField(v as never) } as Partial<EditorFields>, names));
}
