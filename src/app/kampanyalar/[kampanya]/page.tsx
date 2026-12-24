import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { campaignPage, fourForThreePage, worldPage, type CampaignPage } from "@/lib/campaigns/pages";
import { campaignIsRunning, readCampaignForPage, type CampaignRead } from "@/lib/campaigns/products-server";
import { allCatalogProducts, type CatalogProduct } from "@/lib/data";
import { getStorefrontData } from "@/lib/catalog/server";
import { inWorldOrder, worldProducts } from "@/lib/catalog/world-flavours";
import { readCatalogForSeo, worldSeo } from "@/lib/seo/catalog";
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
  const path = page.canonicalPath ?? `/kampanyalar/${page.slug}`;
  if (page.products.kind === "world") {
    // the collection's own title, the same as its sales page's
    await readCatalogForSeo();
    return pageMetadata({ ...worldSeo(), path });
  }
  return pageMetadata({ title: page.seoTitle, description: page.seoDescription, path });
}

/**
 * The page's products, from the same catalog the listings and product pages
 * read: the ones chosen for the campaign in the panel. Nothing chosen: 4 Al 3
 * Öde covers nothing; the other campaigns keep their automatic list.
 */
function productsFor(page: CampaignPage, read: CampaignRead): CatalogProduct[] {
  const all = allCatalogProducts();
  const chosen = read.ready ? new Set(read.record?.productIds ?? []) : null;
  if (chosen && (chosen.size > 0 || page.products.kind === "category")) {
    const list = all.filter((p) => chosen.has(p.id));
    return page.products.kind === "world" ? inWorldOrder(list) : list;
  }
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
    case "world":
      // the collection is the "Dünya Lezzetleri" badge (the same as the cards' ribbon)
      return worldProducts(all);
  }
}

/** The page's words and state for the products it covers now (only 4 Al 3 Öde is a rule the cart applies). */
function forSelection(page: CampaignPage, read: CampaignRead, list: CatalogProduct[]): { page: CampaignPage; running: boolean } {
  if (page.products.kind === "world") return { page: worldPage(page, list), running: true };
  if (page.products.kind !== "category" || !read.ready) return { page, running: true };
  const slug = page.products.categorySlug;
  const kaseOnly = list.every((p) => p.categorySlug === slug);
  const wholeCategory = kaseOnly && list.length === allCatalogProducts().filter((p) => p.categorySlug === slug).length;
  const running = read.record !== null && campaignIsRunning(read.record) && list.length > 0;
  return { page: fourForThreePage(page, { wholeCategory, kaseOnly }), running };
}

export default async function KampanyaPage({ params }: Props) {
  const { kampanya } = await params;
  const base = campaignPage(kampanya);
  if (!base) notFound();
  const [{ prices, products, hidden, extras }, read] = await Promise.all([getStorefrontData(), readCampaignForPage(base.campaignKey)]);
  const list = productsFor(base, read);
  const { page, running } = forSelection(base, read, list);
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
          <CampaignDetail page={page} products={list} running={running} />
        </PricesProvider>
      </CatalogProvider>
    </>
  );
}
