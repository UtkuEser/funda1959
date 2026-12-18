/**
 * The product category structure — the ONE source for every place that
 * shows or uses categories: the header's Ürünler menu, the mobile menu, the
 * footer, the home page cards, the listing pages and their side menu, Hızlı
 * Sipariş, search, the product page (category, breadcrumb, Benzer Lezzetler),
 * the admin panel (category select, stock tabs) and the Excel import.
 *
 * Nine main categories, each with its sub-categories (32 in all), in display
 * order. A product belongs to exactly ONE sub-category: its `category_slug`
 * holds that sub-category's `id`. Hediyelikler is a COLLECTION: no product
 * belongs to it; a product marked "Hediyelik" (is_gift) is shown there as
 * well, in the collection sub-category of its own main category — the same
 * product (id, price, stock, address), never a copy.
 *
 * `id` is permanent: it is what products store, so it never changes — not
 * when a label is renamed, not when a URL changes. `slug` is the address
 * (/lezzetlerimiz/<slug>); `label` is the name customers see. Ids and slugs
 * are unique across main and sub-categories (one address space).
 *
 * Pure data and pure functions: safe to import from client components.
 */

/** How a sub-category's products choose a size: serving (kişilik), weight, pack — or one price ("none"). */
export type SizeKind = "serving" | "weight" | "pack" | "none";

/** Icons of the admin stock tabs (the storefront menus use none). */
export type CategoryIcon = "cake" | "chocolate" | "dessert" | "bread" | "gift";

export type MainCategory = {
  id: string;
  slug: string;
  label: string;
  description: string;
  icon: CategoryIcon;
  /** Hediyelikler: products are shown here through their "Hediyelik" mark, not their category */
  collection?: true;
};

export type SubCategory = {
  id: string;
  slug: string;
  label: string;
  mainId: string;
  /** the sizes a product of this sub-category is sold in (admin form, Excel template, size labels) */
  sizeKind: SizeKind;
  description: string;
  /** placeholder colours of a product card without a photo */
  gradient: string;
  /** a Hediyelikler sub-category: holds gift-marked products of other categories */
  collection?: true;
};

const G = {
  cake: "from-[#F0D5C5] to-[#E8B896]",
  slice: "from-[#E8D5C5] to-[#D4B896]",
  milk: "from-[#F5EFEA] to-[#ECDDD0]",
  mini: "from-[#F0E5D5] to-[#E8D0A8]",
  syrup: "from-[#F0E0D5] to-[#E0C8B8]",
  dry: "from-[#EAD8C0] to-[#D4C0A0]",
  dough: "from-[#EAD5C0] to-[#D8C0A0]",
  cakeLoaf: "from-[#F0D8D0] to-[#E8C0B0]",
  choc: "from-[#D8C0A8] to-[#C0A080]",
  gift: "from-[#F0E8D5] to-[#D4B896]",
};

export const MAIN_CATEGORIES: MainCategory[] = [
  { id: "pastalar", slug: "pastalar", label: "Pastalar", icon: "cake", description: "Yaş pastalar, adet pastalar ve baton pastalar; kutlamalardan gündelik keyiflere Funda'nın pastaları." },
  { id: "tatlilar", slug: "tatlilar", label: "Tatlılar", icon: "dessert", description: "Sütlü tatlılar, kase tatlıları, cheesecake, ekler ve petifürler." },
  { id: "baklava-ve-serbetli-tatlilar", slug: "baklava-ve-serbetli-tatlilar", label: "Baklava ve Şerbetli Tatlılar", icon: "dessert", description: "Baklavalar, kadayıflar ve şerbetli tatlılar." },
  { id: "kuru-pastalar", slug: "kuru-pastalar", label: "Kuru Pastalar", icon: "bread", description: "Tatlı ve tuzlu kuru pastalar, dünya mutfaklarından kurabiyeler." },
  { id: "borekler", slug: "borekler", label: "Börekler", icon: "bread", description: "Su börekleri ve ev börekleri." },
  { id: "mayalilar-ve-ekmekler", slug: "mayalilar-ve-ekmekler", label: "Mayalılar ve Ekmekler", icon: "bread", description: "Poğaçalar, açmalar, simitler, çörekler, mini pizzalar, kruvasanlar ve ekmekler." },
  { id: "kekler", slug: "kekler", label: "Kekler", icon: "cake", description: "Dilim kekler ve bütün kekler." },
  { id: "cikolatalar", slug: "cikolatalar", label: "Çikolata ve Şekerlemeler", icon: "chocolate", description: "Madlen, spesiyal çikolatalar, drajeler, lokum ve şekerlemeler." },
  { id: "hediyelikler", slug: "hediyelikler", label: "Hediyelikler", icon: "gift", collection: true, description: "Sevdiklerinize Funda'dan: çikolata kutuları, kurabiye kutuları ve hediye paketleri." },
];

const sub = (id: string, label: string, mainId: string, sizeKind: SizeKind, gradient: string, description: string, collection?: true): SubCategory => ({
  id,
  slug: id,
  label,
  mainId,
  sizeKind,
  gradient,
  description,
  ...(collection ? { collection } : {}),
});

/**
 * Size kinds keep every product's sizes exactly as before the restructuring
 * (2026-12-18): a sub-category takes the kind its products were sold in.
 */
export const SUB_CATEGORIES: SubCategory[] = [
  sub("yas-pastalar", "Yaş Pastalar", "pastalar", "serving", G.cake, "Doğum günlerinden özel kutlamalara, ustalarımızın taze malzemeyle hazırladığı yaş pastalar."),
  sub("adet-pastalar", "Adet Pastalar", "pastalar", "none", G.slice, "Dilediğiniz kadar alabileceğiniz, her gün taze hazırlanan adet pastalar."),
  sub("baton-pastalar", "Baton Pastalar", "pastalar", "serving", G.cake, "Küçük kutlamalar ve ikramlar için baton pastalar."),

  sub("sutlu-tatlilar", "Sütlü Tatlılar", "tatlilar", "none", G.milk, "Fırın sütlaçtan kazandibine geleneksel sütlü tatlılar."),
  sub("kase-tatlilari", "Kase Tatlıları", "tatlilar", "none", G.milk, "Profiterol, tiramisu ve kasede sunulan tatlılar."),
  sub("cheesecake", "Cheesecake", "tatlilar", "serving", G.slice, "Cheesecake ve San Sebastian; bütün ve dilim."),
  sub("ekler-ve-petifur", "Ekler ve Petifür", "tatlilar", "none", G.mini, "Bir lokmalık ekler, petifür ve mini lezzetler."),

  sub("baklavalar", "Baklavalar", "baklava-ve-serbetli-tatlilar", "weight", G.syrup, "Fıstıklı ve cevizli baklavalar, şöbiyet ve sarmalar."),
  sub("kadayiflar", "Kadayıflar", "baklava-ve-serbetli-tatlilar", "weight", G.syrup, "Burma kadayıf, kadayıf ve ekmek kadayıfı."),
  sub("diger-serbetli-tatlilar", "Diğer Şerbetli Tatlılar", "baklava-ve-serbetli-tatlilar", "weight", G.syrup, "Güllaç, tulumba, şekerpare ve diğer şerbetli tatlılar."),

  sub("tatli-kuru-pastalar", "Tatlı Kuru Pastalar", "kuru-pastalar", "weight", G.dry, "Çayın yanına kurabiyeler, kukiler ve tatlı kuru pastalar."),
  sub("tuzlu-kuru-pastalar", "Tuzlu Kuru Pastalar", "kuru-pastalar", "weight", G.dry, "Tuzlu kurabiyeler, galetaler, grissiniler ve tuzlu kuru pastalar."),

  sub("su-borekleri", "Su Börekleri", "borekler", "none", G.dough, "Kat kat açılan su börekleri."),
  sub("ev-borekleri", "Ev Börekleri", "borekler", "none", G.dough, "Ev usulü börekler."),
  sub("diger-borekler", "Diğer Börekler", "borekler", "none", G.dough, "Diğer börek çeşitleri."),

  sub("pogacalar", "Poğaçalar", "mayalilar-ve-ekmekler", "none", G.dough, "Her sabah taze poğaçalar."),
  sub("acmalar", "Açmalar", "mayalilar-ve-ekmekler", "none", G.dough, "Yumuşacık açmalar."),
  sub("simitler", "Simitler", "mayalilar-ve-ekmekler", "none", G.dough, "Susamlı simitler."),
  sub("corekler", "Çörekler", "mayalilar-ve-ekmekler", "none", G.dough, "Tahinli çörek, ay çöreği ve diğer çörekler."),
  sub("mini-pizzalar", "Mini Pizzalar", "mayalilar-ve-ekmekler", "weight", G.dough, "İkramlık mini pizzalar."),
  sub("kruvasanlar", "Kruvasanlar", "mayalilar-ve-ekmekler", "none", G.dough, "Tereyağlı kruvasanlar."),
  sub("ekmekler", "Ekmekler", "mayalilar-ve-ekmekler", "none", G.dough, "Ekşi mayalı ekmeklerden pidelere, günlük ekmekler."),

  sub("dilim-kekler", "Dilim Kekler", "kekler", "none", G.cakeLoaf, "Dilim ve porsiyon kekler."),
  sub("butun-kekler", "Bütün Kekler", "kekler", "none", G.cakeLoaf, "Paylaşmak için bütün kekler."),

  sub("madlen", "Madlen", "cikolatalar", "pack", G.choc, "Madlen çikolata kutuları."),
  sub("spesiyal-cikolatalar", "Spesiyal Çikolatalar", "cikolatalar", "pack", G.choc, "El yapımı ve spesiyal çikolatalar."),
  sub("draje", "Draje", "cikolatalar", "pack", G.choc, "Bademli ve fıstıklı drajeler."),
  sub("lokum-ve-sekerlemeler", "Lokum ve Şekerlemeler", "cikolatalar", "pack", G.choc, "Lokumlar ve kestane şekeri."),

  sub("cikolata-kutulari", "Çikolata Kutuları", "hediyelikler", "none", G.gift, "Hediyelik çikolata kutuları.", true),
  sub("kurabiye-kutulari", "Kurabiye Kutuları", "hediyelikler", "none", G.gift, "Hediyelik kurabiye kutuları.", true),
  sub("hediye-paketleri", "Hediye Paketleri", "hediyelikler", "none", G.gift, "Hediye paketleri.", true),
];

/** sub-categories a product can belong to (Hediyelikler's are collections) */
export const PRODUCT_SUB_CATEGORIES: SubCategory[] = SUB_CATEGORIES.filter((s) => !s.collection);

const mainById = new Map(MAIN_CATEGORIES.map((m) => [m.id, m]));
const subById = new Map(SUB_CATEGORIES.map((s) => [s.id, s]));
const mainBySlug = new Map(MAIN_CATEGORIES.map((m) => [m.slug, m]));
const subBySlug = new Map(SUB_CATEGORIES.map((s) => [s.slug, s]));

export const mainCategory = (id: string): MainCategory | undefined => mainById.get(id);
export const subCategory = (id: string): SubCategory | undefined => subById.get(id);
export const subCategoriesOf = (mainId: string): SubCategory[] => SUB_CATEGORIES.filter((s) => s.mainId === mainId);

/**
 * Category values products carried before 2026-12-18 (database rows, older
 * Excel files): each reads as the sub-category most of its products went to,
 * so an older product keeps showing — and keeps its size kind — until it is
 * saved with its new category.
 */
export const LEGACY_PRODUCT_CATEGORY: Record<string, string> = {
  "mini-lezzetler": "ekler-ve-petifur",
  "serbetli-tatlilar": "baklavalar",
  atistirmaliklar: "tatli-kuru-pastalar",
  "borekler-ve-mayalilar": "pogacalar",
  "ozel-gun": "yas-pastalar",
  "kuru-pastalar": "tatli-kuru-pastalar",
  cikolatalar: "spesiyal-cikolatalar",
  kekler: "dilim-kekler",
  // removed 2026-12: Dünya Lezzetleri is a label (an icon on the photo), its products are Tatlı Kuru Pastalar
  "dunya-lezzetleri": "tatli-kuru-pastalar",
};

/** A product's category value -> its sub-category id (an old value through LEGACY_PRODUCT_CATEGORY), or null. */
export function productCategoryId(value: string | null | undefined): string | null {
  if (!value) return null;
  const own = subById.get(value);
  if (own && !own.collection) return own.id;
  return LEGACY_PRODUCT_CATEGORY[value] ?? null;
}

/**
 * Listing addresses that no longer exist -> where they now lead (permanent
 * redirects in next.config.ts). Product addresses never change.
 */
export const LEGACY_LISTING_REDIRECTS: Record<string, string> = {
  "mini-lezzetler": "ekler-ve-petifur",
  "serbetli-tatlilar": "baklava-ve-serbetli-tatlilar",
  atistirmaliklar: "kuru-pastalar",
  "borekler-ve-mayalilar": "mayalilar-ve-ekmekler",
  "ozel-gun": "yas-pastalar",
  "dunya-lezzetleri": "kuru-pastalar",
};

/** The Hediyelikler sub-category a gift-marked product shows in: by its own main category. */
export function giftCollectionFor(categoryId: string): string {
  const mainId = subById.get(categoryId)?.mainId;
  if (mainId === "cikolatalar") return "cikolata-kutulari";
  if (mainId === "kuru-pastalar") return "kurabiye-kutulari";
  return "hediye-paketleri";
}

/** What a listing address means: a main category, a sub-category, or nothing. */
export type ListingRef =
  | { level: "main"; main: MainCategory; sub: null }
  | { level: "sub"; main: MainCategory; sub: SubCategory };

export function listingRef(slug: string): ListingRef | null {
  const m = mainBySlug.get(slug);
  if (m) return { level: "main", main: m, sub: null };
  const s = subBySlug.get(slug);
  if (s) return { level: "sub", main: mainById.get(s.mainId)!, sub: s };
  return null;
}

/** Does a product (its sub-category id + gift mark) belong to a listing? */
export function inListing(ref: ListingRef, categoryId: string, isGift: boolean): boolean {
  if (ref.main.collection) return isGift && (ref.level === "main" || giftCollectionFor(categoryId) === ref.sub.id);
  if (ref.level === "sub") return categoryId === ref.sub.id;
  return subById.get(categoryId)?.mainId === ref.main.id;
}

/** Every listing address, mains then subs. */
export const ALL_LISTING_SLUGS: string[] = [...MAIN_CATEGORIES.map((m) => m.slug), ...SUB_CATEGORIES.map((s) => s.slug)];

export const listingHref = (slug: string) => `/lezzetlerimiz/${slug}`;

/**
 * Which listings have products: a sub-category with at least one, a main
 * category with any sub that has one. Built from (categoryId, isGift) pairs.
 */
export function listingsWithProducts(products: { categorySlug: string; isGift?: boolean }[]): Set<string> {
  const seen = new Set<string>();
  for (const p of products) {
    const s = subById.get(p.categorySlug);
    if (!s) continue;
    seen.add(s.slug);
    seen.add(mainById.get(s.mainId)!.slug);
    if (p.isGift) {
      seen.add("hediyelikler");
      seen.add(giftCollectionFor(s.id));
    }
  }
  return seen;
}

/**
 * The navigation tree customers see: main categories in order, each with its
 * sub-categories; with `visible` (listing slugs that have products) the empty
 * ones are left out. `visible` null = not known (a read failed, or not loaded
 * yet): everything is shown — a passing fault never hides a category.
 */
export type NavMain = MainCategory & { href: string; subs: (SubCategory & { href: string })[] };

export function categoryTree(visible: ReadonlySet<string> | null): NavMain[] {
  return MAIN_CATEGORIES.filter((m) => !visible || visible.has(m.slug)).map((m) => ({
    ...m,
    href: listingHref(m.slug),
    subs: subCategoriesOf(m.id)
      .filter((s) => !visible || visible.has(s.slug))
      .map((s) => ({ ...s, href: listingHref(s.slug) })),
  }));
}
