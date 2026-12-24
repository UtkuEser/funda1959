import type { Metadata } from "next";
import { WORLD_LISTING_SLUG } from "@/lib/data";
import { CatalogView } from "@/components/catalog/CatalogView";
import { PricesProvider } from "@/lib/pricing/prices-context";
import { CatalogProvider } from "@/lib/catalog/catalog-context";
import { getListingData, visibleListings } from "@/lib/catalog/server";
import { pageMetadata } from "@/lib/seo/metadata";
import { isKnownEmpty, listingContent, worldSeo } from "@/lib/seo/catalog";
import { generateBreadcrumbSchema } from "@/lib/schema";
import { JsonLd } from "@/components/seo/JsonLd";

// current prices (SUPABASE_PLAN.md, D5): read per request, never from the build
export const dynamic = "force-dynamic";

// "8 Ülkeden 13 Lezzet": counted from the products that carry the badge now (the page's own read, shared)
export async function generateMetadata(): Promise<Metadata> {
  const content = await listingContent(WORLD_LISTING_SLUG);
  return pageMetadata({
    ...worldSeo(),
    path: "/dunya-lezzetleri",
    keywords: ["Dünya Lezzetleri", "Ankara pastane", "Sacher", "Alfajor", "Linzer"],
    noindex: isKnownEmpty(content),
  });
}

/**
 * Dünya Lezzetleri sales page (2026-12-22): the products with the "Dünya
 * Lezzetleri" badge, given in the panel, in the product listing (cards,
 * sorting, "Bugün Teslim", add to cart) — where the home page's "Bu Dönem
 * Funda'da" card leads. The collection's story page
 * (/kampanyalar/dunya-lezzetleri) stays as it is, for later use.
 */
export default async function DunyaLezzetleriPage() {
  const { prices, products, hidden, extras } = await getListingData(WORLD_LISTING_SLUG);
  const visible = visibleListings();
  return (
    <>
      <JsonLd
        data={generateBreadcrumbSchema([
          { name: "Anasayfa", path: "/" },
          { name: "Lezzetlerimiz", path: "/lezzetlerimiz" },
          { name: "Dünya Lezzetleri", path: "/dunya-lezzetleri" },
        ])}
      />
      <CatalogProvider products={products} hidden={hidden} extras={extras}>
        <PricesProvider prices={prices}>
          <CatalogView slug={WORLD_LISTING_SLUG} visible={visible} />
        </PricesProvider>
      </CatalogProvider>
    </>
  );
}
