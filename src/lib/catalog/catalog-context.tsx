"use client";

import type { ReactNode } from "react";
import { setPublishedProducts, type PublishedProduct, type StorefrontExtras } from "../data";

/**
 * Hands the published products added in the panel (D45) to the browser's
 * catalog before anything below renders, so listings, search and product
 * pages see the same catalog the server used. Published products only — the
 * server never sends drafts. Registering the same list again is a no-op.
 * On the server nothing is registered here (the server's own read did it).
 */
export function CatalogProvider({
  products,
  hidden = [],
  extras = {},
  children,
}: {
  products: PublishedProduct[];
  /** code products off the site (D48) */
  hidden?: string[];
  /** labels, ingredients and allergens per product (0018) */
  extras?: StorefrontExtras;
  children: ReactNode;
}) {
  // deliberately during render: children read the catalog in their own render.
  // Browser only: on the server the catalog read (refreshCatalog) has already
  // registered the full list — a listing page's lean copy (getListingData)
  // must never replace what product pages, stock and order checks read there.
  if (typeof window !== "undefined") setPublishedProducts(products, hidden, extras);
  return <>{children}</>;
}
