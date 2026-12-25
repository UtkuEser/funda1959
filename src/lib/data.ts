import { imageFromFolders, PRODUCT_PLACEHOLDER_IMAGE, productImage } from "./product-images";
import { cardMessageCategory } from "./birthday-card";
import type { AllergenInfo } from "./catalog/allergens";
import { cardMessageAllowed, DELIVERY_INFO, extraOptionsOf, unitText, type ProductContent, type ProductPhoto } from "./catalog/content";
import { LEGACY_WORLD_CATEGORY, sortMarks, type TagMark } from "./catalog/tags";
import { currentSizeKey, defaultOption, KG_KEY, sellsByWeight, withWeightOptions } from "./catalog/weight";
import { worldProducts, type WorldInfo } from "./catalog/world-flavours";
import { worldCounts, worldTexts } from "./catalog/world-words";
import {
  ALL_LISTING_SLUGS,
  inListing,
  listingRef,
  mainCategory,
  PRODUCT_SUB_CATEGORIES,
  productCategoryId,
  subCategory,
} from "./catalog/taxonomy";

export type Category = {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  gradient: string;
  accentColor: string;
};

export type Product = {
  id: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  description: string;
  shortDescription: string;
  tags: string[];
  isFeatured?: boolean;
  isSpecialOccasion?: boolean;
  gradient: string;
  price?: string;
};

/**
 * Extra fields the product catalog / listing experience needs. Kept as a
 * side map (not baked into `products`) so existing pages that import
 * `products` / `featuredProducts` stay untouched. Ready to move onto a
 * real product model / backend later.
 */
export type CatalogMeta = {
  priceValue: number;
  oldPrice?: string;
  isNew?: boolean;
  isBestSeller?: boolean;
  isGift?: boolean;
  customizable?: boolean;
  servingOptions?: string[];
  weightOptions?: string[];
  features?: string[];
  occasions?: string[]; // cake occasion slugs (pasta category only)
  availableBranches?: string[]; // branch ids
};

export type CatalogProduct = Product &
  CatalogMeta & {
    displayPrice: string;
    /** the price a card shows and sorts by: its starting option's (sold only by weight: 1 kg), else the single price (D16) */
    cardPrice: number;
    slug: string;
    /** category-based demo photo (public path), or null -> gradient fallback */
    image: string | null;
    /** premium label ("Ürün Etiketi", 0018) — only an active one Merkez assigned; never generated */
    label?: string;
    /** icon labels on the photo (Şefin İmza Lezzeti, Dünya Lezzetleri, Çok Satanlar), in their fixed order */
    marks?: TagMark[];
    /** Dünya Lezzetleri: country, story line and place in the collection (only with that mark) */
    world?: WorldInfo;
    /** what the card's price is for: the option of a product sold by weight ("1 kg") or with a default of its own, a single-price product's unit ("1 Kutu") */
    cardUnit?: string;
    /** alternative text of the photo, when the panel has one (else the name) */
    imageAlt?: string;
  };

const TR_MAP: Record<string, string> = {
  ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u",
  Ç: "c", Ğ: "g", İ: "i", I: "i", Ö: "o", Ş: "s", Ü: "u",
};

export const slugify = (value: string): string =>
  value
    .split("")
    .map((c) => TR_MAP[c] ?? c)
    .join("")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export type Branch = {
  id: string;
  name: string;
  shortName: string;
  description: string;
  address: string;
  neighborhood: string;
  phone: string;
  mapUrl: string;
  hours: string;
  gradient: string;
};

/**
 * The categories a product can belong to: the sub-categories of the shared
 * taxonomy (lib/catalog/taxonomy.ts), in display order. `slug` is the
 * sub-category's permanent id — what a product's `categorySlug` holds.
 */
export const categories: Category[] = PRODUCT_SUB_CATEGORIES.map((c) => ({
  id: c.id,
  name: c.label,
  slug: c.id,
  description: c.description,
  shortDescription: "",
  gradient: c.gradient,
  accentColor: "",
}));

/**
 * The demo products that lived here (p1–p18) were removed when the real
 * products arrived (2026-12-17; copy in funda1959-urun-yedek-2026-12-17).
 * Every product now comes from the database (`catalog_products`): with no
 * database read the catalog is empty — no demo product can come back.
 * Old orders keep their own copy of name, size and price (order_items).
 */
export const products: Product[] = [];

export const branches: Branch[] = [
  {
    id: "gop",
    name: "Funda 1959 GOP",
    shortName: "GOP",
    description: "Gaziosmanpaşa'nın kalbinde, Ankara'nın en prestijli mahallelerinden birinde yer alan ana şubemiz. Geniş oturma alanı ve tam ürün çeşidiyle hizmetinizde.",
    address: "Kızkulesi Sokak No:12/A, Gaziosmanpaşa, Ankara",
    neighborhood: "Gaziosmanpaşa",
    phone: "+90 312 447 00 00",
    mapUrl: "https://maps.google.com/?q=Gaziosmanpaşa+Ankara",
    hours: "Hft İçi: 08:00 – 22:00 | Hft Sonu: 08:00 – 23:00",
    gradient: "from-[#F0E8D5] to-[#E8D5B5]",
  },
  {
    id: "panora",
    name: "Funda 1959 Panora",
    shortName: "Panora",
    description: "Panora AVM içindeki şubemiz, alışveriş aralarında ya da özel bir buluşma için ideal bir durak. Modern iç mekanı ve geniş pastane vitriниyle.",
    address: "Panora AVM, Kızılay, Ankara",
    neighborhood: "Kızılay",
    phone: "+90 312 448 00 00",
    mapUrl: "https://maps.google.com/?q=Panora+AVM+Ankara",
    hours: "Her Gün: 10:00 – 22:00",
    gradient: "from-[#EDE5D8] to-[#E0D0C0]",
  },
  {
    id: "incek",
    name: "Funda 1959 İncek",
    shortName: "İncek TONA",
    description: "İncek TONA Residence'ın içinde yer alan en yeni şubemiz. Sakin ve yeşil bir ortamda premium cafe-patisserie deneyimi.",
    address: "TONA Residence, Alacaatlı Mahallesi, Kanuni Sultan Süleyman Bulvarı D:160/K, Çankaya/Ankara",
    neighborhood: "Alacaatlı",
    phone: "+90 312 449 00 00",
    mapUrl: "https://maps.google.com/?q=İncek+TONA+Residence+Ankara",
    hours: "Her Gün: 09:00 – 22:00",
    gradient: "from-[#EAE2D5] to-[#DDD0C0]",
  },
];

export const storyTimeline = [
  {
    year: "1959",
    title: "Kökler",
    description: "Ankara'nın kalbinde, küçük ama özeni büyük bir dükkânda başlayan bir lezzet hikayesi. Kurucumuz, aileden gelen ustalığı ve şehrin tatlı özlemini bir araya getirdi.",
  },
  {
    year: "1970'ler",
    title: "Pastacılığa Geçiş",
    description: "Geleneksel Türk tatlılarının yanı sıra Avrupa pastacılığından ilham alarak vitrinimize yeni lezzetler kattık. Fransız usulü kremalı pastalar ve el yapımı çikolatalar dönemin yenilikleriydi.",
  },
  {
    year: "1990'lar",
    title: "Ankara'da Funda 1959",
    description: "Marka adını ve kimliğini pekiştirdiğimiz on yıl. Gaziosmanpaşa şubemiz Ankaralıların gözde buluşma noktalarından birine dönüştü.",
  },
  {
    year: "2010'lar",
    title: "Büyüyen Bir Aile",
    description: "Panora şubesiyle yeni bir sayfanın başlangıcı. Şehrin farklı noktalarına yayılırken marka özümüzdeki kaliteden asla taviz vermedik.",
  },
  {
    year: "Bugün",
    title: "Gelenekten Geleceğe",
    description: "Üç şube, on yılların birikimi ve hâlâ aynı özenle hazırlanan lezzetler. Funda 1959, geçmişinden güç alarak geleceğe yürümeye devam ediyor.",
  },
];

export const featuredProducts = products.filter(p => p.isFeatured);
export const specialOccasionProducts = products.filter(p => p.isSpecialOccasion);

/* Curated showcase for the homepage vitrine (İmza Lezzetlerimiz) — the first
 * featured product from four different categories, so the four cards show four
 * different demo photos. */
export const signatureProducts = (() => {
  const seen = new Set<string>();
  const picks: Product[] = [];
  for (const p of featuredProducts) {
    if (seen.has(p.categorySlug)) continue;
    seen.add(p.categorySlug);
    picks.push(p);
    if (picks.length === 4) break;
  }
  return picks;
})();

/* Homepage — kategori kartları. Every href is a real route; `links` are the
 * card's sub-options (revealed on hover/focus) and the card's "N farklı
 * seçenek" line counts exactly those links. */
export type HomeCategory = {
  name: string;
  href: string;
  image: string;
  alt: string;
  links: { label: string; href: string }[];
};

/** The four home cards: a main category of the taxonomy each, its sub-categories as the card's options. */
const HOME_CARDS: { mainId: string; name?: string; image: string; alt: string; before?: string[]; after?: { label: string; href: string }[]; alsoMains?: string[] }[] = [
  {
    mainId: "pastalar",
    image: "/products/yas-pastalar/cilekli-cikolatali-pasta.jpg",
    alt: "Çilek ve çikolata parçalarıyla süslenmiş çikolatalı yaş pasta",
    after: [{ label: "Kutlama Pastanızı Bulun", href: "/ozel-gun" }],
  },
  {
    mainId: "cikolatalar",
    image: "/products/cikolatalar/cikolatalar1-detay.jpg",
    alt: "Siyah kutuda el yapımı çikolatalar",
    after: [{ label: "Hediye Seçkileri", href: "/hediyelikler" }],
  },
  {
    mainId: "tatlilar",
    image: "/products/sutlu-tatlilar/sutlu3.jpg",
    alt: "Cam kasede, üstü karamelize sütlü tatlı",
  },
  {
    mainId: "borekler",
    image: "/products/borekler-ve-mayalilar/borek2.jpg",
    alt: "Mermer tabakta çıtır börekler",
    alsoMains: ["mayalilar-ve-ekmekler", "kuru-pastalar"],
  },
];

/**
 * The home page's category cards, from the shared taxonomy. `visible`: the
 * listings that have products (null = not known: everything shown); an empty
 * category is never offered.
 */
export function homeCategories(visible: ReadonlySet<string> | null): HomeCategory[] {
  const shown = (slug: string) => !visible || visible.has(slug);
  return HOME_CARDS.filter((c) => shown(mainCategory(c.mainId)!.slug)).map((c) => {
    const main = mainCategory(c.mainId)!;
    return {
      name: c.name ?? main.label,
      href: `/lezzetlerimiz/${main.slug}`,
      image: c.image,
      alt: c.alt,
      links: [
        ...PRODUCT_SUB_CATEGORIES.filter((s) => s.mainId === main.id && shown(s.slug)).map((s) => ({ label: s.label, href: `/lezzetlerimiz/${s.slug}` })),
        ...(c.alsoMains ?? [])
          .map((id) => mainCategory(id)!)
          .filter((m) => shown(m.slug))
          .map((m) => ({ label: m.label, href: `/lezzetlerimiz/${m.slug}` })),
        ...(c.after ?? []),
      ],
    };
  });
}

/* Homepage — Hediyelik Seçimler / Sevdiklerinize Funda'dan */
export const giftHeroImage = imageFromFolders(["cikolatalar", "kuru-pastalar", "atistirmaliklar"], 0);

export const giftCollections = [
  {
    title: "Hediyelik Çikolatalar",
    description: "El yapımı pralin ve trüf çeşitleriyle hazırlanan çikolatalar.",
    href: "/lezzetlerimiz/cikolatalar",
    gradient: "from-[#D8C1A8] to-[#B4906F]",
    image: imageFromFolders(["cikolatalar"], 0),
  },
  {
    title: "Özel Kutular",
    description: "Doğum günü, yeni iş ya da bir teşekkür için özenle hazırlanan kutular.",
    href: "/lezzetlerimiz/cikolatalar",
    gradient: "from-[#EDE3D2] to-[#D6C0A4]",
    image: imageFromFolders(["kuru-pastalar", "atistirmaliklar"], 0),
  },
  {
    title: "Tatlı & Kurabiye Seçkileri",
    description: "Çayın yanına yakışan kurabiye ve mini tatlı derlemeleri.",
    href: "/lezzetlerimiz/kuru-pastalar",
    gradient: "from-[#EAD9C0] to-[#D2B78E]",
    // atıştırmalıklar has no photo now: a different kurabiye than "Özel Kutular" above
    image: imageFromFolders(["atistirmaliklar", "kuru-pastalar"], 3),
  },
];

/* Homepage — brand-story band. No dedicated archive photo yet; the "1959'dan
 * Bugüne" hero still is reused with a light warm/sepia treatment in the UI. */
export const brandStoryImage = "/home/hero/1959-dan-bugune.webp";

/* Homepage — kısa marka zaman çizelgesi */
export const homeStoryMilestones = [
  { year: "1959", label: "Kuruluş" },
  { year: "1980", label: "Pastacılığa geçiş" },
  { year: "Bugün", label: "Üç mağaza" },
];

export const getCategoryBySlug = (slug: string) =>
  categories.find(c => c.slug === slug);

export const getProductsByCategory = (slug: string) =>
  products.filter(p => p.categorySlug === slug);

/* ---------------------------------------------------------------------------
 * Product detail model: sizes and their catalog prices (used by the catalog
 * cards below and by the detail page)
 * ------------------------------------------------------------------------- */

export type DeliveryType = "address" | "pickup";
export type VariantKind = "serving" | "weight" | "pack" | "none";
export type ProductVariant = {
  id: string;
  label: string;
  price: number;
  /** struck-through old price of this size, where we set one (D18, D21) */
  oldPrice?: string;
  /** the default Merkez chose for the product (0029) */
  preferred?: true;
};

type ProductDetailMeta = {
  longDescription?: string;
  images?: string[]; // gradient class fragments used as placeholders
  maxCakeMessageLength?: number;
  availableDeliveryTypes?: DeliveryType[];
  extraOptions?: string[];
  allergens?: string;
  ingredients?: string;
  storageInfo?: string;
  deliveryInfo?: string;
  quantityEnabled?: boolean;
  relatedProductIds?: string[];
};

export type ProductDetail = CatalogProduct & {
  variantKind: VariantKind;
  basePrice: number;
  variants: ProductVariant[];
  longDescription: string;
  images: string[];
  imageLabels: string[];
  /** the photos' alternative texts (one per image) */
  imageAlts: string[];
  /** photos of single options (0029), by size key: they become the gallery once that option is chosen */
  optionPhotos: Record<string, ProductPhoto[]>;
  maxCakeMessageLength: number | null;
  availableDeliveryTypes: DeliveryType[];
  extraOptions: string[];
  /** "Kutlama Kartı" comes with a message of the customer's own */
  cardMessage: boolean;
  /** the customer can leave a note for this product */
  noteField: boolean;
  /** what the single price is for ("1 Kutu"), when the panel says so */
  unit: string | null;
  /** "Ürün Bilgilendirmesi" */
  infoNote: string;
  /** the panel's own title and description for search results; null = the automatic ones */
  seoTitle: string | null;
  seoDescription: string | null;
  /** the older free-text allergen note (code sample data / panel field), shown as a warning when no new one exists */
  allergens: string;
  ingredients: string;
  /** structured allergen information Merkez entered (0018); null or status "unknown" = not entered yet */
  allergenInfo: AllergenInfo | null;
  storageInfo: string;
  deliveryInfo: string;
  quantityEnabled: boolean;
  relatedProducts: CatalogProduct[];
};

export const deliveryTimeSlots = [
  "10:00 – 12:00",
  "12:00 – 14:00",
  "14:00 – 16:00",
  "16:00 – 18:00",
  "18:00 – 20:00",
  "20:00 – 22:00",
];

/* sizes, smallest first: [id, label] */
const SERVING: [string, string][] = [["4-6", "4–6 Kişilik"], ["8-10", "8–10 Kişilik"], ["12-15", "12–15 Kişilik"], ["15-20", "15–20 Kişilik"]];
/**
 * A product sold by weight stores its 1 kg price only; 500 g and 750 g are
 * worked out from it (lib/catalog/weight.ts). 1.5 kg is no longer sold.
 */
const WEIGHT: [string, string][] = [[KG_KEY, "1 kg"]];
const PACK: [string, string][] = [["6", "6'lı"], ["12", "12'li"], ["24", "24'lü"]];
/** Size prices of code products (none since the demo products were removed; panel products carry their own). */
const SIZE_PRICES: Record<string, ProductVariant[]> = {};

/**
 * How a product's sizes are chosen: its category's kind, or — for a product
 * with its own size names in a category without sizes (local Excel preview) —
 * "weight" when every name is a weight, else "pack". "none": a single price.
 */
export function productVariantKind(product: Pick<CatalogProduct, "id" | "categorySlug">): VariantKind {
  return variantKindOf(productSizes(product), product.categorySlug);
}

export function variantKindOf(variants: ProductVariant[], categorySlug: string): VariantKind {
  if (variants.length === 0) return "none";
  // a 1 kg price: sold by weight, whatever the category (with other options too: "Seçenekler")
  if (sellsByWeight(variants)) return "weight";
  const kind = variantKindFor(categorySlug);
  if (kind !== "none") return kind;
  return variants.every((v) => /\b(k?g|gr)\b/i.test(v.label)) ? "weight" : "pack";
}

/** The size kind of a category (an older category value reads as its new sub-category). */
export function variantKindFor(categorySlug: string): VariantKind {
  const id = productCategoryId(categorySlug);
  return id ? (subCategory(id)?.sizeKind ?? "none") : "none";
}

/** The sizes each kind offers, smallest first — a product added in the panel (D45) picks from these (weight: the 1 kg price). */
export const SIZE_OPTIONS: Record<Exclude<VariantKind, "none">, { id: string; label: string }[]> = {
  serving: SERVING.map(([id, label]) => ({ id, label })),
  weight: WEIGHT.map(([id, label]) => ({ id, label })),
  pack: PACK.map(([id, label]) => ({ id, label })),
};

/** The site's own name of a standard size ("4-6" -> "4–6 Kişilik"), for an option without a name of its own. */
export function standardOptionLabel(key: string): string | null {
  return Object.values(SIZE_OPTIONS).flat().find((o) => o.id === key)?.label ?? null;
}

const productDetailMeta: Record<string, ProductDetailMeta> = {};

/** The sizes a product sells in with their catalog prices, smallest first ([] = a single price). */
export function productSizes(product: Pick<CatalogProduct, "id">): ProductVariant[] {
  return SIZE_PRICES[product.id] ?? addedProductSizes(product.id);
}

/* ---------------------------------------------------------------------------
 * Product catalog (Lezzetlerimiz listing)
 * ------------------------------------------------------------------------- */

const ALL_BRANCHES = ["gop", "panora", "incek"];

const catalogMeta: Record<string, CatalogMeta> = {};

const categoryImageIndex = new Map<string, number>();

export const catalogProducts: CatalogProduct[] = products.map((p) => {
  const meta = catalogMeta[p.id] ?? { priceValue: 0 };
  const idx = categoryImageIndex.get(p.categorySlug) ?? 0;
  categoryImageIndex.set(p.categorySlug, idx + 1);
  // D16: a card shows its starting option's price as it is (no "from" wording;
  // sold only by weight: 1 kg), and only that option's old price, if any (D21)
  const smallest = defaultOption(productSizes(p));
  return {
    ...p,
    ...meta,
    slug: slugify(p.name),
    cardPrice: smallest?.price ?? meta.priceValue,
    displayPrice: smallest ? `₺${smallest.price.toLocaleString("tr-TR")}` : p.price ?? `₺${meta.priceValue.toLocaleString("tr-TR")}`,
    oldPrice: smallest ? smallest.oldPrice : meta.oldPrice,
    image: productImage(p.categorySlug, idx),
  };
});

/* ---------------------------------------------------------------------------
 * Products added in the admin panel (D45) — published ones only
 *
 * There are no code products any more (see `products`). Products Merkez adds
 * live in the database (`catalog_products`, 0013); the server loads the
 * PUBLISHED ones (never drafts or unpublished ones) and registers them here
 * (`setPublishedProducts`), and pages hand the same list to the browser, so
 * every listing, search, detail page and order check sees one catalog:
 * `allCatalogProducts()`. Nothing registered -> an empty catalog.
 * ------------------------------------------------------------------------- */

/** A published product from the database, as the storefront needs it (no audit fields). */
export type PublishedProduct = {
  /** "n" + 12 hex — never one of the code ids */
  id: string;
  slug: string;
  name: string;
  categorySlug: string;
  shortDescription: string;
  /** public image address, or null (gradient placeholder) */
  imageUrl: string | null;
  /**
   * catalog prices: one per size id (smallest first), or a single `{ key: "" }`.
   * `label`: the product's own size name, when it isn't one of the category's
   * sizes (only the local Excel preview sets it; database products never do).
   */
  sizes: { key: string; price: number; label?: string }[];
  /** only what Merkez entered — null when nothing was entered (never generated) */
  allergens: string | null;
  /** the customer may write a message on it (pasta yazısı) */
  cakeMessage: boolean;
  isNew: boolean;
  isBestSeller: boolean;
  isGift: boolean;
  /** branch -> active (true) / passive (false), until the branch's own stock rows exist */
  branchStock: Record<string, boolean>;
  updatedAt: string;
  /**
   * A listing page's copy (`getListingData`): the description, allergen note
   * and branch stock are left out (cards never show them). Part of the
   * registry key, so a page with the full product registers it again.
   */
  listingOnly?: true;
};

/** Per product: its active label and badges, ingredients and allergen information (0018) and the panel's other fields (0029), as the storefront shows them. */
export type StorefrontExtras = Record<
  string,
  { label: string | null; marks?: TagMark[]; world?: WorldInfo; ingredients: string | null; allergens: AllergenInfo; content?: ProductContent }
>;

type AddedCatalog = {
  /** published products + hidden code products + extras: changes when any does */
  key: string;
  extras: StorefrontExtras;
  published: Map<string, PublishedProduct>;
  products: CatalogProduct[];
  /** code products Merkez took off the site ("Yayında" unticked, D48) */
  hidden: Set<string>;
  /** the storefront: visible code products, then published panel products */
  all: CatalogProduct[];
  /** for the panel: every code product (hidden ones too), then published panel products */
  withHidden: CatalogProduct[];
};

/**
 * The registered list lives on globalThis (shared by the server's module
 * copies). Read through a function: `catalogProducts` above is built while
 * this module loads and already asks `productSizes` -> here.
 */
function addedCatalog(): AddedCatalog | undefined {
  return (globalThis as unknown as { __fundaAddedCatalog?: AddedCatalog }).__fundaAddedCatalog;
}

const codeIds = new Set(catalogProducts.map((p) => p.id));
const codeSlugs = new Set(catalogProducts.map((p) => p.slug));

/** The product slugs of the code catalog — a product added in the panel can't take one. */
export function isCodeProductSlug(slug: string): boolean {
  return codeSlugs.has(slug);
}

/** A product's options as sold, with the default Merkez chose for it marked. */
function addedSizesOf(p: PublishedProduct, content?: ProductContent): ProductVariant[] {
  const options = listedSizesOf(p);
  const chosen = content?.defaultOption;
  return chosen && options.some((o) => o.id === chosen) ? options.map((o) => (o.id === chosen ? { ...o, preferred: true as const } : o)) : options;
}

/** The options a product's page lists, in its order (500 g and 750 g along with 1 kg). */
export function listedSizesOf(p: Pick<PublishedProduct, "categorySlug" | "sizes">): ProductVariant[] {
  // a former key of the 1 kg price ("kg", before 2026-12-18) reads as "1kg"
  const sizes = p.sizes.filter((s) => s.key !== "").map((s) => ({ ...s, key: currentSizeKey(s.key) }));
  // with a name of the product's own among them: as listed, then the gram options
  if (sizes.some((s) => s.label)) return withWeightOptions(sizes.map((s) => ({ id: s.key, label: s.label ?? standardOptionLabel(s.key) ?? s.key, price: s.price })));
  const kind = variantKindFor(p.categorySlug);
  const prices = new Map(sizes.map((s) => [s.key, s.price]));
  const listed: ProductVariant[] = kind === "none" ? [] : SIZE_OPTIONS[kind].filter((o) => prices.has(o.id)).map((o) => ({ id: o.id, label: o.label, price: prices.get(o.id)! }));
  // a 1 kg price sells by weight in any category
  if (prices.has(KG_KEY) && !listed.some((o) => o.id === KG_KEY)) listed.push({ id: KG_KEY, label: "1 kg", price: prices.get(KG_KEY)! });
  // an older weight product priced at 500 g only (no 1 kg price to work from): offered as it is
  if (kind === "weight" && !prices.has(KG_KEY) && prices.has("500g")) listed.push({ id: "500g", label: "500 g", price: prices.get("500g")! });
  return withWeightOptions(listed);
}

/** "₺1.350", "₺562,50" — kuruş shown only when there are any (lib/cart-utils formatTL) */
function tl(n: number): string {
  const v = Math.round(n * 100) / 100;
  const digits = Number.isInteger(v) ? 0 : 2;
  return `₺${v.toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`;
}

/** a short, stable fingerprint of the extras (part of the registry key) */
function extrasKey(extras: StorefrontExtras): string {
  const text = JSON.stringify(Object.keys(extras).sort().map((k) => [k, extras[k]]));
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}:${(h >>> 0).toString(36)}`;
}

/** The product's own marks: Çok Satanlar from its flag, Dünya Lezzetleri from the former sub-category. */
function baseMarks(p: { id: string; isBestSeller?: boolean }, legacyWorld: boolean): TagMark[] {
  const out: TagMark[] = [];
  if (p.isBestSeller) out.push("bestseller");
  if (legacyWorld || legacyWorldIds.has(p.id)) out.push("world");
  return out;
}

// products still stored under the removed "Dünya Lezzetleri" sub-category (until the 2026-12 data
// step moves them): they list in Tatlı Kuru Pastalar and carry the Dünya Lezzetleri mark
const legacyWorldIds = new Set<string>();

function withLabel(p: CatalogProduct, extras: StorefrontExtras): CatalogProduct {
  const x = extras[p.id];
  const label = x?.label ?? undefined;
  const marks = sortMarks([...baseMarks(p, false), ...(x?.marks ?? [])]);
  const world = marks.includes("world") ? x?.world : undefined;
  const sameMarks = marks.join() === (p.marks ?? []).join() && world === p.world;
  if (label === p.label && sameMarks) return p;
  const next = { ...p };
  if (label) next.label = label;
  else delete next.label;
  if (marks.length > 0) next.marks = marks;
  else delete next.marks;
  if (world) next.world = world;
  else delete next.world;
  // the Çok Satanlar label counts as the flag (home section, sorting, Hızlı Sipariş filter)
  if (marks.includes("bestseller")) next.isBestSeller = true;
  return next;
}

function toCatalogProduct(p: PublishedProduct, content?: ProductContent): CatalogProduct {
  // an older category value (before the 2026-12-18 taxonomy) reads as its new sub-category
  const categorySlug = productCategoryId(p.categorySlug) ?? p.categorySlug;
  if (p.categorySlug === LEGACY_WORLD_CATEGORY) legacyWorldIds.add(p.id);
  else legacyWorldIds.delete(p.id);
  const marks = sortMarks(baseMarks(p, p.categorySlug === LEGACY_WORLD_CATEGORY));
  const category = categories.find((c) => c.slug === categorySlug);
  const sizes = addedSizesOf(p, content);
  // the starting option: Merkez's choice, else sold only by weight -> 1 kg (2026-12-22), else the first
  const smallest = defaultOption(sizes);
  const priceValue = smallest?.price ?? p.sizes.find((s) => s.key === "")?.price ?? 0;
  const cardUnit = smallest
    ? sellsByWeight(sizes) || (smallest.preferred && smallest !== sizes[0])
      ? smallest.label
      : undefined
    : content?.salesUnit && unitText(content.salesUnit);
  return {
    id: p.id,
    name: p.name,
    categorySlug,
    categoryName: category?.name ?? "",
    description: p.shortDescription,
    shortDescription: p.shortDescription,
    tags: [],
    gradient: category?.gradient ?? "from-[#EAD9C8] to-[#D9C2AA]",
    priceValue,
    ...(p.isNew ? { isNew: true } : {}),
    ...(p.isBestSeller ? { isBestSeller: true } : {}),
    ...(p.isGift ? { isGift: true } : {}),
    ...(p.cakeMessage ? { customizable: true } : {}),
    availableBranches: ALL_BRANCHES,
    slug: p.slug,
    cardPrice: priceValue,
    displayPrice: tl(priceValue),
    ...(cardUnit ? { cardUnit } : {}),
    image: p.imageUrl ?? PRODUCT_PLACEHOLDER_IMAGE,
    ...(content?.imageAlt && p.imageUrl ? { imageAlt: content.imageAlt } : {}),
    ...(marks.length > 0 ? { marks } : {}),
  };
}

/** Usable on the storefront: a database id and slug, an existing category, a price. */
function isStorefrontProduct(p: PublishedProduct): boolean {
  return (
    /^n[0-9a-f]{12}$/.test(p.id) &&
    !codeIds.has(p.id) &&
    !codeSlugs.has(p.slug) &&
    productCategoryId(p.categorySlug) !== null &&
    p.sizes.length > 0
  );
}

/** "Gösterim sırası" (0029): the numbered products first, smallest number first; all others after them, in the order they came. */
function inDisplayOrder(list: PublishedProduct[], extras: StorefrontExtras): PublishedProduct[] {
  const place = (p: PublishedProduct) => extras[p.id]?.content?.displayOrder ?? Number.MAX_SAFE_INTEGER;
  return list.some((p) => extras[p.id]?.content?.displayOrder) ? [...list].sort((a, b) => place(a) - place(b)) : list;
}

/**
 * Registers the published products (server: after each read; browser: from
 * the page). The same list twice is a no-op, so listings keep their identity.
 */
export function setPublishedProducts(
  list: PublishedProduct[],
  hiddenCodeIds: string[] = hiddenProductIds(),
  extras: StorefrontExtras = storefrontExtras(),
): void {
  const usable = inDisplayOrder(list.filter(isStorefrontProduct), extras);
  const hidden = [...new Set(hiddenCodeIds.filter((id) => codeIds.has(id)))].sort();
  const xKey = Object.keys(extras).length > 0 ? extrasKey(extras) : "";
  const key = `${usable.map((p) => `${p.id}@${p.updatedAt}${p.listingOnly ? "~" : ""}`).join("|")}#${hidden.join(",")}#${xKey}`;
  if ((addedCatalog()?.key ?? "##") === key) return;
  const labelled = xKey !== "";
  const products = usable.map((p) => withLabel(toCatalogProduct(p, extras[p.id]?.content), extras));
  const code = labelled ? catalogProducts.map((p) => withLabel(p, extras)) : catalogProducts;
  const hiddenSet = new Set(hidden);
  const visibleCode = hidden.length > 0 ? code.filter((p) => !hiddenSet.has(p.id)) : code;
  (globalThis as unknown as { __fundaAddedCatalog?: AddedCatalog }).__fundaAddedCatalog = {
    key,
    extras,
    published: new Map(usable.map((p) => [p.id, p])),
    products,
    hidden: hiddenSet,
    all: products.length > 0 || hidden.length > 0 || labelled ? [...visibleCode, ...products] : catalogProducts,
    withHidden: products.length > 0 || labelled ? [...code, ...products] : catalogProducts,
  };
}

/** The registered extras (labels, ingredients, allergens) — what pages hand to the browser. */
export function storefrontExtras(): StorefrontExtras {
  return addedCatalog()?.extras ?? {};
}

/** Code products currently off the site (D48). */
export function hiddenProductIds(): string[] {
  return [...(addedCatalog()?.hidden ?? [])];
}

/** Is this code product off the site? (a hidden product is not listed, found or ordered) */
export function isHiddenProduct(id: string): boolean {
  return addedCatalog()?.hidden.has(id) ?? false;
}

/** The panel's list: every code product (hidden ones too), then the published panel products. */
export function catalogWithHidden(): CatalogProduct[] {
  return addedCatalog()?.withHidden ?? catalogProducts;
}

/** The registered published products (what pages hand to the browser). */
export function publishedProducts(): PublishedProduct[] {
  return [...(addedCatalog()?.published.values() ?? [])];
}

/** One published product added in the panel, or undefined (a code product, a draft, unknown). */
export function publishedProduct(id: string): PublishedProduct | undefined {
  return addedCatalog()?.published.get(id);
}

/** Changes whenever the registered list changes — a memo key for listings built from it. */
export function catalogVersion(): string {
  return addedCatalog()?.key ?? "";
}

/** The storefront catalog: the visible code products, then the published ones added in the panel. */
export function allCatalogProducts(): CatalogProduct[] {
  return addedCatalog()?.all ?? catalogProducts;
}

function addedProductSizes(id: string): ProductVariant[] {
  const p = publishedProduct(id);
  return p ? addedSizesOf(p, storefrontExtras()[id]?.content) : [];
}

export const getCatalogProductBySlug = (slug: string) =>
  allCatalogProducts().find((p) => p.slug === slug);

/** Listings where the cake-only filters (occasion, serving size) apply. */
export const cakeCatalogSlugs = ["yas-pastalar"];

/** Contextual (pasta-only) filter: occasion. */
export const catalogPastaOccasions: { value: string; label: string }[] = [
  { value: "all", label: "Tümü" },
  { value: "dogum-gunu", label: "Doğum Günü" },
  { value: "dugun-nisan", label: "Düğün & Nişan" },
  { value: "kutlama", label: "Kutlama" },
  { value: "kisiye-ozel", label: "Kişiye Özel" },
];

/** Contextual (pasta-only) filter: serving size. */
export const catalogServingOptions = [
  "4–6 Kişilik",
  "8–10 Kişilik",
  "12–15 Kişilik",
  "15+ Kişilik",
];

/**
 * The products of a listing: "tumu" = all; a main category = every product of
 * its sub-categories; a sub-category = its own products; Hediyelikler (and
 * its sub-categories) = the gift-marked products. Unknown -> all.
 */
export function catalogProductsForCategory(slug: string): CatalogProduct[] {
  const all = allCatalogProducts();
  if (slug === "tumu") return all;
  const ref = listingRef(slug);
  if (!ref) return all;
  return all.filter((p) => inListing(ref, p.categorySlug, Boolean(p.isGift)));
}

/* ---------------------------------------------------------------------------
 * Listing routes — one taxonomy (lib/catalog/taxonomy.ts) for /lezzetlerimiz
 * and /lezzetlerimiz/[kategori]
 * ------------------------------------------------------------------------- */

export type CatalogListing = {
  slug: string;
  title: string;
  description: string;
  /** the main category this listing is or belongs to ("tumu" for all products) */
  mainSlug: string;
  /** the sub-category, when the listing is one */
  subSlug: string | null;
  products: CatalogProduct[];
};

/**
 * Resolves a listing URL slug: "tumu", a main category (pastalar, tatlilar, …)
 * or a sub-category (yas-pastalar, baklavalar, …). Null for anything else.
 */
export function resolveCatalogListing(slug: string): CatalogListing | null {
  // the Dünya Lezzetleri sales page (/dunya-lezzetleri): the products with the label — the cards' icon,
  // the product pages and the campaign page read the same — in the collection's own order
  if (slug === WORLD_LISTING_SLUG) {
    const products = worldProducts(allCatalogProducts());
    return {
      slug,
      title: "Dünya Lezzetleri",
      description: worldTexts(worldCounts(products)).listing,
      // not a category: no category of the menu is marked as the current one
      mainSlug: WORLD_LISTING_SLUG,
      subSlug: null,
      products,
    };
  }
  if (slug === "tumu") {
    return {
      slug,
      title: "Lezzetlerimiz",
      description: "Funda'nın günlük üretiminden kutlama pastalarına, tüm lezzetleri keşfedin.",
      mainSlug: "tumu",
      subSlug: null,
      products: allCatalogProducts(),
    };
  }
  const ref = listingRef(slug);
  if (!ref) return null;
  return {
    slug,
    title: ref.sub?.label ?? ref.main.label,
    description: ref.sub?.description ?? ref.main.description,
    mainSlug: ref.main.slug,
    subSlug: ref.sub?.slug ?? null,
    products: catalogProductsForCategory(slug),
  };
}

/** The Dünya Lezzetleri sales page's listing (/dunya-lezzetleri — not a /lezzetlerimiz category). */
export const WORLD_LISTING_SLUG = "dunya-lezzetleri";

/** every slug /lezzetlerimiz/[kategori] can render */
export const catalogListingSlugs: string[] = ALL_LISTING_SLUGS;

/**
 * A celebration cake (cake finder, recommendations): a yaş or baton pasta, or
 * a whole cheesecake (sold in sizes) — what "Yaş Pastalar" held before the
 * 2026-12-18 categories.
 */
export function isCelebrationCake(p: Pick<CatalogProduct, "id" | "categorySlug">): boolean {
  if (p.categorySlug === "yas-pastalar" || p.categorySlug === "baton-pastalar") return true;
  return p.categorySlug === "cheesecake" && productSizes(p).length > 0;
}

/** A product's main category (label and address), from its sub-category. */
export function productMainCategory(categorySlug: string): { slug: string; label: string } | null {
  const sub = subCategory(categorySlug);
  const main = sub ? mainCategory(sub.mainId) : undefined;
  return main ? { slug: main.slug, label: main.label } : null;
}

/* ---------------------------------------------------------------------------
 * Product detail
 * ------------------------------------------------------------------------- */

/** "Mum Ekle" and "Kutlama Kartı" on their own, while the panel says nothing about them */
export const offersCakeExtras = (kind: VariantKind, categorySlug: string): boolean => kind === "serving" || cardMessageCategory(categorySlug);
/** the note field, likewise */
export const offersNote = (kind: VariantKind, cakeMessage: boolean): boolean => kind === "serving" || cakeMessage;

export function getProductDetail(slug: string): ProductDetail | undefined {
  const base = getCatalogProductBySlug(slug);
  if (!base) return undefined;

  // a product added in the panel (D45) shows only what Merkez entered:
  // no generated ingredients, allergens or storage advice
  const added = publishedProduct(base.id);
  const meta: ProductDetailMeta = added
    ? { allergens: added.allergens ?? "", ingredients: "", storageInfo: "", maxCakeMessageLength: added.cakeMessage ? 40 : undefined }
    : productDetailMeta[base.id] ?? {};
  // ingredients and allergens Merkez entered (0018) come first; nothing is
  // generated: a product without them says so on its page
  const extra = storefrontExtras()[base.id];
  const content = extra?.content;
  const variants = productSizes(base);
  const kind = productVariantKind(base);
  const basePrice = base.priceValue;

  const all = allCatalogProducts();
  // Benzer Lezzetler: the same sub-category first, then the rest of its main category
  const mainId = subCategory(base.categorySlug)?.mainId;
  const relatedIds =
    meta.relatedProductIds ??
    [
      ...all.filter((p) => p.categorySlug === base.categorySlug && p.id !== base.id),
      ...all.filter((p) => p.categorySlug !== base.categorySlug && mainId !== undefined && subCategory(p.categorySlug)?.mainId === mainId),
    ]
      .slice(0, 4)
      .map((p) => p.id);

  const relatedProducts = relatedIds
    .map((id) => all.find((p) => p.id === id))
    .filter((p): p is CatalogProduct => Boolean(p))
    .slice(0, 4);

  // the panel's further photos: the product's own after the main one, an option's under that option
  const ownPhotos = (content?.gallery ?? []).filter((g) => !g.option);
  const optionPhotos: ProductDetail["optionPhotos"] = {};
  for (const g of content?.gallery ?? []) if (g.option) (optionPhotos[g.option] ??= []).push(g);

  return {
    ...base,
    variantKind: kind,
    basePrice,
    variants,
    longDescription: content?.longDescription ?? meta.longDescription ?? base.description,
    // no photo: no stand-in picture (the page shows the Funda logo placeholder); more photos of the panel after it
    images: [...(meta.images ?? (base.image ? [base.image] : [])), ...ownPhotos.map((g) => g.url)],
    imageLabels: ["Ön Görünüm", "Detay", "Kesit", "Servis"],
    imageAlts: [base.imageAlt ?? base.name, ...ownPhotos.map((g) => g.alt ?? base.name)],
    optionPhotos,
    maxCakeMessageLength: meta.maxCakeMessageLength ?? (base.customizable ? 40 : null),
    availableDeliveryTypes: content?.deliveryType ? [content.deliveryType] : (meta.availableDeliveryTypes ?? ["address", "pickup"]),
    // Pastalar (Yaş / Adet / Baton, 2026-12-20): "Mum Ekle" and "Kutlama Kartı" (with its message) only; the panel can add or take away each
    extraOptions: meta.extraOptions ?? extraOptionsOf({ cake: offersCakeExtras(kind, base.categorySlug), candle: content?.candle, card: content?.card }),
    cardMessage: cardMessageAllowed(base.categorySlug, content),
    noteField: content?.orderNote ?? offersNote(kind, Boolean(base.customizable)),
    unit: variants.length === 0 && content?.salesUnit ? unitText(content.salesUnit) : null,
    infoNote: content?.infoNote ?? "",
    seoTitle: content?.seoTitle ?? null,
    seoDescription: content?.seoDescription ?? null,
    allergens: meta.allergens ?? "",
    ingredients: extra?.ingredients ?? meta.ingredients ?? "",
    allergenInfo: extra ? extra.allergens : null,
    storageInfo: content?.storageInfo ?? meta.storageInfo ?? "Serin ve kuru bir yerde, doğrudan güneş ışığından uzakta saklayınız.",
    deliveryInfo: content?.deliveryNote ?? meta.deliveryInfo ?? DELIVERY_INFO[content?.deliveryType ?? "both"],
    quantityEnabled: meta.quantityEnabled ?? (kind === "weight" || kind === "pack"),
    relatedProducts,
  };
}

/** "₺1.450" -> 1450 */
const tlAmount = (label: string) => Number(label.replace(/[^\d,]/g, "").replace(",", "."));

/**
 * D18: a struck-through old price shows only where we set one — for a
 * product, or for one of its sizes (D21) — never generated by a price change,
 * and only while it is above the price shown next to it, so a raised price
 * never looks like a discount.
 */
export function oldPriceShown(oldPrice: string | null | undefined, price: number): boolean {
  return Boolean(oldPrice) && tlAmount(oldPrice ?? "") > price;
}

/** The card's old price (the product's, or its smallest size's) is shown. */
export function showsOldPrice(product: Pick<CatalogProduct, "oldPrice" | "cardPrice">): boolean {
  return oldPriceShown(product.oldPrice, product.cardPrice);
}

/**
 * Whether the product sells in sizes (serving / weight / pack) — its detail
 * page lists them, each with its own price (`SIZE_PRICES`, D20).
 */
export function productHasVariants(product: Pick<CatalogProduct, "id" | "categorySlug">): boolean {
  return productSizes(product).length > 0;
}

/**
 * Whether a product can be added to the cart straight from a product card,
 * without the customer making any pre-purchase choice.
 *
 * Returns `false` (→ "Seçenekleri Gör") whenever the product has ANY of:
 * size / serving selection, weight selection, pack/box selection, a
 * category that derives variants, mandatory personalisation, or no definite
 * price. Derived purely from the data model — never from the product name.
 */
export function canQuickAddToCart(product: CatalogProduct): boolean {
  if (!(product.priceValue > 0)) return false;
  if (product.customizable) return false;
  if (product.servingOptions && product.servingOptions.length > 0) return false;
  if (product.weightOptions && product.weightOptions.length > 0) return false;
  if (productVariantKind(product) !== "none") return false;
  return true;
}
