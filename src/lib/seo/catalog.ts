// server only: catalog/server.ts throws if it is ever loaded in the browser
import { allCatalogProducts, hiddenProductIds, resolveCatalogListing, type ProductDetail } from "@/lib/data";
import { PRODUCT_PLACEHOLDER_IMAGE, isPhotoSrc } from "@/lib/product-images";
import { CATALOG_DISPLAY_MAX_AGE_MS, catalogReadConfirmed, refreshCatalog } from "@/lib/catalog/server";
import { worldProducts } from "@/lib/catalog/world-flavours";
import { APPROVED_WORLD_COUNTS, worldCounts, worldTexts } from "@/lib/catalog/world-words";

/**
 * Whether a product listing has products on the shop (SEO Aşama 1.11).
 *   "has-products" — at least one product shows on the page
 *   "empty"        — the catalog was read successfully and none shows
 *   "unknown"      — the catalog could not be confirmed (database error,
 *                    time-out, incomplete read): treated like "has-products",
 *                    so a passing fault never takes a page out of the index
 * Uses the same few-seconds-old display read as the page itself (one request).
 */
export type ListingContent = "has-products" | "empty" | "unknown";

/** One display read of the catalog (shared with the page's own read when it is a few seconds old). */
export async function readCatalogForSeo(): Promise<void> {
  await refreshCatalog({ maxAgeMs: CATALOG_DISPLAY_MAX_AGE_MS });
}

/** The answer from what was last read — call `readCatalogForSeo` first. No database request. */
export function listingContentNow(slug: string): ListingContent {
  if (!catalogReadConfirmed()) return "unknown";
  const listing = resolveCatalogListing(slug);
  if (!listing) return "unknown";
  const hidden = new Set(hiddenProductIds());
  return listing.products.some((p) => !hidden.has(p.id)) ? "has-products" : "empty";
}

export async function listingContent(slug: string): Promise<ListingContent> {
  await readCatalogForSeo();
  return listingContentNow(slug);
}

/** Only a listing known to be empty is kept out of the index and the sitemap. */
export const isKnownEmpty = (content: ListingContent) => content === "empty";

const nameKey = (s: string) => s.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();

/**
 * Page titles that tell same-named pages apart (2026-12-20): a product that
 * shares its name with another shop product (Yaş / Adet / Baton Pastalar
 * "Budapeşte") carries its category ("Budapeşte – Adet Pastalar"); a
 * listing named like a product ("Cheesecake") reads "Cheesecake Çeşitleri".
 * Every other title stays as it was. Call after a catalog read.
 */
export function productSeoTitle(product: { id: string; name: string; categoryName: string }): string {
  const key = nameKey(product.name);
  const hidden = new Set(hiddenProductIds());
  const twin = allCatalogProducts().some((p) => p.id !== product.id && !hidden.has(p.id) && nameKey(p.name) === key);
  return twin && product.categoryName ? `${product.name} – ${product.categoryName}` : product.name;
}

export function listingSeoTitle(title: string): string {
  const key = nameKey(title);
  const hidden = new Set(hiddenProductIds());
  return allCatalogProducts().some((p) => !hidden.has(p.id) && nameKey(p.name) === key) ? `${title} Çeşitleri` : title;
}

/**
 * Title and description of the Dünya Lezzetleri collection, with the numbers
 * of the products that carry the badge now (the approved ones while the
 * catalog can't be read). Call after a catalog read.
 */
export function worldSeo(): { title: string; description: string } {
  const list = worldProducts(allCatalogProducts());
  const { seoTitle, seoDescription } = worldTexts(list.length > 0 || catalogReadConfirmed() ? worldCounts(list) : APPROVED_WORLD_COUNTS);
  return { title: seoTitle, description: seoDescription };
}

/** "500 g, 750 g ve 1 kg" */
function joinTr(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ve ${items[items.length - 1]}`;
}

/** the page title with the order intent, unless that would make it too long to show whole */
export function productSeoPageTitle(product: { id: string; name: string; categoryName: string }): string {
  const title = productSeoTitle(product);
  // a title that already carries its category ("Budapeşte – Adet Pastalar") is left as it is
  if (title !== product.name) return title;
  const withIntent = `${title} – Ankara Online Sipariş`;
  return `${withIntent} | Funda 1959`.length <= 70 ? withIntent : title;
}

/**
 * The product's meta description, from what the page itself shows: its name,
 * its category, the sizes it is sold in and the two ways to receive it. No
 * price (it changes and the structured data carries it), no ingredient, no
 * lead time and no claim the product does not make.
 */
export function productSeoDescription(product: Pick<ProductDetail, "name" | "categoryName" | "variants" | "availableDeliveryTypes">): string {
  const labels = product.variants.map((v) => v.label).filter(Boolean).slice(0, 4);
  const sizes = labels.length > 1 ? `${joinTr(labels)} seçenekleriyle ` : "";
  const types = product.availableDeliveryTypes;
  const delivery =
    types.includes("address") && types.includes("pickup")
      ? "; adrese teslim veya mağazadan teslim"
      : types.includes("pickup")
        ? "; mağazadan teslim"
        : types.includes("address")
          ? "; adrese teslim"
          : "";
  const lead = product.categoryName ? `${product.name}, Funda 1959'un ${product.categoryName} kategorisinde.` : `${product.name}, Funda 1959'dan.`;
  const build = (withSizes: boolean) => `${lead} ${withSizes ? sizes : ""}Ankara'da online sipariş verin${delivery}.`.replace(/\s+/g, " ");
  // the sizes go first to make room: a search result cuts a description at about 160 characters
  const full = build(true);
  return full.length <= 160 || !sizes ? full : build(false);
}

/**
 * The product's own photos for share cards and structured data. Neither a
 * gradient stand-in nor the "no photo yet" logo card is a photo of the
 * product: those are left out, and a page without a photo publishes no image.
 */
export function productPhotos(product: Pick<ProductDetail, "images">): string[] {
  return product.images.filter((src) => isPhotoSrc(src) && src !== PRODUCT_PLACEHOLDER_IMAGE);
}

export function productShareImage(product: Pick<ProductDetail, "images">): string | null {
  return productPhotos(product)[0] ?? null;
}
