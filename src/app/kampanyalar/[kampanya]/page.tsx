import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { campaignPage, type CampaignPage } from "@/lib/campaigns/pages";
import { allCatalogProducts, type CatalogProduct } from "@/lib/data";
import { getStorefrontData } from "@/lib/catalog/server";
import { WORLD_FLAVOUR_ORDER } from "@/lib/catalog/world-flavours";
import { pageMetadata } from "@/lib/seo/metadata";
import { generateBreadcrumbSchema } from "@/lib/schema";
import { JsonLd } from "@/components/seo/JsonLd";
import { CatalogProvider } from "@/lib/catalog/catalog-context";
import { PricesProvider } from "@/lib/pricing/prices-context";
import { CampaignDetail } from "@/components/campaigns/CampaignDetail";

type Props = { params: Promise<{ kampanya: string }> };

// current products and prices (SUPABASE_PLAN.md, D5): read per request
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kampanya } = await params;
  const page = campaignPage(kampanya);
  if (!page) return { title: "Kampanya Bulunamadı" };
  return pageMetadata({ title: page.seoTitle, description: page.seoDescription, path: page.canonicalPath ?? `/kampanyalar/${page.slug}` });
}

/** The page's products, from the same catalog the listings and product pages read. */
function productsFor(page: CampaignPage): CatalogProduct[] {
  const all = allCatalogProducts();
  switch (page.products.kind) {
    case "category": {
      const slug = page.products.categorySlug;
      return all.filter((p) => p.categorySlug === slug);
    }
    case "bestsellers": {
      // the "Çok Satanlar" label first; fewer than the limit (or none yet) -> filled in the listing's own order
      const best = all.filter((p) => p.isBestSeller);
      const rest = all.filter((p) => !p.isBestSeller);
      return [...best, ...rest].slice(0, page.products.limit);
    }
    case "world": {
      // the collection is the "Dünya Lezzetleri" label (the same as the cards' icon); the brief's order first
      const rank = (id: string) => {
        const i = WORLD_FLAVOUR_ORDER.indexOf(id);
        return i === -1 ? Number.MAX_SAFE_INTEGER : i;
      };
      return all.filter((p) => p.marks?.includes("world")).sort((a, b) => rank(a.id) - rank(b.id));
    }
  }
}

export default async function KampanyaPage({ params }: Props) {
  const { kampanya } = await params;
  const page = campaignPage(kampanya);
  if (!page) notFound();
  const { prices, products, hidden, extras } = await getStorefrontData();
  const list = productsFor(page);
  return (
    <>
      <JsonLd
        data={generateBreadcrumbSchema([
          { name: "Anasayfa", path: "/" },
          { name: "Fırsatlar", path: "/#kampanyalar" },
          { name: page.title, path: `/kampanyalar/${page.slug}` },
        ])}
      />
      <CatalogProvider products={products} hidden={hidden} extras={extras}>
        <PricesProvider prices={prices}>
          <CampaignDetail page={page} products={list} />
        </PricesProvider>
      </CatalogProvider>
    </>
  );
}
