/**
 * The products of the local preview (see `lib/local-preview-mode.ts`), as the
 * database rows the storefront and the panel read. Server-only; read-only.
 */

import { readFileSync, statSync } from "node:fs";
import { localPreviewProductsFile } from "../local-preview-mode";
import type { AdminRow, StorefrontRow } from "./store";

if (typeof window !== "undefined") {
  throw new Error("catalog/local-preview.ts must never be imported on the client");
}

/** One product of `.data/local-product-preview.json` (written by scripts/local-product-preview.ts). */
export type LocalPreviewProduct = {
  id: string;
  slug: string;
  name: string;
  categorySlug: string;
  /** label: a size name outside the category's list, as the Excel writes it */
  sizes: { key: string; price: number; label?: string }[];
  /** a file under /public, or null: no photo (the site shows the Funda logo) */
  image: string | null;
  /** where it came from ("Sıra 1 · Excel satırı 2, 3") */
  source: string;
  /** when this product was changed after the file was made (a picture added later); else `generatedAt` */
  updatedAt?: string;
  /** also in Hediyelikler (lib/catalog/product-registry.json `gift`) */
  isGift?: boolean;
};

type PreviewFile = { schema: 1; generatedAt: string; products: LocalPreviewProduct[] };

const shared = globalThis as unknown as { __fundaLocalPreview?: { mtimeMs: number; file: PreviewFile } };

/** The file, re-read when it changes. Missing -> an error that says how to make it. */
function readPreview(): PreviewFile {
  const p = localPreviewProductsFile();
  let mtimeMs: number;
  try {
    mtimeMs = statSync(/*turbopackIgnore: true*/ p).mtimeMs;
  } catch {
    throw new Error(`local product preview: ${p} not found — run: node_modules/.bin/jiti scripts/local-product-preview.ts <excel.xlsx>`);
  }
  const cached = shared.__fundaLocalPreview;
  if (cached && cached.mtimeMs === mtimeMs) return cached.file;
  const file = JSON.parse(readFileSync(/*turbopackIgnore: true*/ p, "utf8")) as PreviewFile;
  if (file?.schema !== 1 || !Array.isArray(file.products)) throw new Error(`local product preview: ${p} has an unknown format`);
  shared.__fundaLocalPreview = { mtimeMs, file };
  return file;
}

const ALL_BRANCHES = { gop: true, panora: true, incek: true };

/** an id for the photo, so the panel sees "has a photo" */
const imageIdOf = (p: LocalPreviewProduct) => (p.image ? `00000000-0000-4000-8000-${p.id.slice(1).padStart(12, "0")}` : null);

export function localPreviewStorefrontRows(): StorefrontRow[] {
  const { generatedAt, products } = readPreview();
  return products.map((p) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    category_slug: p.categorySlug,
    short_description: "",
    image_path: p.image,
    sizes: p.sizes,
    allergens: null,
    cake_message: false,
    is_new: false,
    is_best_seller: false,
    is_gift: p.isGift ?? false,
    branch_stock: ALL_BRANCHES,
    updated_at: p.updatedAt ?? generatedAt,
  }));
}

export function localPreviewAdminRows(id: string | null = null): AdminRow[] {
  const { generatedAt, products } = readPreview();
  return products
    .filter((p) => id === null || p.id === id)
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      status: "published" as const,
      name: p.name,
      category_slug: p.categorySlug,
      short_description: "",
      image_id: imageIdOf(p),
      image_path: p.image,
      sizes: p.sizes,
      branch_stock: ALL_BRANCHES,
      branch_status: ALL_BRANCHES,
      allergens: null,
      cake_message: false,
      is_new: false,
      is_best_seller: false,
      is_gift: p.isGift ?? false,
      version: 1,
      slug_locked: true,
      created_at: generatedAt,
      created_by: "Excel önizleme",
      updated_at: p.updatedAt ?? generatedAt,
      updated_by: "Excel önizleme",
      published_at: generatedAt,
      published_by: "Excel önizleme",
      unpublished_at: null,
      unpublished_by: null,
    }));
}
