/**
 * Photos that follow the chosen size (2026-12-21) — a product whose sizes
 * look different (Teneke Kutu Çikolata: a blue tin for Mini, a burgundy one
 * for Orta / Büyük). Keyed by the product's slug and the size's id; a size
 * not listed, or no size chosen yet, shows the product's own photo.
 *
 * The files live in /public/products/boy (outside the Storage photo cleanup).
 * Pure data — safe to import from client components.
 */
const SIZE_IMAGES: Record<string, Record<string, string>> = {
  "teneke-kutu-cikolata": {
    "mini-boy": "/products/boy/teneke-kutu-cikolata-mini.webp",
    "orta-boy": "/products/boy/teneke-kutu-cikolata-orta-buyuk.webp",
    "buyuk-boy": "/products/boy/teneke-kutu-cikolata-orta-buyuk.webp",
  },
};

/** The photo of this size of the product, or null (then the product's own photo). */
export function sizeImage(slug: string, sizeId: string | null | undefined): string | null {
  if (!sizeId) return null;
  return SIZE_IMAGES[slug]?.[sizeId] ?? null;
}
