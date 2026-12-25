import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductPreview } from "@/components/admin/product-editor/ProductPreview";
import { requireAdminScope } from "@/lib/admin/access";
import { isSectionAllowed } from "@/lib/admin/section-access";
import { isProductManagementOpen } from "@/lib/catalog/config";

export const metadata: Metadata = { title: "Ürün Önizleme", robots: { index: false, follow: false } };

export const dynamic = "force-dynamic";

/**
 * The page inside "Müşteri Görünümünü Önizle" (Merkez only). Outside /admin so
 * it comes without the panel's own frame. It holds no product: the editor hands
 * it over in the browser.
 */
export default async function ProductPreviewPage() {
  const scope = await requireAdminScope();
  if (!isSectionAllowed(scope.user.role, "product-edit") || !isProductManagementOpen()) notFound();
  return <ProductPreview />;
}
