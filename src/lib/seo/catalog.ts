// server only: catalog/server.ts throws if it is ever loaded in the browser
import { hiddenProductIds, resolveCatalogListing } from "@/lib/data";
import { CATALOG_DISPLAY_MAX_AGE_MS, catalogReadConfirmed, refreshCatalog } from "@/lib/catalog/server";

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
