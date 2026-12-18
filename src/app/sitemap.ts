import type { MetadataRoute } from "next";
import { catalogListingSlugs } from "@/lib/data";
import { absoluteUrl } from "@/lib/seo/site";
import { isKnownEmpty, listingContentNow, readCatalogForSeo } from "@/lib/seo/catalog";

/**
 * sitemap.xml (SEO Aşama 1.4): only pages meant for the index, on the live
 * address. Product pages are not listed yet (owner's decision pending), nor
 * any page that carries noindex.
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

const PAGES = ["/", "/lezzetlerimiz", "/hediyelikler", "/ozel-gun", "/hikayemiz", "/subeler", "/iletisim", "/hizli-siparis"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // one catalog read for every category: a slow or failing database costs one
  // time-out, not one per category
  await readCatalogForSeo();
  const categories = catalogListingSlugs
    // the category addresses of the 2026-12-18 category list; former ones redirect (next.config.ts) and are not listed
    .filter((slug) => slug !== "tumu")
    .filter((slug) => !isKnownEmpty(listingContentNow(slug)))
    .map((slug) => `/lezzetlerimiz/${slug}`);
  return [...PAGES, ...categories].map((path) => ({ url: absoluteUrl(path) }));
}
