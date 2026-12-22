/**
 * Size-specific photos — a product whose look depends on the chosen size
 * (2026-12-21 Teneke Kutu Çikolata; 2026-12-22 Deri Kutu, Madlen and the
 * Teneke Kutu's open-box photos). Client-safe.
 *
 * Keyed by product slug, then size id (`catalog_products.sizes[].key`, the
 * variant id on the page). Each size lists its photos in gallery order: the
 * first is the main photo — shown once that size is chosen and put on its
 * cart line — the others (e.g. the open box) follow as thumbnails. Before a
 * size is chosen, and for a size not listed here (Madlen Mini), the
 * product's own photo is shown — the one listings use.
 */
const SIZE_IMAGES: Record<string, Record<string, string[]>> = {
  "teneke-kutu-cikolata": {
    "mini-boy": ["/products/boy/teneke-kutu-cikolata-mini.webp", "/products/boy/teneke-kutu-cikolata-mini-acik.webp"],
    "orta-boy": ["/products/boy/teneke-kutu-cikolata-orta-buyuk.webp", "/products/boy/teneke-kutu-cikolata-orta-buyuk-acik.webp"],
    "buyuk-boy": ["/products/boy/teneke-kutu-cikolata-orta-buyuk.webp", "/products/boy/teneke-kutu-cikolata-orta-buyuk-acik.webp"],
  },
  "deri-kutu-cikolata": {
    "kucuk-boy": ["/products/boy/deri-kutu-cikolata-kucuk.webp"],
    "orta-boy": ["/products/boy/deri-kutu-cikolata-orta.webp", "/products/boy/deri-kutu-cikolata-acik.webp"],
    "buyuk-boy": ["/products/boy/deri-kutu-cikolata-buyuk.webp", "/products/boy/deri-kutu-cikolata-acik.webp"],
  },
  "madlen-cikolata": {
    "kucuk-boy-kutu-64-adet": ["/products/boy/madlen-cikolata-kucuk.webp", "/products/boy/madlen-cikolata-acik.webp"],
    "orta-boy-kutu-96-adet": ["/products/boy/madlen-cikolata-orta.webp", "/products/boy/madlen-cikolata-acik.webp"],
    "buyuk-boy-kutu-112-adet": ["/products/boy/madlen-cikolata-buyuk.webp", "/products/boy/madlen-cikolata-acik.webp"],
  },
};

/** The chosen size's photos in gallery order, or null (no size chosen / none of its own). */
export function sizeGallery(slug: string, sizeId: string | null | undefined): string[] | null {
  if (!sizeId) return null;
  const list = SIZE_IMAGES[slug]?.[sizeId];
  return list && list.length > 0 ? list : null;
}

/** The chosen size's main photo (its cart line's image), or null. */
export function sizeImage(slug: string, sizeId: string | null | undefined): string | null {
  return sizeGallery(slug, sizeId)?.[0] ?? null;
}
