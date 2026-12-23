export type HeroMediaType = "image" | "video";

export type HeroSlideMedia = {
  /** Today always "image". The renderer already branches on this so a
   *  background <video> can drop in later without touching slide callers. */
  type: HeroMediaType;
  /** Public path (e.g. /home/hero/1959-dan-bugune.webp) or null when the file
   *  is missing — the slide then falls back to its gradient identity. */
  src: string | null;
  /** The phone visual (4:5) when its file exists under /public, else null. */
  mobileSrc: string | null;
  alt: string;
};

export type HeroSlide = {
  id: string;
  /** small uppercase kicker — printed on the visual; here for screen readers and the slide buttons */
  eyebrow: string;
  /** the headline printed on the visual (2 lines) — read by screen readers, never drawn again */
  headline: [string, string];
  /** the line printed under the headline on the visual */
  text: string;
  primary: { label: string; href: string };
  secondary: { label: string; href: string };
  /**
   * Desktop: where the button row starts, as a share of the visual's height —
   * just under the words printed on the visual (they end at 59 / 53 / 69 %).
   */
  ctaTop: string;
  mediaType: HeroMediaType;
  /** intended still image under /public (verified at build by resolveHeroSlides) */
  image: string;
  /**
   * The phone visual (< 640 px), drawn for phones: 4:5 (delivered at
   * 1440 × 1800 px), words in the top part, products below. Used only when all
   * three slides have one (the box keeps one shape); otherwise phones show `image`.
   */
  mobileImage: string;
  /** gradient identity used when the image is missing */
  fallbackVisual: "heritage" | "celebration" | "daily";
};

export type ResolvedHeroSlide = HeroSlide & { media: HeroSlideMedia };

/**
 * Homepage hero (2026-12-22 revize) — three slides in a fixed order:
 * (1) 1959'dan Bugüne, (2) Özel Gün Pastaları, (3) Online Sipariş.
 * The visuals (7:3, /public/home/hero) carry their own words on the left, so
 * nothing is written over them: the whole composition is shown on every
 * screen and only the buttons sit under the printed words.
 */
export const heroSlides: HeroSlide[] = [
  {
    id: "heritage",
    eyebrow: "1959'dan Bugüne",
    headline: ["Aynı özen,", "aynı lezzet."],
    text: "Her sabah taze hazırlanan pastalar, el yapımı çikolatalar.",
    primary: { label: "Hikâyemizi Keşfet", href: "/hikayemiz" },
    secondary: { label: "Pastaları Keşfet", href: "/lezzetlerimiz/yas-pastalar" },
    ctaTop: "66%",
    mediaType: "image",
    image: "/home/hero/1959-dan-bugune.webp",
    mobileImage: "/home/hero/mobil/1959-dan-bugune.webp",
    fallbackVisual: "heritage",
  },
  {
    id: "celebration",
    eyebrow: "Özel Gün Pastaları",
    headline: ["Kutlamalarınıza", "yakışan pastalar."],
    text: "Doğum gününden nişana, sözden özel davetlere; anınıza özel tasarlanan pastalar.",
    primary: { label: "Özel Gün Pastalarını Keşfet", href: "/ozel-gun" },
    secondary: { label: "Kişiye Özel Pasta", href: "/ozel-gun" },
    ctaTop: "61%",
    mediaType: "image",
    image: "/home/hero/ozel-gun-pastalari.webp",
    mobileImage: "/home/hero/mobil/ozel-gun-pastalari.webp",
    fallbackVisual: "celebration",
  },
  {
    id: "online",
    eyebrow: "Online Sipariş",
    headline: ["Günün her anına", "Funda'dan bir lezzet."],
    text: "Pasta, kurabiye ve el yapımı çikolatalarımızı online sipariş edin.",
    primary: { label: "Online Sipariş Ver", href: "/lezzetlerimiz" },
    secondary: { label: "Hızlı Sipariş", href: "/hizli-siparis" },
    ctaTop: "76%",
    mediaType: "image",
    image: "/home/hero/online-siparis.webp",
    mobileImage: "/home/hero/mobil/online-siparis.webp",
    fallbackVisual: "daily",
  },
];
