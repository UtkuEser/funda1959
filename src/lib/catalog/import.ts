/**
 * "Excel'den Ürün Yükle" (D48) — Merkez only, test data only. Server-only.
 *
 *   template  an .xlsx with the columns and a sheet that explains them;
 *   preview   reads the file, checks every row and says, by its row number,
 *             what importing would do — nothing is written;
 *   commit    reads the same file again (its digest must match the preview),
 *             re-checks against the current data and writes the valid rows.
 *
 * Two layouts are read:
 *   template  one row per product, a price column per size (importTemplate);
 *   variants  one row per size: "Sıra, Kategori, Ürün Adı, Boy / Ambalaj,
 *             İçindekiler, Alerjen, Fiyat, Birim, Ürün Görseli" — the rows with
 *             the same "Sıra" are one product (its sizes), in "Sıra" order
 *             whatever the row order. Without an "Ürün Kodu" column each product
 *             gets a stable code from its category and name, and is matched by
 *             that code only (the same name may be in two categories).
 *
 * Matching: the "Ürün Kodu" (0018) first, else the product name. A matched
 * panel product is updated (an empty cell keeps the current value) — only
 * after Merkez ticks the approval of the listed updates; any other row becomes
 * a new product: a DRAFT, or published right away when Merkez chose that and
 * it is complete. A new product's request id comes from its code (or name), so
 * the same file twice — or two clicks at once — never makes a second product.
 * Pictures embedded in the file (over a cell or "Place in Cell") belong to the
 * row they sit in; a product without one shows the Funda logo on the site.
 * Allergen names are mapped to the standard list; an unknown name refuses the
 * row (never silently dropped); an empty cell stays "not entered", never "none".
 */

import { createHash } from "node:crypto";
import type { AdminScope } from "../admin/access";
import { listBranches } from "../branch";
import { formatTL } from "../cart-utils";
import { categories, isCodeProductSlug, SIZE_OPTIONS, slugify, variantKindFor } from "../data";
import { priceKey, priceRowsForCalculation, saveProductPrice, type ProductPriceRecord } from "../pricing/prices";
import { refreshProductPrices } from "../pricing/prices-server";
import { listProducts, ProductValidationError, saveProduct, setProductStatus } from "./admin";
import { refusalMessage } from "./http";
import { checkDraft, isValidPrice, PRODUCT_LIMITS, productSlug, publishProblems } from "./rules";
import { ProductNotReadyError, ProductRefusedError, ProductStoreUnavailableError } from "./store";
import { BRANCH_IDS, type AdminProduct, type BranchId, type ProductFields } from "./types";
import { readXlsx, readXlsxPictures, writeXlsx, XlsxError, type XlsxPicture, type XlsxSheet } from "./xlsx";
import { checkDetails, LACTOSE_LABEL, normalizeName, normalizeProductCode, parseAllergenCell, parseLactoseCell, type ParsedAllergenCell, type ProductDetailsFields, type LactoseInfo, containsText, mayContainText } from "./allergens";
import {
  ExtrasNotReadyError,
  ExtrasRefusedError,
  ExtrasUnavailableError,
  extrasRefusalMessage,
  listAllExtras,
  listTags,
  multiTagsSupported,
  readProductExtras,
  saveProductExtras,
  type ProductExtras,
} from "./extras";
import { productStore } from "./store";
import { matchRegistry } from "./product-registry";
import { KG_KEY } from "./weight";
import { productCategoryId } from "./taxonomy";
import { markOfTag, tagNameKey, type ProductTag } from "./tags";
import { uploadProductImage, ImageRejectedError } from "./admin";
import { readImageHeader } from "../image-header";
import { imageProblem } from "./rules";

if (typeof window !== "undefined") {
  throw new Error("catalog/import.ts must never be imported on the client");
}

/** sent straight to the server (Vercel takes request bodies up to 4.5 MB) */
export const IMPORT_MAX_BYTES = 4 * 1024 * 1024;
/** a bigger file (pictures) goes to the private "product-imports" bucket first (0018: 50 MB) */
export const IMPORT_MAX_STORED_BYTES = 50 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 300;
const SHEET = "Ürünler";

/** The file changed between the preview and "İçe Aktar". */
export class ImportFileChangedError extends Error {
  constructor() {
    super("import: file differs from the previewed one");
    this.name = "ImportFileChangedError";
  }
}

/** The file would update existing products and Merkez hasn't approved that. */
export class ImportNeedsApprovalError extends Error {
  constructor() {
    super("import: updates not approved");
    this.name = "ImportNeedsApprovalError";
  }
}

/** Merkez prices could not be read fresh, so nothing is written. */
export class ImportPricesUnavailableError extends Error {
  constructor() {
    super("import: product prices could not be read");
    this.name = "ImportPricesUnavailableError";
  }
}

export type ImportAction = "create" | "update" | "unchanged" | "error";

/** Chosen on the import screen; preview and commit get the same. */
export type ImportOptions = {
  /** only the first N products (by "Sıra" in the variant layout, else by row) */
  limit: number | null;
  /** a new product's branch stock where the file says nothing */
  newStock: "active" | "passive" | null;
  /** publish a new product right after creating it, when it is complete */
  publishNew: boolean;
};

export const DEFAULT_IMPORT_OPTIONS: ImportOptions = { limit: null, newStock: null, publishNew: false };

/** The options from a request (anything unknown -> the default). */
export function importOptionsFrom(raw: { limit?: unknown; newStock?: unknown; publishNew?: unknown }): ImportOptions {
  const n = Number(raw.limit);
  return {
    limit: raw.limit !== undefined && raw.limit !== null && raw.limit !== "" && Number.isInteger(n) && n >= 1 && n <= IMPORT_MAX_ROWS ? n : null,
    newStock: raw.newStock === "active" || raw.newStock === "passive" ? raw.newStock : null,
    publishNew: raw.publishNew === true || raw.publishNew === "1",
  };
}

export type ImportRowView = {
  /** the row number in the sheet, as Excel shows it */
  row: number;
  name: string;
  category: string | null;
  action: ImportAction;
  /** errors (action "error") or notes */
  messages: string[];
  /** what an update changes */
  changes: string[];
  /** the prices after importing ("4–6 Kişilik 780 TL · …") */
  prices: string;
  /** the product code after importing */
  code: string | null;
  /** how the allergen cells were read ("Fındık → Sert kabuklu meyveler — Fındık") */
  allergenMatches: string[];
  /** the row's picture: "new" (to upload), "same", or null (none in the row) */
  picture: { state: "new" | "same"; width: number; height: number; kb: number } | null;
};

export type ImportPreview = {
  sheet: string | null;
  /** sha256 of the file; "İçe Aktar" sends it back */
  digest: string;
  /** problems with the whole file (no rows are checked then) */
  fileErrors: string[];
  warnings: string[];
  rows: ImportRowView[];
  counts: Record<ImportAction, number>;
  /** pictures found in the file */
  pictures: number;
  /** false: nothing can be stored here (the notice says why) */
  ready: boolean;
  notice: string | null;
};

export type ImportOutcome = {
  row: number;
  name: string;
  outcome: "created" | "updated" | "unchanged" | "failed" | "skipped";
  message: string | null;
};

export type ImportResult = { results: ImportOutcome[]; counts: Record<ImportOutcome["outcome"], number> };

/* -------------------------------------------------------------------------- */
/* columns                                                                     */
/* -------------------------------------------------------------------------- */

type SizeKind = keyof typeof SIZE_OPTIONS;
type FlagKey = "cakeMessage" | "isNew" | "isBestSeller" | "isGift";
type Column = { key: string; header: string; required: string; help: string; width: number; aliases?: string[] };

const SIZE_COLUMNS = (Object.keys(SIZE_OPTIONS) as SizeKind[]).flatMap((kind) => SIZE_OPTIONS[kind].map((o) => ({ kind, id: o.id, label: o.label })));
const FLAGS: { key: FlagKey; header: string; help: string }[] = [
  { key: "cakeMessage", header: "Pasta Yazısı", help: "Evet / Hayır — müşteri pasta yazısı ekleyebilir." },
  { key: "isNew", header: "Yeni", help: "Evet / Hayır — “Yeni” etiketi." },
  { key: "isBestSeller", header: "Çok Satan", help: "Evet / Hayır — “Çok Satan” etiketi." },
  { key: "isGift", header: "Hediyelik", help: "Evet / Hayır — “Hediyelik” etiketi." },
];

const branchName = (id: BranchId) => listBranches().find((b) => b.id === id)?.name.replace("Funda 1959 ", "") ?? id;
const categoryName = (slug: string | null) => categories.find((c) => c.slug === slug)?.name ?? null;
const categoriesOf = (kind: SizeKind) => categories.filter((c) => variantKindFor(c.slug) === kind).map((c) => c.name);

function columns(): Column[] {
  return [
    {
      key: "name",
      header: "Ürün Adı *",
      required: "Evet",
      help: `Sitede görünen ad (${PRODUCT_LIMITS.nameMin}–${PRODUCT_LIMITS.nameMax} karakter). Eşleştirme anahtarıdır: aynı adla tekrar yüklenen satır mevcut ürünü günceller, yeni ürün oluşturmaz.`,
      width: 32,
    },
    { key: "category", header: "Kategori *", required: "Evet", help: "Sitedeki kategori adı (aşağıdaki listeden).", width: 20 },
    {
      key: "description",
      header: "Açıklama",
      required: "Hayır",
      help: `Ürün sayfasında görünen kısa açıklama (en fazla ${PRODUCT_LIMITS.shortMax} karakter). Boşsa sitede açıklama gösterilmez.`,
      width: 50,
    },
    {
      key: "price",
      header: "Fiyat (TL)",
      required: "Tek fiyatlı kategoride",
      help: `Tek fiyatlı kategorilerde (${categories.filter((c) => variantKindFor(c.slug) === "none").map((c) => c.name).join(", ")}). Örn. 450 veya 450,50.`,
      width: 12,
    },
    ...SIZE_COLUMNS.map((s) => ({
      key: `size:${s.kind}:${s.id}`,
      header: `${s.label} (TL)`,
      required: "Boyutlu kategoride en az biri",
      help: `${categoriesOf(s.kind).join(", ")} için. Satılmayan boyutu boş bırakın.`,
      width: 14,
    })),
    ...BRANCH_IDS.map((b) => ({
      key: `stock:${b}`,
      header: `${branchName(b)} Stok`,
      required: "Hayır",
      help: "Aktif veya Pasif. Aktif: bugün için sipariş alınabilir; Pasif: en erken yarına. Yayınlamadan önce her şube için seçilmiş olmalı.",
      width: 13,
      aliases: [branchName(b)],
    })),
    {
      key: "code",
      header: "Ürün Kodu",
      required: "Önerilir",
      help: "Her ürün için benzersiz kod (harf, rakam, nokta, tire; örn. KP-014). Varsa eşleştirme bununla yapılır; ad değişse bile aynı ürün güncellenir.",
      width: 14,
      aliases: ["Kod", "Stok Kodu"],
    },
    {
      key: "image",
      header: "Ürün Görseli",
      required: "Hayır",
      help: "Görseli bu hücreye yerleştirin (Ekle › Resim › Hücreye Yerleştir) veya hücrenin üstüne koyun. Kare, 800–1600 piksel, en fazla 4 MB, JPEG/PNG/WebP. Satır başına bir görsel.",
      width: 16,
      aliases: ["Görsel", "Fotoğraf"],
    },
    {
      key: "ingredients",
      header: "İçindekiler",
      required: "Hayır",
      help: "Ürünün malzemeleri. Alerjen buradan tahmin edilmez; alerjenleri “Alerjenler” sütununa yazın.",
      width: 50,
    },
    {
      key: "allergens",
      header: "Alerjenler",
      required: "Hayır",
      help: "Ürünün içerdiği alerjenler; virgül veya noktalı virgülle ayırın: Gluten, Süt, Yumurta, Fındık, Antep fıstığı, Ceviz, Badem, Yer fıstığı, Soya, Susam, Sülfit. Alerjen yoksa “Yok”. Boşsa alerjen bilgisi girilmemiş sayılır.",
      width: 30,
      aliases: ["Alerjen", "İçerir"],
    },
    {
      key: "mayContain",
      header: "Eser Miktarda İçerebilir",
      required: "Hayır",
      help: "Çapraz bulaşma olasılığı olan alerjenler (aynı yazımla). Doldurulursa “Alerjenler” de doldurulmalı (yoksa “Yok”).",
      width: 26,
      aliases: ["Eser Miktar", "İçerebilir"],
    },
    {
      key: "lactose",
      header: "Laktoz",
      required: "Hayır",
      help: "İçerir / Laktozsuz. Sütten ayrı bir bilgidir; boş bırakılabilir.",
      width: 12,
    },
    {
      key: "warning",
      header: "Alerjen Uyarısı",
      required: "Hayır",
      help: `Ürün sayfasında “Alerjen Uyarısı” olarak görünen metin (en fazla 500 karakter).`,
      width: 40,
      aliases: ["Alerjen Uyarıları"],
    },
    {
      key: "tag",
      header: "Ürün Etiketi",
      required: "Hayır",
      help: "Paneldeki etiketler (Şefin İmza Lezzeti, Dünya Lezzetleri, Çok Satanlar …), birden fazlaysa virgülle ayrılır; ya da “Etiketsiz”. Hücre ürünün tüm etiketlerini yazar. Yeni etiket Excel’den oluşturulmaz. Dünya Lezzetleri ülkesiyle birlikte verildiği için ürüne yalnızca panelden (Düzenle → Ürün Rozetleri) eklenir.",
      width: 20,
      aliases: ["Etiket"],
    },
    ...FLAGS.map((f) => ({ key: f.key, header: f.header, required: "Hayır", help: f.help, width: 12 })),
  ];
}

const norm = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/[–—]/g, "-")
    .replace(/\*|\(tl\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const colLetter = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

/* -------------------------------------------------------------------------- */
/* template                                                                    */
/* -------------------------------------------------------------------------- */

export function importTemplate(): Uint8Array {
  const cols = columns();
  const plain = (h: string) => h.replace(" *", "");
  const sized = categories.find((c) => variantKindFor(c.slug) === "serving");
  const single = categories.find((c) => variantKindFor(c.slug) === "none");
  const example = (name: string, cat: string | undefined, desc: string, prices: Record<string, string>, extra: Record<string, string> = {}) =>
    cols.map((c) => {
      if (c.key === "name") return name;
      if (c.key === "category") return cat ?? "";
      if (c.key === "description") return desc;
      if (c.key.startsWith("stock:")) return "Aktif";
      if (c.key === "cakeMessage") return cat === sized?.name ? "Evet" : "Hayır";
      if (c.key === "isNew") return "Evet";
      if (c.key === "isBestSeller" || c.key === "isGift") return "Hayır";
      if (c.key in extra) return extra[c.key];
      return prices[c.key] ?? "";
    });

  const guide: (string | number | null)[][] = [
    ["Funda 1959 — Excel’den ürün yükleme şablonu"],
    ["Ürünleri “Ürünler” sayfasına yazın; her satır bir ürün. Başlık satırını değiştirmeyin."],
    [],
    ["Sütun", "Zorunlu", "Ne yazılır"],
    ...cols.map((c) => [plain(c.header), c.required, c.help]),
    [],
    ["Kategori", "Fiyat sütunları"],
    ...categories.map((c) => {
      const kind = variantKindFor(c.slug);
      return [c.name, kind === "none" ? "Fiyat (TL)" : SIZE_OPTIONS[kind].map((o) => `${o.label} (TL)`).join(", ")];
    }),
    [],
    ["Kurallar"],
    ["• Yeni ürünler taslak olarak eklenir (içe aktarma ekranında “tamamlanan yeni ürünleri yayınla” seçilirse hemen yayınlanır); satırdaki görsel ürüne eklenir. Görseli olmayan ürünün yerinde sitede Funda logosu görünür. Açıklama isteğe bağlıdır."],
    ["• Eşleştirme: önce Ürün Kodu, kod yoksa ürün adı. Eşleşen ürün güncellenir; dosyayı tekrar yüklemek ikinci bir ürün oluşturmaz."],
    ["• Mevcut ürünlerin güncellenmesi önizlemede listelenir ve ayrıca onay ister. Güncellemede boş hücre mevcut değeri korur; yayın durumu değişmez."],
    ["• Görsel: Excel 365’te Ekle › Resim › Hücreye Yerleştir, veya görseli ürün satırındaki bir hücrenin üstüne koyun. Satır başına bir görsel."],
    ["• Alerjenler: Gluten, Süt, Yumurta, Sert kabuklu meyve (Fındık, Antep fıstığı, Ceviz, Badem), Yer fıstığı, Soya, Susam, Sülfit. Büyük/küçük harf ve Türkçe karakter fark etmez; virgül veya noktalı virgülle ayrılır."],
    ["• Tanınmayan alerjen adı satırı durdurur ve önizlemede gösterilir; hiçbir ad sessizce atlanmaz. Laktoz süt alerjeni değildir: “Laktoz” sütununa yazılır."],
    ["• Alerjen sütunlarının hepsi boşsa ürünün alerjen bilgisi değişmez (yeni üründe “girilmedi” olur). Alerjen yoksa “Yok” yazın."],
    ["• Fiyat: 450 veya 450,50 (TL). Boyutlu kategoride yalnızca o kategorinin boyut sütunları doldurulur."],
    ["• Stok: Aktif / Pasif. Evet/Hayır sütunları: Evet / Hayır."],
    ["• Boy başına satır biçimi de okunur: Sıra, Kategori, Ürün Adı, Boy / Ambalaj, İçindekiler, Alerjen, Fiyat, Birim, Ürün Görseli. Aynı Sıra numaralı satırlar tek ürünün boylarıdır; ürün kodu yoksa kategori ve addan sabit bir kod üretilir."],
    ["• Hatalı satırlar satır numarasıyla gösterilir ve içe aktarılmaz; diğer satırlar aktarılır."],
    [],
    ["Örnek satırlar (yalnızca örnek; bu sayfa içe aktarılmaz)"],
    cols.map((c) => plain(c.header)),
    example("Örnek Fıstıklı Yaş Pasta", sized?.name, "Antep fıstıklı krema ve pandispanya katları ile hazırlanır.", {
      [`size:serving:${SIZE_OPTIONS.serving[0].id}`]: "780",
      [`size:serving:${SIZE_OPTIONS.serving[1].id}`]: "1100",
    }, { code: "OR-001", ingredients: "Örnek: un, şeker, tereyağı, yumurta, Antep fıstığı", allergens: "Gluten, Süt, Yumurta, Antep fıstığı", mayContain: "Fındık; Susam", lactose: "İçerir", tag: "Etiketsiz" }),
    example("Örnek Ürün", single?.name, "Kısa açıklama: ürünün kartta görünecek tanımı.", { price: "145,50" }, { code: "OR-002", allergens: "Yok" }),
  ];

  return writeXlsx([
    { name: SHEET, rows: [cols.map((c) => c.header)], widths: cols.map((c) => c.width), header: true },
    { name: "Açıklamalar", rows: guide, widths: [34, 30, 90] },
  ]);
}

/* -------------------------------------------------------------------------- */
/* reading rows                                                                */
/* -------------------------------------------------------------------------- */

type ParsedRow = {
  row: number;
  name: string;
  slug: string;
  category: string | null;
  /** the category cell was filled (it may still be unknown) */
  categoryGiven: boolean;
  description: string | null;
  single: number | null;
  /** a price cell could not be read */
  priceInvalid: boolean;
  /** custom: a size outside the site's lists, as the Excel writes it (local preview only) */
  sizes: { kind: SizeKind; id: string; label: string; price: number; custom?: boolean }[];
  stock: Partial<Record<BranchId, boolean>>;
  flags: Partial<Record<FlagKey, boolean>>;
  /** null: empty cell */
  code: string | null;
  ingredients: string | null;
  contains: ParsedAllergenCell;
  mayContain: ParsedAllergenCell;
  /** undefined: empty cell */
  lactose: LactoseInfo | undefined;
  warning: string | null;
  /** null: empty cell; "" = Etiketsiz */
  tag: string | null;
  picture: XlsxPicture | null;
  errors: string[];
  /** variant layout: more different pictures than the one kept (one per size) */
  extraPictures: number;
  /** variant layout: matched by its code only, never by name */
  codeOnly: boolean;
  /** variant layout: the address to use when the name's own is taken */
  altSlug: string | null;
  /** variant layout: which sheet rows the product came from */
  note: string | null;
};

const YES = new Set(["evet", "e", "var", "1", "true", "doğru", "x"]);
const NO = new Set(["hayır", "hayir", "h", "yok", "0", "false", "yanlış"]);
const ACTIVE = new Set(["aktif", "a", "açık", "acik", "1", "true", "evet"]);
const PASSIVE = new Set(["pasif", "p", "kapalı", "kapali", "0", "false", "hayır", "hayir"]);

/** "450", "450,50", "1.250,50", "1250.5", "450 TL" -> the amount; "" -> null */
function parsePrice(raw: string): number | null | "invalid" {
  let t = raw.replace(/\s/g, "").replace(/(tl|₺)$/i, "");
  if (!t) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else t = t.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(t)) return "invalid";
  const n = Number(t);
  const rounded = Math.round(n * 100) / 100;
  if (Math.abs(rounded - n) > 1e-6) return "invalid";
  return isValidPrice(rounded) ? rounded : "invalid";
}

type Sheet = { sheet: string | null; fileErrors: string[]; warnings: string[]; rows: ParsedRow[]; pictures: number };

function readRows(bytes: Uint8Array, limit: number | null): Sheet {
  let xlsx;
  try {
    xlsx = readXlsx(bytes, SHEET);
  } catch (err) {
    if (err instanceof XlsxError) return { sheet: null, fileErrors: [err.message], warnings: [], rows: [], pictures: 0 };
    throw err;
  }
  const numbers = [...xlsx.rows.keys()].sort((a, b) => a - b);
  const headerNo = numbers.find((n) => xlsx.rows.get(n)!.some((c) => c.trim()));
  if (headerNo === undefined) return { sheet: xlsx.name, fileErrors: [`“${xlsx.name}” sayfası boş.`], warnings: [], rows: [], pictures: 0 };
  if (isVariantLayout(xlsx.rows.get(headerNo)!)) return readVariantRows(bytes, xlsx, headerNo, limit);

  const cols = columns();
  const lookup = new Map<string, Column>();
  for (const c of cols) for (const h of [c.header, ...(c.aliases ?? [])]) lookup.set(norm(h), c);

  const fileErrors: string[] = [];
  const warnings: string[] = [];
  const at = new Map<string, number>();
  xlsx.rows.get(headerNo)!.forEach((cell, i) => {
    if (!cell.trim()) return;
    const col = lookup.get(norm(cell));
    if (!col) warnings.push(`Tanınmayan sütun “${cell.trim()}” (${colLetter(i)}) yok sayıldı.`);
    else if (at.has(col.key)) fileErrors.push(`“${col.header.replace(" *", "")}” sütunu iki kez var (${colLetter(at.get(col.key)!)} ve ${colLetter(i)}).`);
    else at.set(col.key, i);
  });
  for (const c of cols) if (c.required === "Evet" && !at.has(c.key)) fileErrors.push(`Zorunlu sütun eksik: “${c.header.replace(" *", "")}” (${headerNo}. satırdaki başlıklarda).`);

  const dataNos = numbers.filter((n) => n > headerNo && xlsx.rows.get(n)!.some((c) => c.trim()));
  if (dataNos.length === 0 && fileErrors.length === 0) fileErrors.push("Dosyada ürün satırı yok.");
  if (dataNos.length > IMPORT_MAX_ROWS) fileErrors.push(`Bir dosyada en fazla ${IMPORT_MAX_ROWS} ürün satırı olabilir (dosyada ${dataNos.length}).`);
  if (fileErrors.length > 0) return { sheet: xlsx.name, fileErrors, warnings, rows: [], pictures: 0 };

  // pictures: each belongs to the row its top-left corner is in
  let read: { pictures: XlsxPicture[]; problems: string[] };
  try {
    read = readXlsxPictures(bytes, xlsx);
  } catch (err) {
    if (err instanceof XlsxError) return { sheet: xlsx.name, fileErrors: [err.message], warnings, rows: [], pictures: 0 };
    throw err;
  }
  warnings.push(...read.problems);
  const dataSet = new Set(dataNos);
  const picturesByRow = new Map<number, XlsxPicture[]>();
  for (const pic of read.pictures) {
    if (!dataSet.has(pic.row)) {
      warnings.push(`${pic.row}. satırdaki görsel bir ürün satırında değil; içe aktarılmaz.`);
      continue;
    }
    picturesByRow.set(pic.row, [...(picturesByRow.get(pic.row) ?? []), pic]);
  }

  const rows = dataNos.map((n): ParsedRow => {
    const cells = xlsx.rows.get(n)!;
    const get = (key: string) => {
      const i = at.get(key);
      return i === undefined ? "" : (cells[i] ?? "");
    };
    const errors: string[] = [];
    const name = clean(get("name"));
    const slug = productSlug(name);
    if (!name) errors.push("Ürün adı boş.");
    else if (name.length < PRODUCT_LIMITS.nameMin || name.length > PRODUCT_LIMITS.nameMax || !slug) {
      errors.push(`Ürün adı ${PRODUCT_LIMITS.nameMin}–${PRODUCT_LIMITS.nameMax} karakter olmalı.`);
    } else if (isCodeProductSlug(slug)) {
      errors.push("Bu ad kod içindeki bir ürünün; Excel ile değiştirilemez.");
    }

    let category: string | null = null;
    const catText = clean(get("category"));
    if (catText) {
      const found = categories.find((c) => norm(c.name) === norm(catText))?.slug ?? productCategoryId(catText.toLowerCase());
      if (found) category = found;
      else errors.push(`Kategori “${catText}” bulunamadı (şablondaki listeye bakın).`);
    }

    const descText = clean(get("description"));
    if (descText.length > PRODUCT_LIMITS.shortMax) errors.push(`Açıklama en fazla ${PRODUCT_LIMITS.shortMax} karakter olabilir (${descText.length}).`);

    let priceInvalid = false;
    const priceOf = (key: string, label: string): number | null => {
      const raw = get(key).trim();
      const p = parsePrice(raw);
      if (p === "invalid") {
        priceInvalid = true;
        errors.push(`“${label}” fiyatı geçersiz: “${raw}” (0’dan büyük, en fazla ${PRODUCT_LIMITS.maxPrice.toLocaleString("tr-TR")} TL; örn. 450 veya 450,50).`);
        return null;
      }
      return p;
    };
    const single = priceOf("price", "Fiyat");
    const sizes: ParsedRow["sizes"] = [];
    for (const s of SIZE_COLUMNS) {
      const p = priceOf(`size:${s.kind}:${s.id}`, s.label);
      if (p !== null) sizes.push({ ...s, price: p });
    }

    const stock: ParsedRow["stock"] = {};
    for (const b of BRANCH_IDS) {
      const v = norm(get(`stock:${b}`));
      if (!v) continue;
      if (ACTIVE.has(v)) stock[b] = true;
      else if (PASSIVE.has(v)) stock[b] = false;
      else errors.push(`“${branchName(b)} Stok” Aktif veya Pasif olmalı (“${get(`stock:${b}`).trim()}”).`);
    }

    const codeText = clean(get("code"));
    const code = normalizeProductCode(codeText);
    if (code === undefined) errors.push(`Ürün kodu “${codeText}” geçersiz (harf, rakam, nokta, tire, alt çizgi; en fazla 40 karakter).`);

    const contains = parseAllergenCell(get("allergens"));
    const mayContain = parseAllergenCell(get("mayContain"));
    for (const [cell, label] of [
      [contains, "Alerjenler"],
      [mayContain, "Eser Miktarda İçerebilir"],
    ] as const) {
      for (const u of cell.unknown) errors.push(`“${label}”: “${u.written}” tanınmadı.${u.hint ? ` ${u.hint}` : " Desteklenen adlar şablonun Açıklamalar sayfasında."}`);
    }
    if (mayContain.none && !mayContain.empty) mayContain.allergens = [];
    const lactoseText = get("lactose").trim();
    const lactose = lactoseText ? parseLactoseCell(lactoseText) : undefined;
    if (lactoseText && lactose === undefined) errors.push(`“Laktoz” İçerir veya Laktozsuz olmalı (“${lactoseText}”).`);
    if (contains.empty && (!mayContain.empty || lactoseText)) errors.push("“Alerjenler” boş; diğer alerjen sütunları doluysa bu da doldurulmalı (alerjen yoksa “Yok”).");

    const pics = picturesByRow.get(n) ?? [];
    if (pics.length > 1) errors.push(`Satırda ${pics.length} görsel var; her ürün için bir görsel olmalı.`);

    const flags: ParsedRow["flags"] = {};
    for (const f of FLAGS) {
      const v = norm(get(f.key));
      if (!v) continue;
      if (YES.has(v)) flags[f.key] = true;
      else if (NO.has(v)) flags[f.key] = false;
      else errors.push(`“${f.header}” Evet veya Hayır olmalı (“${get(f.key).trim()}”).`);
    }

    return {
      row: n,
      name,
      slug,
      category,
      categoryGiven: catText !== "",
      description: descText || null,
      single,
      priceInvalid,
      sizes,
      stock,
      flags,
      code: code ?? null,
      ingredients: get("ingredients").trim() || null,
      contains,
      mayContain,
      lactose: lactoseText ? (lactose ?? undefined) : undefined,
      warning: get("warning").trim() || null,
      tag: (() => {
        const t = clean(get("tag"));
        if (!t) return null;
        return ["etiketsiz", "yok", "-"].includes(t.toLocaleLowerCase("tr")) ? "" : t;
      })(),
      picture: pics.length === 1 ? pics[0] : null,
      extraPictures: 0,
      errors,
      codeOnly: false,
      altSlug: null,
      note: null,
    };
  });
  if (limit !== null && rows.length > limit) {
    warnings.push(`Dosyada ${rows.length} ürün satırı var; yalnızca ilk ${limit} satır işlendi.`);
    return { sheet: xlsx.name, fileErrors, warnings, rows: rows.slice(0, limit), pictures: read.pictures.length };
  }
  return { sheet: xlsx.name, fileErrors, warnings, rows, pictures: read.pictures.length };
}

/* -------------------------------------------------------------------------- */
/* the variant layout: one row per size                                        */
/* -------------------------------------------------------------------------- */

type VariantKey = "order" | "category" | "name" | "size" | "ingredients" | "allergens" | "mayContain" | "price" | "unit" | "picture" | "code";

const VARIANT_HEADERS: Record<VariantKey, string[]> = {
  order: ["sıra", "sıra no", "sira"],
  category: ["kategori"],
  name: ["ürün adı", "ürün"],
  size: ["boy/ambalaj", "boy", "ambalaj", "boyut"],
  ingredients: ["içindekiler"],
  allergens: ["alerjen", "alerjenler"],
  mayContain: ["eser miktarda içerebilir"],
  price: ["fiyat"],
  unit: ["birim"],
  picture: ["ürün görseli", "görsel"],
  code: ["ürün kodu"],
};

/**
 * Excel category names that differ from the site's (anything else must be a
 * site category's name): the sub-category a new product of that name goes to
 * (lib/catalog/taxonomy; a listed product keeps its place in
 * product-registry.json), and the size kind its rows are read with — the one
 * the product Excel was first read with, so a product's sizes keep their keys
 * when its category moves (2026-12-18).
 */
const EXCEL_CATEGORY_MAP: Record<string, { category: string; sizes: SizeKind | "none" }> = {
  "yaş pasta": { category: "yas-pastalar", sizes: "serving" },
  "baton pastalar": { category: "baton-pastalar", sizes: "serving" },
  "diğer pastalar": { category: "yas-pastalar", sizes: "serving" },
  "adet pastalar": { category: "adet-pastalar", sizes: "none" },
  "tuzlu kuru pastalar": { category: "tuzlu-kuru-pastalar", sizes: "weight" },
  "tatlı kuru pastalar": { category: "tatli-kuru-pastalar", sizes: "weight" },
  "kukiler": { category: "tatli-kuru-pastalar", sizes: "none" },
  "paket ürünler": { category: "tatli-kuru-pastalar", sizes: "none" },
  "mayalı": { category: "pogacalar", sizes: "none" },
  "börekler": { category: "ev-borekleri", sizes: "none" },
  "ekmekler": { category: "ekmekler", sizes: "none" },
  "kase tatlılar": { category: "kase-tatlilari", sizes: "none" },
  "diğer tatlılar": { category: "diger-serbetli-tatlilar", sizes: "weight" },
  "baklavalar": { category: "baklavalar", sizes: "weight" },
  "kekler": { category: "dilim-kekler", sizes: "none" },
  "ekler-petifür": { category: "ekler-ve-petifur", sizes: "none" },
  "çikolata ve şekerleme": { category: "spesiyal-cikolatalar", sizes: "pack" },
};

/** "3-4 kişilik" -> "3–4 Kişilik": the Excel's words, written like the site's sizes (a KG row is the 1 kg price, never a custom size). */
function customSizeLabel(text: string): string {
  const t = text.replace(/(\d)\s*-\s*(\d)/g, "$1–$2").replace(/\bkişilik\b/giu, "Kişilik");
  return t.charAt(0).toLocaleUpperCase("tr") + t.slice(1);
}

const vnorm = (s: string) => norm(s).replace(/\s*\/\s*/g, "/");

function isVariantLayout(header: string[]): boolean {
  const h = new Set(header.map(vnorm));
  return VARIANT_HEADERS.order.some((x) => h.has(x)) && VARIANT_HEADERS.unit.some((x) => h.has(x)) && VARIANT_HEADERS.size.some((x) => h.has(x));
}

/** "Yaş Pasta" -> yas-pastalar; a site category's own name or slug (or a former slug) -> itself; else null. */
function siteCategory(text: string): string | null {
  const key = norm(text);
  if (EXCEL_CATEGORY_MAP[key]) return EXCEL_CATEGORY_MAP[key].category;
  return categories.find((c) => norm(c.name) === key)?.slug ?? productCategoryId(text.trim().toLowerCase());
}

/** the size kind an Excel category's rows are read with (see EXCEL_CATEGORY_MAP) */
function excelSizeKind(text: string, category: string): SizeKind | "none" {
  return EXCEL_CATEGORY_MAP[norm(text)]?.sizes ?? variantKindFor(category);
}

/** A stable code for a product without one: its name, and a short hash of category + name. */
function derivedCode(categoryText: string, name: string): string {
  const h = createHash("sha256").update(`${normalizeName(categoryText)}|${normalizeName(name)}`).digest("hex").slice(0, 4).toUpperCase();
  return `${slugify(name).toUpperCase().slice(0, 34).replace(/-+$/g, "")}-${h}`;
}

function readVariantRows(bytes: Uint8Array, xlsx: XlsxSheet, headerNo: number, limit: number | null): Sheet {
  const fileErrors: string[] = [];
  const warnings: string[] = [];
  const at = new Map<VariantKey, number>();
  xlsx.rows.get(headerNo)!.forEach((cell, i) => {
    if (!cell.trim()) return;
    const key = (Object.keys(VARIANT_HEADERS) as VariantKey[]).find((k) => VARIANT_HEADERS[k].includes(vnorm(cell)));
    if (!key) warnings.push(`Tanınmayan sütun “${cell.trim()}” (${colLetter(i)}) yok sayıldı.`);
    else if (at.has(key)) fileErrors.push(`“${cell.trim()}” sütunu iki kez var (${colLetter(at.get(key)!)} ve ${colLetter(i)}).`);
    else at.set(key, i);
  });
  for (const [key, label] of [["order", "Sıra"], ["category", "Kategori"], ["name", "Ürün Adı"], ["size", "Boy / Ambalaj"], ["price", "Fiyat"], ["unit", "Birim"]] as const) {
    if (!at.has(key)) fileErrors.push(`Zorunlu sütun eksik: “${label}” (${headerNo}. satırdaki başlıklarda).`);
  }
  const numbers = [...xlsx.rows.keys()].sort((a, b) => a - b);
  const dataNos = numbers.filter((n) => n > headerNo && xlsx.rows.get(n)!.some((c) => c.trim()));
  if (dataNos.length === 0 && fileErrors.length === 0) fileErrors.push("Dosyada ürün satırı yok.");
  if (fileErrors.length > 0) return { sheet: xlsx.name, fileErrors, warnings, rows: [], pictures: 0 };

  const cell = (n: number, key: VariantKey) => {
    const i = at.get(key);
    return i === undefined ? "" : (xlsx.rows.get(n)![i] ?? "");
  };

  // the products: rows with the same "Sıra", in "Sıra" order (not row order)
  const groups = new Map<string, number[]>();
  const noOrder: number[] = [];
  for (const n of dataNos) {
    const key = clean(cell(n, "order"));
    if (!key) noOrder.push(n);
    else groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  const orderOf = (key: string) => (/^\d+$/.test(key) ? Number(key) : Number.POSITIVE_INFINITY);
  let ordered = [...groups.entries()].sort((a, b) => orderOf(a[0]) - orderOf(b[0]) || a[1][0] - b[1][0]);
  if (ordered.length > IMPORT_MAX_ROWS) {
    return { sheet: xlsx.name, fileErrors: [`Bir dosyada en fazla ${IMPORT_MAX_ROWS} ürün olabilir (dosyada ${ordered.length}).`], warnings, rows: [], pictures: 0 };
  }
  if (noOrder.length > 0) warnings.push(`“Sıra” hücresi boş satırlar içe aktarılmaz: ${noOrder.join(", ")}.`);
  if (limit !== null && ordered.length > limit) {
    warnings.push(`Dosyada ${ordered.length} ürün (${dataNos.length} satır) var; yalnızca “Sıra” sırasına göre ilk ${limit} ürün işlendi (Sıra ${ordered[0][0]}–${ordered[limit - 1][0]}).`);
    ordered = ordered.slice(0, limit);
  }

  let read: { pictures: XlsxPicture[]; problems: string[] };
  try {
    read = readXlsxPictures(bytes, xlsx);
  } catch (err) {
    if (err instanceof XlsxError) return { sheet: xlsx.name, fileErrors: [err.message], warnings, rows: [], pictures: 0 };
    throw err;
  }
  warnings.push(...read.problems);
  const picturesByRow = new Map<number, XlsxPicture[]>();
  for (const pic of read.pictures) picturesByRow.set(pic.row, [...(picturesByRow.get(pic.row) ?? []), pic]);
  const kept = new Set(ordered.flatMap(([, rows]) => rows));
  const strays = read.pictures.filter((p) => !kept.has(p.row) && !dataNos.includes(p.row));
  if (strays.length > 0) warnings.push(`${strays.map((p) => p.row).join(", ")}. satırlardaki görseller bir ürün satırında değil; içe aktarılmaz.`);

  const rows = ordered.map(([order, nos]): ParsedRow => {
    const errors: string[] = [];
    const first = nos[0];
    const same = (key: VariantKey, label: string) => {
      const texts = [...new Set(nos.map((n) => clean(cell(n, key))))];
      if (texts.length > 1) errors.push(`Sıra ${order}: “${label}” satırlar arasında farklı (${nos.join(", ")}. satırlar).`);
      return texts[0] ?? "";
    };
    const name = same("name", "Ürün Adı");
    const catText = same("category", "Kategori");
    const slug = productSlug(name);
    if (!name) errors.push("Ürün adı boş.");
    else if (name.length < PRODUCT_LIMITS.nameMin || name.length > PRODUCT_LIMITS.nameMax || !slug) {
      errors.push(`Ürün adı ${PRODUCT_LIMITS.nameMin}–${PRODUCT_LIMITS.nameMax} karakter olmalı.`);
    }
    const excelCategory = catText ? siteCategory(catText) : null;
    if (catText && !excelCategory) errors.push(`Kategori “${catText}” sitedeki kategorilerle eşleşmedi; içe aktarma eşleştirmesine eklenmeli.`);
    const kind = excelCategory ? excelSizeKind(catText, excelCategory) : null;

    // the sizes: one row each. A size of the site's list for the category keeps
    // its id; any other ("3-4 kişilik", "Orta boy kutu (42 adet)", a price per
    // kg or portion) is kept as the Excel writes it, marked `custom` — the local
    // preview shows it; the database import refuses it (its size lists are fixed).
    let single: number | null = null;
    let priceInvalid = false;
    const sizes: ParsedRow["sizes"] = [];
    const lone = nos.length === 1;
    for (const n of nos) {
      const sizeText = clean(cell(n, "size"));
      const unit = norm(cell(n, "unit")).toLocaleUpperCase("tr");
      const priceRaw = clean(cell(n, "price"));
      const price = parsePrice(priceRaw);
      if (price === null) {
        errors.push(`${n}. satır: fiyat yok${sizeText ? ` (${sizeText})` : ""}; fiyatsız ürün satışa açılmaz.`);
        priceInvalid = true;
        continue;
      }
      if (price === "invalid") {
        errors.push(`${n}. satır: fiyat geçersiz “${priceRaw}”.`);
        priceInvalid = true;
        continue;
      }
      if (!unit) {
        errors.push(`${n}. satır: “Birim” boş.`);
        continue;
      }
      if (unit !== "AD" && unit !== "KG" && unit !== "PO") {
        errors.push(`${n}. satır: birim “${unit}” desteklenmiyor (AD, KG veya PO).`);
        continue;
      }
      if (!kind) continue; // the category error says it
      const standard = (id: string | null, text: string | null) =>
        kind === "none" ? undefined : SIZE_COLUMNS.find((s) => s.kind === kind && (s.id === id || (text !== null && (vnorm(s.label) === vnorm(text) || s.id === vnorm(text)))));
      let opt: { kind: SizeKind; id: string; label: string; custom?: boolean } | undefined;
      if (unit === "KG") {
        // sold by the kilogram: the 1 kg price, whatever the size cell says ("Dökme");
        // 500 g and 750 g are worked out from it (lib/catalog/weight.ts)
        opt = { kind: "weight", id: KG_KEY, label: "1 kg" };
      } else if (sizeText) {
        opt = standard(null, sizeText);
        if (!opt) {
          const label = customSizeLabel(sizeText);
          opt = { kind: kind === "none" ? "pack" : kind, id: slugify(label) || `boy-${n}`, label, custom: true };
        }
      } else if (unit === "AD" && kind === "none" && lone) {
        single = price; // one price, no size
        continue;
      } else {
        const label = unit === "PO" ? "Porsiyon" : "Adet";
        opt = { kind: kind === "none" ? "pack" : kind, id: slugify(label), label, custom: true };
      }
      if (sizes.some((s) => s.id === opt.id)) errors.push(`${n}. satır: “${opt.label}” bu üründe iki kez var.`);
      else sizes.push({ ...opt, price });
    }

    const codeText = clean(same("code", "Ürün Kodu"));
    const givenCode = at.has("code") ? normalizeProductCode(codeText) : name && catText ? derivedCode(catText, name) : null;
    if (givenCode === undefined) errors.push(`Ürün kodu “${codeText}” geçersiz (harf, rakam, nokta, tire, alt çizgi; en fazla 40 karakter).`);
    // the permanent code list: a listed product keeps its code, category and gift flag whatever the Excel's category text says
    const listed = matchRegistry({ code: givenCode ?? null, name, excelCategory: catText, category: excelCategory, codeGiven: at.has("code") });
    if (listed.kind === "ambiguous") {
      errors.push(`“${name}” adı kayıtlı birden fazla ürüne ait (${listed.entries.map((e) => `${e.code} · ${e.excelCategory}`).join(", ")}); hangisi olduğu için satıra “Ürün Kodu” yazılmalı.`);
    }
    const code = listed.kind === "code" || listed.kind === "name" ? listed.entry.code : givenCode;
    const category = listed.kind === "code" || listed.kind === "name" ? listed.entry.category : excelCategory;
    const flags: ParsedRow["flags"] = listed.kind !== "none" && listed.kind !== "ambiguous" && listed.entry.gift ? { isGift: true } : {};

    const contains = parseAllergenCell(same("allergens", "Alerjen"));
    const mayContain = parseAllergenCell(same("mayContain", "Eser Miktarda İçerebilir"));
    for (const [c, label] of [
      [contains, "Alerjen"],
      [mayContain, "Eser Miktarda İçerebilir"],
    ] as const) {
      for (const u of c.unknown) errors.push(`“${label}”: “${u.written}” tanınmadı.${u.hint ? ` ${u.hint}` : ""}`);
    }
    if (mayContain.none && !mayContain.empty) mayContain.allergens = [];
    if (contains.empty && !mayContain.empty) errors.push("“Alerjen” boş; eser miktar bilgisi varsa bu da doldurulmalı.");

    // one picture per product: the same picture on each size row counts once
    const pics = nos.flatMap((n) => picturesByRow.get(n) ?? []);
    const distinct = new Map<string, XlsxPicture>();
    for (const p of pics) distinct.set(sha256(p.bytes), distinct.get(sha256(p.bytes)) ?? p);

    return {
      row: first,
      name,
      slug,
      category,
      categoryGiven: catText !== "",
      description: null,
      single,
      priceInvalid,
      sizes,
      stock: {},
      flags,
      code: code ?? null,
      ingredients: same("ingredients", "İçindekiler") || null,
      contains,
      mayContain,
      lactose: undefined,
      warning: null,
      tag: null,
      // several different pictures (one per size): the first row's is kept; the database import refuses it
      picture: distinct.size >= 1 ? [...distinct.values()][0] : null,
      extraPictures: Math.max(0, distinct.size - 1),
      errors,
      codeOnly: !at.has("code"),
      altSlug: catText && slug ? productSlug(`${name} ${catText}`) : null,
      note: `Sıra ${order} · Excel satırı ${nos.join(", ")}`,
    };
  });
  return { sheet: xlsx.name, fileErrors, warnings, rows, pictures: read.pictures.length };
}

/* -------------------------------------------------------------------------- */
/* planning                                                                    */
/* -------------------------------------------------------------------------- */

type ExtrasOp = { details?: ProductDetailsFields; tagIds?: string[]; expectedVersion: number };
type PictureOp = { bytes: Uint8Array; uploadId: string };

type Op =
  | {
      kind: "create";
      requestId: string;
      fields: ProductFields;
      /** an address other than the name's own (the name's is taken) */
      slug: string | null;
      /** publish right after creating (Merkez chose it; the product is complete) */
      publish: boolean;
      extras: ExtrasOp | null;
      picture: PictureOp | null;
    }
  | {
      kind: "update";
      id: string;
      version: number;
      /** keep the product's own address (one given at import) */
      slug: string | undefined;
      fields: ProductFields | null;
      overrides: { key: string; price: number }[];
      extras: ExtrasOp | null;
      picture: PictureOp | null;
    };

type Planned = { view: ImportRowView; op: Op | null };

/** What else the plan needs: the stored extras (null: 0018 missing), labels, photo hashes. */
type PlanContext = {
  extras: Map<string, ProductExtras> | null;
  tags: ProductTag[];
  /** several labels per product (migration 0023) */
  multiTags: boolean;
  imageShas: Map<string, string>;
  options: ImportOptions;
};

const sizeLabel = (key: string) => (key === "" ? "Fiyat" : (SIZE_COLUMNS.find((s) => s.id === key)?.label ?? key));
const yesNo = (b: boolean) => (b ? "Evet" : "Hayır");
const stockText = (v: boolean | undefined) => (v === undefined ? "seçilmedi" : v ? "Aktif" : "Pasif");
const pricesText = (sizes: { key: string; price: number | null }[]) =>
  sizes.map((s) => `${s.key === "" ? "" : `${sizeLabel(s.key)} `}${s.price === null ? "—" : formatTL(s.price)}`).join(" · ");

/** The same code (or, without one, the same name) always gives the same request id: importing it again returns the first draft. */
const requestIdFor = (slug: string, code: string | null) =>
  `imp-${createHash("sha256").update(code ? `catalog-import:code:${code}` : `catalog-import:${slug}`).digest("hex").slice(0, 40)}`;

/** A stable upload id for a picture of a row: the same picture again is not stored twice. */
function pictureUploadId(key: string, sha: string): string {
  const h = createHash("sha256").update(`catalog-import-picture:${key}:${sha}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

function diff(a: AdminProduct, b: ProductFields): string[] {
  const out: string[] = [];
  if (a.name !== b.name) out.push(`Ad: ${a.name} → ${b.name}`);
  if (a.categorySlug !== b.categorySlug) out.push(`Kategori: ${categoryName(a.categorySlug) ?? "—"} → ${categoryName(b.categorySlug) ?? "—"}`);
  if (a.shortDescription !== b.shortDescription) out.push("Açıklama güncellenir");
  const before = new Map(a.sizes.map((s) => [s.key, s.price]));
  const after = new Map(b.sizes.map((s) => [s.key, s.price]));
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const x = before.get(key);
    const y = after.get(key);
    if (x === y) continue;
    const fmt = (v: number | null | undefined) => (v === undefined ? "yok" : v === null ? "—" : formatTL(v));
    out.push(`${sizeLabel(key)}: ${fmt(x)} → ${fmt(y)}`);
  }
  for (const br of BRANCH_IDS) {
    if (a.branchStock[br] !== b.branchStock[br]) out.push(`${branchName(br)} stok: ${stockText(a.branchStock[br])} → ${stockText(b.branchStock[br])}`);
  }
  if (a.imageId !== b.imageId) out.push(a.imageId ? "Görsel değişir (dosyadaki görsel)" : "Görsel eklenir (dosyadaki görsel)");
  if (a.allergens !== b.allergens) out.push("Kısa alerjen notu güncellenir");
  for (const f of FLAGS) if (a[f.key] !== b[f.key]) out.push(`${f.header}: ${yesNo(a[f.key])} → ${yesNo(b[f.key])}`);
  return out;
}

const EMPTY_EXTRAS = (productId: string): ProductExtras => ({
  productId,
  version: 0,
  tagIds: [],
  productCode: null,
  ingredients: null,
  allergens: { status: "unknown", contains: [], mayContain: [], nutsContain: [], nutsMayContain: [], lactose: null, warning: null },
});

const allergenSummary = (d: ProductDetailsFields) => {
  if (d.allergens.status !== "declared") return "girilmedi";
  const c = containsText(d.allergens);
  const m = mayContainText(d.allergens);
  const l = d.allergens.lactose ? LACTOSE_LABEL[d.allergens.lactose] : "";
  return [c ? `İçerir: ${c}` : "Alerjen bildirilmedi", m ? `Eser miktarda: ${m}` : "", l].filter(Boolean).join(" · ");
};

/** The row's code, ingredients, allergens and label against what the product has (or nothing, for a new one). */
function planExtras(
  r: ParsedRow,
  current: ProductExtras,
  ctx: PlanContext,
  errors: string[],
): { op: ExtrasOp | null; changes: string[]; code: string | null } {
  const detailsGiven = r.code !== null || r.ingredients !== null || !r.contains.empty || r.warning !== null;
  if (!detailsGiven && r.tag === null) return { op: null, changes: [], code: current.productCode };
  if (ctx.extras === null) {
    errors.push("Ürün kodu, içindekiler, alerjen ve etiket sütunları kaydedilemez: bu veritabanında migration 0018 uygulanmadı.");
    return { op: null, changes: [], code: null };
  }
  const changes: string[] = [];
  const op: ExtrasOp = { expectedVersion: current.version };

  if (detailsGiven) {
    const base = current.allergens;
    const warning = r.warning ?? base.warning;
    const allergens = r.contains.empty
      ? { ...base, warning }
      : {
          status: "declared" as const,
          contains: r.contains.allergens,
          mayContain: r.mayContain.allergens,
          nutsContain: r.contains.nuts,
          nutsMayContain: r.mayContain.nuts,
          lactose: r.lactose ?? null,
          warning,
        };
    const checked = checkDetails({ productCode: r.code ?? current.productCode, ingredients: r.ingredients ?? current.ingredients, allergens });
    if (!checked.ok) {
      errors.push(...(Object.values(checked.errors).filter(Boolean) as string[]));
    } else {
      const d = checked.value;
      if (d.productCode !== current.productCode) changes.push(`Ürün kodu: ${current.productCode ?? "—"} → ${d.productCode ?? "—"}`);
      if (d.ingredients !== current.ingredients) changes.push(current.ingredients ? "İçindekiler güncellenir" : "İçindekiler eklenir");
      const before = allergenSummary({ ...current, allergens: current.allergens });
      const after = allergenSummary(d);
      if (before !== after) changes.push(`Alerjenler: ${before} → ${after}`);
      if ((d.allergens.warning ?? null) !== (current.allergens.warning ?? null)) changes.push(current.allergens.warning ? "Alerjen uyarısı güncellenir" : "Alerjen uyarısı eklenir");
      if (changes.length > 0) op.details = d;
    }
  }

  if (r.tag !== null) {
    // the cell lists every label of the product ("Şefin İmza Lezzeti, Dünya Lezzetleri"); "" = Etiketsiz
    const tagIds: string[] = [];
    let tagOk = true;
    for (const written of r.tag === "" ? [] : r.tag.split(/[,;]/).map((t) => t.trim()).filter(Boolean)) {
      // a badge also by a name it had before ("Şefin Seçimi")
      const mark = markOfTag({ name: written });
      const tag = ctx.tags.find((t) => (mark ? t.mark === mark : tagNameKey(t.name) === tagNameKey(written)));
      if (!tag) errors.push(`“${written}” adlı ürün etiketi yok; önce panelde oluşturun (Excel’den etiket oluşturulmaz).`);
      else if (!tag.active) errors.push(`“${tag.name}” etiketi pasif; önce panelde etkinleştirin.`);
      if (!tag?.active) tagOk = false;
      else if (!tagIds.includes(tag.id)) tagIds.push(tag.id);
    }
    if (tagIds.length > 1 && !ctx.multiTags) {
      errors.push("Bir ürüne birden fazla etiket için veritabanı güncellemesi (migration 0023) gerekiyor; şimdilik tek etiket yazın.");
      tagOk = false;
    }
    const world = ctx.tags.find((t) => t.mark === "world");
    if (world && tagIds.includes(world.id) && !current.tagIds.includes(world.id)) {
      errors.push(`“${world.name}” rozeti ülkesiyle birlikte verilir; ürünün Düzenle ekranındaki “Ürün Rozetleri” bölümünden ekleyin.`);
      tagOk = false;
    }
    const same = tagIds.length === current.tagIds.length && tagIds.every((id) => current.tagIds.includes(id));
    if (tagOk && !same) {
      const names = (ids: string[]) => (ids.length ? ids.map((id) => ctx.tags.find((t) => t.id === id)?.name ?? "—").join(", ") : "Etiketsiz");
      changes.push(`Ürün etiketi: ${names(current.tagIds)} → ${names(tagIds)}`);
      op.tagIds = tagIds;
    }
  }
  const code = op.details ? op.details.productCode : current.productCode;
  return { op: op.details !== undefined || op.tagIds !== undefined ? op : null, changes, code: r.code ?? code };
}

/** The row's picture: checked like a photo picked in the product form. */
function planPicture(r: ParsedRow, key: string, errors: string[]): { op: PictureOp; view: NonNullable<ImportRowView["picture"]>; sha: string } | null {
  if (!r.picture) return null;
  const bytes = new Uint8Array(r.picture.bytes);
  const header = readImageHeader(bytes);
  if (!header) {
    errors.push("Görsel JPEG, PNG veya WebP değil.");
    return null;
  }
  const problem = imageProblem({ width: header.width, height: header.height, bytes: bytes.length, animated: header.animated });
  if (problem) {
    errors.push(`Görsel: ${problem}`);
    return null;
  }
  const sha = sha256(bytes);
  return {
    op: { bytes, uploadId: pictureUploadId(key, sha) },
    view: { state: "new", width: header.width, height: header.height, kb: Math.round(bytes.length / 1024) },
    sha,
  };
}

function plan(sheet: Sheet, existing: AdminProduct[], priceRows: Map<string, ProductPriceRecord>, ctx: PlanContext): Planned[] {
  const bySlug = new Map(existing.map((p) => [p.slug, p]));
  const byName = new Map(existing.map((p) => [productSlug(p.name), p]));
  const byId = new Map(existing.map((p) => [p.id, p]));
  const byCode = new Map<string, string>();
  for (const e of ctx.extras?.values() ?? []) if (e.productCode) byCode.set(e.productCode, e.productId);
  const firstRow = new Map<string, number>();
  // addresses in use, and those the file's new products take (in file order)
  const takenSlugs = new Set(existing.map((p) => p.slug));
  const defaultStock: Partial<Record<BranchId, boolean>> = {};
  if (ctx.options.newStock) for (const b of BRANCH_IDS) defaultStock[b] = ctx.options.newStock === "active";

  return sheet.rows.map((r): Planned => {
    const errors = [...r.errors];
    if (r.extraPictures > 0) errors.push(`${r.extraPictures + 1} farklı görsel var (her boy için ayrı); her ürün için bir görsel olmalı.`);
    // the variant layout matches by code only: the same name may be another category's product
    const nameMatch = r.slug && !r.codeOnly ? (bySlug.get(r.slug) ?? byName.get(r.slug) ?? null) : null;
    const codeOwner = r.code ? byCode.get(r.code) : undefined;
    const codeMatch = codeOwner ? (byId.get(codeOwner) ?? null) : null;
    if (codeOwner && !codeMatch) errors.push(`Ürün kodu ${r.code} listelenmeyen bir ürüne ait; Excel ile değiştirilemez.`);
    if (codeMatch && nameMatch && codeMatch.id !== nameMatch.id) {
      errors.push(`Ürün kodu ${r.code} “${codeMatch.name}” ürününün, ad ise “${nameMatch.name}” ürününün; satır iki farklı ürünü gösteriyor.`);
    }
    const match = codeMatch ?? nameMatch;
    const current = match ? (ctx.extras?.get(match.id) ?? EMPTY_EXTRAS(match.id)) : EMPTY_EXTRAS("");
    if (match && !codeMatch && r.code && current.productCode && current.productCode !== r.code) {
      errors.push(`“${match.name}” ürününün kodu ${current.productCode}, dosyada ${r.code}. Kod değişikliği panelden yapılır.`);
    }

    const dupKeys = [...(match ? [`id:${match.id}`] : r.codeOnly ? [] : [`slug:${r.slug}`]), ...(r.code ? [`code:${r.code}`] : [])];
    if (r.slug || r.code) {
      const earlier = dupKeys.map((k) => firstRow.get(k)).find((n) => n !== undefined);
      if (earlier !== undefined) errors.push(`Aynı ürün ${earlier}. satırda da var; bir ürün dosyada bir kez yer almalı.`);
      else for (const k of dupKeys) firstRow.set(k, r.row);
    }

    const category = r.category ?? productCategoryId(match?.categorySlug) ?? null;
    const view = (action: ImportAction, extra: Partial<ImportRowView> = {}): ImportRowView => ({
      row: r.row,
      name: r.name || "—",
      category: categoryName(category),
      action,
      messages: [],
      changes: [],
      prices: "",
      code: r.code ?? current.productCode,
      allergenMatches: [
        ...r.contains.matches.map((m) => `${m.written} → ${m.became}`),
        ...r.mayContain.matches.map((m) => `Eser: ${m.written} → ${m.became}`),
      ],
      picture: null,
      ...extra,
      ...(r.note ? { messages: [r.note, ...(extra.messages ?? [])] } : {}),
    });

    // the prices the row gives, for the category it ends up in
    const prices: { key: string; price: number }[] = [];
    if (match && !category && (r.single !== null || r.sizes.length > 0) && !r.categoryGiven) errors.push("Fiyatlar için kategori gerekli.");
    if (category) {
      const kind = variantKindFor(category);
      const catName = categoryName(category);
      if (kind === "none") {
        if (r.sizes.some((x) => x.custom)) errors.push(`“${r.sizes.map((x) => x.label).join(", ")}” sitenin boy listesinde yok; veritabanına aktarmak için boy eşleştirmesi gerekir.`);
        else if (r.sizes.length > 0) errors.push(`“${catName}” kategorisinde boyut yok; fiyatı “Fiyat (TL)” sütununa yazın.`);
        if (r.single !== null) prices.push({ key: "", price: r.single });
      } else {
        if (r.single !== null) errors.push(`“${catName}” kategorisinde fiyat boyut sütunlarına yazılır (${SIZE_OPTIONS[kind].map((o) => o.label).join(", ")}).`);
        for (const s of r.sizes) {
          if (s.custom) errors.push(`“${s.label}” sitenin boy listesinde yok; veritabanına aktarmak için boy eşleştirmesi gerekir.`);
          else if (s.kind !== kind) errors.push(`“${s.label}” “${catName}” kategorisinin boyutu değil.`);
          else prices.push({ key: s.id, price: s.price });
        }
      }
    }

    const extras = planExtras(r, current, ctx, errors);
    const picture = planPicture(r, r.code ?? r.slug, errors);
    const pictureView = picture ? { ...picture.view } : null;

    if (!match) {
      if (r.name && !r.categoryGiven) errors.push("Kategori boş.");
      if (r.category && prices.length === 0 && !r.priceInvalid) {
        errors.push(variantKindFor(r.category) === "none" ? "Fiyat girilmedi." : "En az bir boyutun fiyatını girin.");
      }
      if (errors.length > 0) return { view: view("error", { messages: errors, picture: pictureView }), op: null };
      const checked = checkDraft({
        name: r.name,
        categorySlug: r.category,
        shortDescription: r.description,
        imageId: null,
        sizes: prices,
        branchStock: { ...defaultStock, ...r.stock },
        allergens: null,
        cakeMessage: r.flags.cakeMessage ?? false,
        isNew: r.flags.isNew ?? false,
        isBestSeller: r.flags.isBestSeller ?? false,
        isGift: r.flags.isGift ?? false,
      });
      if (!checked.ok) return { view: view("error", { messages: Object.values(checked.errors).filter(Boolean) as string[] }), op: null };
      // the name's address is taken (the same name in another category): the category is added
      let slug: string | null = null;
      if (takenSlugs.has(checked.slug)) {
        if (r.codeOnly && r.altSlug && !takenSlugs.has(r.altSlug)) slug = r.altSlug;
        else return { view: view("error", { messages: [`“${checked.slug}” adresi başka bir ürünün; ürün adını değiştirin.`] }), op: null };
      }
      takenSlugs.add(slug ?? checked.slug);
      const problems = Object.values(publishProblems(checked.value)).filter(Boolean) as string[];
      const publish = ctx.options.publishNew && problems.length === 0;
      const notes = [
        publish
          ? "Eklenir ve yayınlanır: sitede görünür."
          : ctx.options.publishNew
            ? `Taslak olarak eklenir (yayınlanamaz: ${problems.join(" ")}).`
            : "Taslak olarak eklenir; “Yayında” işaretlenene kadar sitede görünmez.",
        picture ? "Dosyadaki görsel ürüne eklenir." : "Görsel yok: sitede Funda logosu gösterilir; görsel sonra ürün formundan eklenebilir.",
      ];
      if (slug) notes.push(`Aynı adda başka bir ürün olduğu için adresi “${slug}” olur.`);
      if (BRANCH_IDS.some((b) => checked.value.branchStock[b] === undefined)) notes.push("Şube stokları eksik; yayından önce formda seçilir.");
      if (r.contains.empty && extras.op?.details === undefined) notes.push("Alerjen bilgisi girilmedi; ürün sayfasında “henüz girilmedi” yazar.");
      return {
        view: view("create", { messages: notes, changes: extras.changes, prices: pricesText(checked.value.sizes), picture: pictureView }),
        op: { kind: "create", requestId: requestIdFor(checked.slug, r.code), fields: checked.value, slug, publish, extras: extras.op, picture: picture?.op ?? null },
      };
    }

    // an existing panel product: empty cells keep what it has
    const categoryChanged = r.category !== null && r.category !== productCategoryId(match.categorySlug);
    if (categoryChanged && prices.length === 0) errors.push("Kategori değişiyorsa yeni kategorinin fiyatlarını da girin.");
    if (errors.length > 0) return { view: view("error", { messages: errors, picture: pictureView }), op: null };

    // the same picture as the product's: nothing to upload
    const samePicture = picture !== null && match.imageId !== null && ctx.imageShas.get(match.imageId) === picture.sha;
    if (samePicture && pictureView) pictureView.state = "same";
    const pictureOp = picture && !samePicture ? picture.op : null;

    const sizes = new Map<string, number | null>(categoryChanged ? [] : match.sizes.map((s) => [s.key, s.price]));
    for (const p of prices) sizes.set(p.key, p.price);
    const fieldsFor = (imageId: string | null) =>
      checkDraft({
        name: r.name,
        categorySlug: category,
        shortDescription: r.description ?? match.shortDescription,
        imageId,
        sizes: [...sizes].map(([key, price]) => ({ key, price })),
        branchStock: { ...match.branchStock, ...r.stock },
        allergens: match.allergens,
        cakeMessage: r.flags.cakeMessage ?? match.cakeMessage,
        isNew: r.flags.isNew ?? match.isNew,
        isBestSeller: r.flags.isBestSeller ?? match.isBestSeller,
        isGift: r.flags.isGift ?? match.isGift,
      });
    const checked = fieldsFor(match.imageId);
    if (!checked.ok) return { view: view("error", { messages: Object.values(checked.errors).filter(Boolean) as string[] }), op: null };
    if (match.status === "published") {
      const problems = Object.values(publishProblems(checked.value)).filter(Boolean) as string[];
      if (problems.length > 0) return { view: view("error", { messages: problems.map((p) => `Yayındaki ürün: ${p}`) }), op: null };
    }

    const fieldChanges = diff(match, checked.value);
    const changes = [...fieldChanges];
    if (pictureOp) changes.push(match.imageId ? "Görsel değişir (dosyadaki görsel)" : "Görsel eklenir (dosyadaki görsel)");
    changes.push(...extras.changes);
    // a Merkez price set on the list wins on the site: the file's price replaces it
    const overrides: { key: string; price: number }[] = [];
    for (const p of prices) {
      const stored = priceRows.get(priceKey(match.id, p.key));
      if (stored && stored.price !== p.price) {
        overrides.push(p);
        changes.push(`Merkez fiyatı (${sizeLabel(p.key)}): ${formatTL(stored.price)} → ${formatTL(p.price)}`);
      }
    }
    const notes = match.status === "draft" ? ["Taslak; yayın durumu değişmez."] : ["Yayın durumu değişmez."];
    if (changes.length === 0) {
      return {
        view: view("unchanged", { messages: ["Dosyadaki bilgiler mevcut ürünle aynı."], prices: pricesText(checked.value.sizes), picture: pictureView }),
        op: null,
      };
    }
    return {
      view: view("update", { changes, messages: notes, prices: pricesText(checked.value.sizes), picture: pictureView }),
      op: {
        kind: "update",
        id: match.id,
        version: match.version,
        slug: productSlug(match.name) === productSlug(r.name) ? match.slug : undefined,
        fields: fieldChanges.length > 0 || pictureOp ? checked.value : null,
        overrides,
        extras: extras.op,
        picture: pictureOp,
      },
    };
  });
}

const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function countViews(rows: ImportRowView[]): Record<ImportAction, number> {
  const counts: Record<ImportAction, number> = { create: 0, update: 0, unchanged: 0, error: 0 };
  for (const r of rows) counts[r.action]++;
  return counts;
}

/* -------------------------------------------------------------------------- */
/* preview / commit                                                            */
/* -------------------------------------------------------------------------- */

/** The stored extras and labels (null: 0018 not applied) and, when the file has pictures, the products' photo hashes. */
async function planContext(existing: AdminProduct[], sheet: Sheet, options: ImportOptions): Promise<{ ctx: PlanContext; warnings: string[] }> {
  const warnings: string[] = [];
  let extras: Map<string, ProductExtras> | null = null;
  let tags: ProductTag[] = [];
  let multiTags = false;
  try {
    const [list, t, multi] = await Promise.all([listAllExtras(), listTags(), multiTagsSupported()]);
    extras = new Map(list.map((e) => [e.productId, e]));
    tags = t;
    multiTags = multi;
  } catch (err) {
    if (!(err instanceof ExtrasNotReadyError || err instanceof ExtrasUnavailableError)) throw err;
  }
  let imageShas = new Map<string, string>();
  const ids = existing.map((p) => p.imageId).filter((id): id is string => Boolean(id));
  if (ids.length > 0 && sheet.rows.some((r) => r.picture)) {
    try {
      imageShas = await productStore.imageShas(ids);
    } catch {
      warnings.push("Mevcut ürün görselleri karşılaştırılamadı; dosyadaki görseller yeni görsel olarak gösterilir.");
    }
  }
  return { ctx: { extras, tags, multiTags, imageShas, options }, warnings };
}

/** Nothing is written. Without the product tables (0013) the rows are still checked; "ready" is false. */
export async function previewImport(scope: AdminScope, bytes: Uint8Array, options: ImportOptions = DEFAULT_IMPORT_OPTIONS): Promise<ImportPreview> {
  let existing: AdminProduct[] = [];
  let notice: string | null = null;
  try {
    existing = await listProducts(scope); // also: Merkez only, open on this deployment
  } catch (err) {
    if (err instanceof ProductNotReadyError) {
      notice = "İçe aktarılamaz: ürün tabloları bu veritabanında henüz kurulmadı (migration 0013). Önizleme yalnızca dosyayı denetler; hiçbir şey kaydedilmez.";
    } else if (err instanceof ProductStoreUnavailableError) {
      notice = "İçe aktarılamaz: bu ortamda veritabanı bağlantısı yok. Önizleme yalnızca dosyayı denetler.";
    } else throw err;
  }
  const warnings: string[] = [];
  let priceRows = new Map<string, ProductPriceRecord>();
  try {
    await refreshProductPrices({ strict: true });
    priceRows = priceRowsForCalculation() ?? priceRows;
  } catch {
    warnings.push("Merkez fiyatları şu an okunamadı; fiyat karşılaştırması eksik olabilir. İçe aktarma sırasında yeniden okunur.");
  }

  const sheet = readRows(bytes, options.limit);
  let rows: ImportRowView[] = [];
  if (sheet.fileErrors.length === 0) {
    const { ctx, warnings: ctxWarnings } = await planContext(existing, sheet, options);
    warnings.push(...ctxWarnings);
    if (ctx.extras === null && sheet.rows.some((r) => r.code || r.ingredients || !r.contains.empty || r.warning || r.tag !== null)) {
      warnings.push("Alerjen, içindekiler, ürün kodu ve etiket sütunları bu veritabanında kaydedilemez (migration 0018 uygulanmadı); bu sütunları dolu satırlar hata verir.");
    }
    rows = plan(sheet, existing, priceRows, ctx).map((p) => p.view);
  }
  return {
    sheet: sheet.sheet,
    digest: digestOf(bytes),
    fileErrors: sheet.fileErrors,
    warnings: [...sheet.warnings, ...warnings],
    rows,
    counts: countViews(rows),
    pictures: sheet.pictures,
    ready: notice === null,
    notice,
  };
}

function failureMessage(err: unknown): string | null {
  if (err instanceof ProductValidationError) return Object.values(err.errors).filter(Boolean).join(" ");
  if (err instanceof ProductRefusedError) return refusalMessage(err.code);
  if (err instanceof ImageRejectedError) return `Görsel kaydedilmedi: ${err.reason}`;
  return null;
}

/** Saves a row's code / allergens / label after its product; a failure here is reported on the row. */
async function saveRowExtras(scope: AdminScope, productId: string, op: ExtrasOp, freshVersion: boolean): Promise<string | null> {
  try {
    const expectedVersion = freshVersion ? (await readProductExtras(productId)).version : op.expectedVersion;
    await saveProductExtras({ account: "merkez", name: scope.user.name }, productId, { expectedVersion, details: op.details, tagIds: op.tagIds });
    return null;
  } catch (err) {
    if (err instanceof ExtrasRefusedError) return extrasRefusalMessage(err.code);
    console.error("[catalog import] extras not saved", { productId, error: (err as Error).message.slice(0, 200) });
    return "kayıt servisi hata verdi";
  }
}

async function uploadPicture(scope: AdminScope, picture: PictureOp): Promise<string> {
  const saved = await uploadProductImage(scope, { clientUploadId: picture.uploadId, bytes: picture.bytes, declaredType: null });
  return saved.image.id;
}

/**
 * Writes the valid rows of the previewed file, one by one. A row the
 * database refuses is reported and the next row goes on; if the store
 * itself fails, the remaining rows are not tried (and say so).
 */
export async function commitImport(
  scope: AdminScope,
  bytes: Uint8Array,
  expectedDigest: unknown,
  approveUpdates: boolean,
  options: ImportOptions = DEFAULT_IMPORT_OPTIONS,
): Promise<ImportResult> {
  if (typeof expectedDigest !== "string" || expectedDigest !== digestOf(bytes)) throw new ImportFileChangedError();
  const existing = await listProducts(scope); // Merkez only; 0013 missing -> ProductNotReadyError (nothing written)
  try {
    await refreshProductPrices({ strict: true });
  } catch {
    throw new ImportPricesUnavailableError();
  }
  const priceRows = priceRowsForCalculation();
  if (!priceRows) throw new ImportPricesUnavailableError();

  const sheet = readRows(bytes, options.limit);
  if (sheet.fileErrors.length > 0) throw new XlsxError(sheet.fileErrors.join(" "));
  const { ctx } = await planContext(existing, sheet, options);
  const planned = plan(sheet, existing, priceRows, ctx);
  // existing products are never overwritten without Merkez approving the listed updates
  if (!approveUpdates && planned.some((p) => p.op?.kind === "update")) throw new ImportNeedsApprovalError();

  const results: ImportOutcome[] = [];
  let stopped: string | null = null;
  for (const { view, op } of planned) {
    const base = { row: view.row, name: view.name };
    if (!op) {
      results.push(view.action === "error" ? { ...base, outcome: "failed", message: `İçe aktarılmadı: ${view.messages.join(" ")}` } : { ...base, outcome: "unchanged", message: null });
      continue;
    }
    if (stopped) {
      results.push({ ...base, outcome: "skipped", message: stopped });
      continue;
    }
    try {
      if (op.kind === "create") {
        const imageId = op.picture ? await uploadPicture(scope, op.picture) : null;
        const saved = await saveProduct(scope, { clientRequestId: op.requestId, fields: { ...op.fields, imageId } }, op.slug ? { slug: op.slug } : {});
        // a product created by an earlier, interrupted run still gets its code / allergens
        const extrasMissing = op.extras && (!saved.duplicate || (await readProductExtras(saved.product.id)).productCode === null);
        const extrasProblem = op.extras && extrasMissing ? await saveRowExtras(scope, saved.product.id, op.extras, true) : null;
        if (extrasProblem) {
          results.push({ ...base, outcome: "failed", message: `Ürün taslak olarak eklendi, ancak alerjen/etiket bilgisi kaydedilemedi: ${extrasProblem}. Yayınlanmadı.` });
          continue;
        }
        // published only with its allergen information saved
        let publishNote = "";
        if (op.publish && saved.product.status === "draft") {
          try {
            const p = await setProductStatus(scope, { id: saved.product.id, expectedVersion: saved.product.version, status: "published" });
            publishNote = p.status === "published" ? " Yayınlandı." : "";
          } catch (err) {
            results.push({ ...base, outcome: "failed", message: `Ürün taslak olarak eklendi, ancak yayınlanamadı: ${failureMessage(err) ?? "kayıt servisi hata verdi"}.` });
            continue;
          }
        }
        results.push(
          saved.duplicate
            ? {
                ...base,
                outcome: "unchanged",
                message:
                  (saved.product.name === op.fields.name
                    ? "Daha önce içe aktarılmış; yeni ürün oluşturulmadı."
                    : `Daha önce içe aktarılmış (şimdiki adı “${saved.product.name}”); yeni ürün oluşturulmadı.`) + publishNote,
              }
            : { ...base, outcome: "created", message: `${imageId ? "Görselli" : "Görselsiz (Funda logosu)"} ${publishNote ? "eklendi ve yayınlandı." : "taslak olarak eklendi."}` },
        );
        continue;
      }
      if (op.picture && op.fields) {
        const imageId = await uploadPicture(scope, op.picture);
        await saveProduct(scope, { id: op.id, expectedVersion: op.version, fields: { ...op.fields, imageId } }, op.slug ? { slug: op.slug } : {});
      } else if (op.fields) await saveProduct(scope, { id: op.id, expectedVersion: op.version, fields: op.fields }, op.slug ? { slug: op.slug } : {});
      if (op.extras) {
        const problem = await saveRowExtras(scope, op.id, op.extras, false);
        if (problem) {
          results.push({ ...base, outcome: "failed", message: `${op.fields ? "Ürün güncellendi, ancak " : ""}alerjen/etiket bilgisi kaydedilemedi: ${problem}.` });
          continue;
        }
      }
      try {
        for (const o of op.overrides) await saveProductPrice(op.id, o.key, o.price, scope.user.name);
      } catch (err) {
        console.error("[catalog import] price not saved", { productId: op.id, error: (err as Error).message.slice(0, 200) });
        results.push({ ...base, outcome: "failed", message: op.fields ? "Ürün güncellendi, ancak Merkez fiyatı kaydedilemedi." : "Merkez fiyatı kaydedilemedi." });
        continue;
      }
      results.push({ ...base, outcome: "updated", message: null });
    } catch (err) {
      const known = failureMessage(err);
      if (known) {
        results.push({ ...base, outcome: "failed", message: known });
        continue;
      }
      console.error("[catalog import] row failed", { row: view.row, error: (err as Error).message.slice(0, 200) });
      results.push({ ...base, outcome: "failed", message: "Kaydedilemedi: kayıt servisi hata verdi." });
      stopped = "Denenmedi: önceki satırda kayıt servisi hata verdi. Dosyayı tekrar yükleyebilirsiniz; aktarılan satırlar tekrar oluşturulmaz.";
    }
  }

  const counts: ImportResult["counts"] = { created: 0, updated: 0, unchanged: 0, failed: 0, skipped: 0 };
  for (const r of results) counts[r.outcome]++;
  return { results, counts };
}

/**
 * The products a file describes, as read and checked on their own (nothing is
 * compared with or written to a database) — for the local product preview
 * (scripts/local-product-preview.ts).
 */
export function readImportFile(bytes: Uint8Array, limit: number | null) {
  return readRows(bytes, limit);
}

export { XlsxError };
