import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { resolveCatalogListing } from "@/lib/data";
import { CatalogView } from "@/components/catalog/CatalogView";
import { PricesProvider } from "@/lib/pricing/prices-context";
import { CatalogProvider } from "@/lib/catalog/catalog-context";
import { getListingData, visibleListings } from "@/lib/catalog/server";
import { pageMetadata } from "@/lib/seo/metadata";
import { isKnownEmpty, listingContent, listingSeoTitle } from "@/lib/seo/catalog";
import { listingSeoCopy } from "@/lib/seo/listing-copy";
import { generateBreadcrumbSchema } from "@/lib/schema";
import { JsonLd } from "@/components/seo/JsonLd";

type Props = {
  params: Promise<{ kategori: string }>;
};

// current prices (SUPABASE_PLAN.md, D5): read per request, never from the build
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kategori } = await params;
  const listing = resolveCatalogListing(kategori);
  if (!listing || kategori === "tumu") return { title: "Kategori Bulunamadı" };

  // a category with no products is kept out of the index (links still followed) until
  // products arrive; a database fault never counts as empty (lib/seo/catalog.ts)
  const content = await listingContent(kategori);
  // the heading and subtitle the page shows are untouched; this is what search results show
  // (a listing named like a product ("Cheesecake") reads "Cheesecake Çeşitleri": the read above is shared)
  const copy = listingSeoCopy(kategori, listingSeoTitle(listing.title), listing.description);
  return pageMetadata({
    title: copy.title,
    description: copy.description,
    path: `/lezzetlerimiz/${kategori}`,
    keywords: [`Ankara ${listing.title}`, `Ankara pastane ${listing.title}`, `${listing.title} siparişi`],
    noindex: isKnownEmpty(content),
  });
}

export default async function KategoriPage({ params }: Props) {
  const { kategori } = await params;
  if (kategori === "tumu" || !resolveCatalogListing(kategori)) notFound();
  // only this listing's products, with the fields its cards read (getListingData)
  const { prices, products, hidden, extras } = await getListingData(kategori);
  const listing = resolveCatalogListing(kategori);
  // which categories have products: the side menu leaves out empty ones (null = not known: all shown)
  const visible = visibleListings();
  const parent = listing?.subSlug ? resolveCatalogListing(listing.mainSlug) : null;
  return (
    <>
      {/* the same steps as the breadcrumb CatalogView shows */}
      {listing && (
        <JsonLd
          data={generateBreadcrumbSchema([
            { name: "Anasayfa", path: "/" },
            { name: "Lezzetlerimiz", path: "/lezzetlerimiz" },
            ...(parent ? [{ name: parent.title, path: `/lezzetlerimiz/${parent.slug}` }] : []),
            { name: listing.title, path: `/lezzetlerimiz/${kategori}` },
          ])}
        />
      )}
      <CatalogProvider products={products} hidden={hidden} extras={extras}>
        <PricesProvider prices={prices}>
          <CatalogView slug={kategori} visible={visible} />
        </PricesProvider>
      </CatalogProvider>
    </>
  );
}
