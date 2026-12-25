// server only: catalog/server.ts throws if it is ever loaded in the browser
import { allCatalogProducts, hiddenProductIds, resolveCatalogListing, type ProductDetail } from "@/lib/data";
import { PRODUCT_PLACEHOLDER_IMAGE, isPhotoSrc } from "@/lib/product-images";
import { CATALOG_DISPLAY_MAX_AGE_MS, catalogReadConfirmed, refreshCatalog } from "@/lib/catalog/server";
import { worldProducts } from "@/lib/catalog/world-flavours";
import { APPROVED_WORLD_COUNTS, worldCounts, worldTexts } from "@/lib/catalog/world-words";
import { productPageTitleText, productSeoDescription, productTitleText, sameSeoName } from "./product-texts";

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

/**
 * Page titles that tell same-named pages apart (2026-12-20): a product that
 * shares its name with another shop product (Yaş / Adet / Baton Pastalar
 * "Budapeşte") carries its category ("Budapeşte – Adet Pastalar"); a
 * listing named like a product ("Cheesecake") reads "Cheesecake Çeşitleri".
 * Every other title stays as it was. Call after a catalog read.
 */
export function productSeoTitle(product: { id: string; name: string; categoryName: string }): string {
  return productTitleText(product, hasTwin(product));
}

function hasTwin(product: { id: string; name: string }): boolean {
  const hidden = new Set(hiddenProductIds());
  return allCatalogProducts().some((p) => p.id !== product.id && !hidden.has(p.id) && sameSeoName(p.name, product.name));
}

export function listingSeoTitle(title: string): string {
  const hidden = new Set(hiddenProductIds());
  return allCatalogProducts().some((p) => !hidden.has(p.id) && sameSeoName(p.name, title)) ? `${title} Çeşitleri` : title;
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

/** The product page's title: the panel's own (0029) when it has one, else the automatic one. */
export function productSeoPageTitle(product: Pick<ProductDetail, "id" | "name" | "categoryName" | "seoTitle">): string {
  return product.seoTitle ?? productPageTitleText(product, hasTwin(product));
}

/** Its meta description: the panel's own (0029) when it has one, else the automatic one. */
export function productMetaDescription(product: Pick<ProductDetail, "name" | "categoryName" | "variants" | "availableDeliveryTypes" | "seoDescription">): string {
  return product.seoDescription ?? productSeoDescription(product);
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
