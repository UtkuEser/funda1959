"use client";

import type { ProductBadges } from "@/lib/catalog/badges";
import { ProductBadgesPanel, useProductBadges } from "./ProductBadges";
import { ProductExtrasEditor } from "./ProductExtrasEditor";

/**
 * "Ürün Rozetleri", then ingredients, allergens and the other labels — each
 * with its own save. The details' preview shows the badges chosen above it.
 */
export function ProductLabels({
  productId,
  productName,
  description,
  imageUrl,
  canSave,
  onBadgesSaved,
}: {
  /** null: the product isn't saved yet */
  productId: string | null;
  productName: string;
  description: string;
  imageUrl: string | null;
  canSave: boolean;
  onBadgesSaved?: (after: ProductBadges, before: ProductBadges) => void;
}) {
  const badges = useProductBadges(productId, onBadgesSaved);
  return (
    <>
      <ProductBadgesPanel badges={badges} canSave={canSave} imageUrl={imageUrl} />
      <ProductExtrasEditor
        productId={productId}
        productName={productName}
        description={description}
        imageUrl={imageUrl}
        marks={badges.marks}
        country={badges.country}
        canSave={canSave}
      />
    </>
  );
}
