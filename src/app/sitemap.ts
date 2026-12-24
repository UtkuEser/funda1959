import type { MetadataRoute } from "next";
import { WORLD_LISTING_SLUG, allCatalogProducts, catalogListingSlugs } from "@/lib/data";
import { catalogReadConfirmed } from "@/lib/catalog/server";
import { absoluteUrl } from "@/lib/seo/site";
import { isKnownEmpty, listingContentNow, readCatalogForSeo } from "@/lib/seo/catalog";

/**
 * sitemap.xml: only pages meant for the index, on the live address — the
 * pages, the categories that have products and every product on the shop.
 * Never a page that carries noindex or whose canonical is another address
 * (the Dünya Lezzetleri campaign page points at /dunya-lezzetleri).
 *
 * Read per request, so a category drops out as soon as it is known to be
 * empty and comes back when products arrive. A catalog that cannot be read
 * (database down, time-out, incomplete answer) changes nothing: every
 * category stays listed — a passing fault must not cost the index anything.
 *
 * No lastmod: there is no date that reliably says when a page's content
 * changed, and a wrong one is worse than none.
 */
export const dynamic = "force-dynamic";

const PAGES = [
  "/",
  "/lezzetlerimiz",
  "/hediyelikler",
  "/ozel-gun",
  "/dunya-lezzetleri",
  "/kampanyalar/4-al-3-ode",
  "/kampanyalar/funda-puan",
  "/hikayemiz",
  "/subeler",
  "/iletisim",
  "/islem-rehberi",
  "/hizli-siparis",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // one catalog read for every category: a slow or failing database costs one
  // time-out, not one per category
  await readCatalogForSeo();
  // the Dünya Lezzetleri page follows the same rule as a category: out only while it is known to be empty
  const pages = isKnownEmpty(listingContentNow(WORLD_LISTING_SLUG)) ? PAGES.filter((p) => p !== `/${WORLD_LISTING_SLUG}`) : PAGES;
  const categories = catalogListingSlugs
    // the category addresses of the 2026-12-18 category list; former ones redirect (next.config.ts) and are not listed
    .filter((slug) => slug !== "tumu")
    .filter((slug) => !isKnownEmpty(listingContentNow(slug)))
    .map((slug) => `/lezzetlerimiz/${slug}`);
  // the products the shop shows (a hidden or unpublished one answers 404 and is not listed); when the
  // catalog could not be read none is listed this time — the sitemap shrinks for a moment, no page is
  // taken out of the index by that
  const products = catalogReadConfirmed() ? allCatalogProducts().map((p) => `/urunler/${p.slug}`) : [];
  return [...pages, ...categories, ...products].map((path) => ({ url: absoluteUrl(path) }));
}
