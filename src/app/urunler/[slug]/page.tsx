import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { getProductDetail, productMainCategory } from "@/lib/data";
import { productMetaDescription, productPhotos, productSeoPageTitle, productShareImage } from "@/lib/seo/catalog";
import { productPageMetadata } from "@/lib/seo/metadata";
import { ProductDetail } from "@/components/product/ProductDetail";
import { applyPriceToDetail } from "@/lib/pricing/prices";
import { PricesProvider } from "@/lib/pricing/prices-context";
import { JsonLd } from "@/components/seo/JsonLd";
import { generateBreadcrumbSchema, productSchema } from "@/lib/schema";
import { CatalogProvider } from "@/lib/catalog/catalog-context";
import { CATALOG_DISPLAY_MAX_AGE_MS, getStorefrontData, refreshCatalog } from "@/lib/catalog/server";

type Props = { params: Promise<{ slug: string }> };

// current prices (SUPABASE_PLAN.md, D5): read per request, never from the build
export const dynamic = "force-dynamic";

// iPhone: the page reaches the screen's bottom edge, so the purchase row's own padding
// (env(safe-area-inset-bottom)) keeps "Sepete Ekle" clear of the home indicator
export const viewport: Viewport = { viewportFit: "cover" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  await refreshCatalog({ maxAgeMs: CATALOG_DISPLAY_MAX_AGE_MS });
  const product = getProductDetail(slug);
  if (!product) return { title: "Ürün Bulunamadı" };
  // the panel's own texts first (0029); else same-named products (Yaş / Adet Pastalar) get their category in the title, the others the order intent
  return productPageMetadata({
    title: productSeoPageTitle(product),
    description: productMetaDescription(product),
    path: `/urunler/${product.slug}`,
    image: productShareImage(product),
    imageAlt: product.imageAlt ?? product.name,
  });
}

export default async function ProductDetailPage({ params }: Props) {
  const { slug } = await params;
  // prices and the published panel products (D45) first: a draft or unpublished product is not found
  const { prices, products, hidden, extras } = await getStorefrontData();
  const base = getProductDetail(slug);
  if (!base) notFound();
  const product = applyPriceToDetail(base, prices);

  // structured data = what the page shows: its breadcrumb steps (ProductDetail), its description and its prices
  const mainCategory = productMainCategory(product.categorySlug);
  const path = `/urunler/${product.slug}`;
  const schema = productSchema({
    name: product.name,
    description: product.longDescription.trim() || product.shortDescription.trim(),
    path,
    images: productPhotos(product),
    category: product.categoryName || undefined,
    prices: product.variants.length > 0 ? product.variants.map((v) => v.price) : [product.cardPrice],
  });

  return (
    <>
      <JsonLd
        data={generateBreadcrumbSchema([
          { name: "Lezzetlerimiz", path: "/lezzetlerimiz" },
          ...(mainCategory ? [{ name: mainCategory.label, path: `/lezzetlerimiz/${mainCategory.slug}` }] : []),
          { name: product.categoryName, path: `/lezzetlerimiz/${product.categorySlug}` },
          { name: product.name, path },
        ])}
      />
      {schema && <JsonLd data={schema} />}
      <CatalogProvider products={products} hidden={hidden} extras={extras}>
        <PricesProvider prices={prices}>
          <ProductDetail product={product} />
        </PricesProvider>
      </CatalogProvider>
    </>
  );
}
