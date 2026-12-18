/**
 * Demo product photography map.
 *
 * No per-product folders yet — each category folder under /public/products
 * holds a few real photos directly. Products are matched to photos by
 * CATEGORY only (a "Yaş Pastalar" product gets any yaş-pasta photo), and the
 * photos cycle when a category has fewer images than products.
 *
 * The filename lists below mirror the actual files on disk (verified, not
 * guessed). Pure data — safe to import from client components.
 */

/** folder under /public/products  ->  real filenames present there */
const FOLDER_IMAGES: Record<string, string[]> = {
  // order matters: the nth product of a category gets the nth photo
  "yas-pastalar": [
    "cilekli-cikolatali-pasta.jpg",
    "cilekli-beyaz-cikolatali-pasta.jpg",
    "meyveli-katli-pasta.jpg",
    "kestaneli-pasta.jpg",
    "sacher-pasta.jpg",
    "limonlu-pasta.jpg",
    "fistikli-cikolatali-pasta.jpg",
    "fistikli-cilekli-pasta.jpg",
    "orman-meyveli-cikolatali-pasta.jpg",
    "visneli-cikolatali-pasta.jpg",
    "meyveli-bademli-pasta.jpg",
    "kakaolu-cikolatali-pasta.jpg",
    "meyveli-sarlot-pasta.jpg",
    "cikolatali-pasta.jpg",
  ],
  "adet-pastalar": [
    "cilekli-adet-pasta.jpg",
    "meyveli-adet-pasta.jpg",
    "limonlu-frambuazli-adet-pasta.jpg",
    "cikolatali-dilim-pasta.jpg",
    "muzlu-rulo-adet-pasta.jpg",
    "sacher-adet-pasta.jpg",
    "kestaneli-fistikli-adet-pasta.jpg",
    "fistikli-cilekli-adet-pasta.jpg",
    "kivili-cilekli-adet-pasta.jpg",
    "yer-fistikli-cikolatali-adet-pasta.jpg",
  ],
  // no shop category of their own yet
  "baton-pastalar": ["muzlu-beyaz-cikolatali-baton.jpg", "cikolatali-cilekli-baton.jpg", "frambuazli-baton.jpg"],
  "mini-lezzetler": ["minilezzet1.jpg", "lotus-puf.jpg"],
  "kuru-pastalar": [
    "sade-kurabiye.jpg",
    "sirli-kurabiye.jpg",
    "pudrali-ay-kurabiye.jpg",
    "lotuslu-kurabiye.jpg",
    "cikolata-soslu-kurabiye.jpg",
    "cikolata-dolgulu-kurabiye.jpg",
    "kakaolu-cicek-kurabiye.jpg",
    "cikolata-kapli-kurabiye.jpg",
    "cikolatali-burgu-kurabiye.jpg",
  ],
  "borekler-ve-mayalilar": ["borek2.jpg"],
  kekler: ["kekler3.jpg"],
  "sutlu-tatlilar": ["sutlu3.jpg"],
  "serbetli-tatlilar": ["serbetli4.jpg"],
  cikolatalar: ["cikolatalar1-detay.jpg"],
  atistirmaliklar: [], // no photo now: products keep the gradient placeholder
  "ozel-gun-pastalari": ["yilbasi-pastasi-4-6-kisilik.jpg", "yilbasi-pastasi-8-10-kisilik.jpg"],
};

/**
 * A product without a photo of its own: the Funda logo, centred on the cream
 * of the site, square like the product photos. Never another product's photo.
 * Shown until Merkez adds the real photo (the panel says the photo is missing).
 */
export const PRODUCT_PLACEHOLDER_IMAGE = "/products/urun-gorseli-yok.png";

/** product `categorySlug` -> /public/products folder (identical unless listed) */
const CATEGORY_TO_FOLDER: Record<string, string> = {
  "ozel-gun": "ozel-gun-pastalari",
};

/** category-appropriate stand-in when a folder has no photos yet */
const FOLDER_FALLBACK: Record<string, string> = {
  // celebration cakes are, visually, yaş pastalar
  "ozel-gun-pastalari": "yas-pastalar",
};

function imagesForFolder(folder: string): string[] {
  const direct = FOLDER_IMAGES[folder] ?? [];
  if (direct.length > 0) return direct.map((f) => `/products/${folder}/${f}`);

  const fb = FOLDER_FALLBACK[folder];
  const fbImages = fb ? (FOLDER_IMAGES[fb] ?? []) : [];
  if (fbImages.length > 0) return fbImages.map((f) => `/products/${fb}/${f}`);

  return [];
}

/** All demo photos available for a product category (already public paths). */
export function productImagesForCategory(categorySlug: string): string[] {
  return imagesForFolder(CATEGORY_TO_FOLDER[categorySlug] ?? categorySlug);
}

/**
 * The nth product in a category gets the nth photo, wrapping around when the
 * category has fewer photos than products. Returns null only when a category
 * (and its fallback) genuinely has no photo — the UI then keeps its gradient.
 */
export function productImage(categorySlug: string, indexInCategory: number): string | null {
  const imgs = productImagesForCategory(categorySlug);
  if (imgs.length === 0) return null;
  return imgs[indexInCategory % imgs.length];
}

/**
 * Homepage tiles pick from an ordered folder preference list rather than a
 * product category. `n` selects the nth photo across the flattened list
 * (wrapping) so sibling tiles can be given different photos.
 */
export function imageFromFolders(folders: string[], n = 0): string | null {
  const all = folders.flatMap((folder) => imagesForFolder(folder));
  if (all.length === 0) return null;
  return all[n % all.length];
}

/**
 * A product image value that is a photo: a demo photo here (/products/...)
 * or a panel product's photo in Storage (https://…, D45) — anything else is
 * a gradient class fragment, the placeholder for products without a photo.
 * The Storage address is served through next/image (next.config allows that
 * one bucket only).
 */
export function isPhotoSrc(src: string): boolean {
  return src.startsWith("/") || /^https?:\/\//.test(src);
}
