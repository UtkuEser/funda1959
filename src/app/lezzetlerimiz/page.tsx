import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/metadata";
import { CatalogView } from "@/components/catalog/CatalogView";
import { PricesProvider } from "@/lib/pricing/prices-context";
import { CatalogProvider } from "@/lib/catalog/catalog-context";
import { getListingData, visibleListings } from "@/lib/catalog/server";

export const metadata: Metadata = pageMetadata({
  title: "Lezzetlerimiz – Pasta, Tatlı ve Çikolata Siparişi",
  description:
    "Yaş pastalar, adet pastalar, tatlılar, börekler, kuru pastalar, el yapımı çikolatalar ve hediyelikler. Funda 1959'un tüm lezzetlerini keşfedin, filtreleyin ve sipariş verin.",
  keywords: [
    "Ankara yaş pasta",
    "Ankara pastane ürünleri",
    "Ankara el yapımı çikolata",
    "Ankara doğum günü pastası",
    "aynı gün pasta teslimat Ankara",
  ],
  path: "/lezzetlerimiz",
});

// current prices (SUPABASE_PLAN.md, D5): read per request, never from the build
export const dynamic = "force-dynamic";

export default async function LezzetlerimizPage() {
  // prices and the published panel products (D45), read together — the
  // listing's own fields only (no descriptions, allergens or branch stock)
  const { prices, products, hidden, extras } = await getListingData("tumu");
  const visible = visibleListings();
  return (
    <CatalogProvider products={products} hidden={hidden} extras={extras}>
      <PricesProvider prices={prices}>
        <CatalogView visible={visible} />
      </PricesProvider>
    </CatalogProvider>
  );
}
