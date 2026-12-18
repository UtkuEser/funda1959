/**
 * LOCAL_PRODUCT_PREVIEW=true — the product list of the Excel, shown on THIS
 * machine only, to look at before anything is written to a database.
 *
 * Only `next dev` (NODE_ENV "development") and never on Vercel: a build,
 * `next start` or any deployment ignores the variable. While it is on:
 *   - the storefront and the panel list ONLY the products in
 *     `.data/local-product-preview.json` (made from the Excel by
 *     `scripts/local-product-preview.ts`); the database's products are not read;
 *   - ingredients and allergens come from `.data/local-product-preview-extras.json`;
 *   - every save is refused (`assertPersistentWrite`): nothing is written to
 *     Supabase — no product, price, stock, order or any other change.
 * Off (unset): everything works exactly as without this file.
 */

import path from "node:path";

if (typeof window !== "undefined") {
  throw new Error("local-preview-mode.ts must never be imported on the client");
}

export function isLocalProductPreview(): boolean {
  return process.env.NODE_ENV === "development" && process.env.LOCAL_PRODUCT_PREVIEW === "true" && !process.env.VERCEL;
}

export const LOCAL_PREVIEW_MESSAGE = "Yerel ürün önizlemesi açık (LOCAL_PRODUCT_PREVIEW): değişiklikler kaydedilmez.";

// local-only files: never part of the build's file trace
export const localPreviewProductsFile = () => path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "local-product-preview.json");
export const localPreviewExtrasFile = () => path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "local-product-preview-extras.json");
