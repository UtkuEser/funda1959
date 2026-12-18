/**
 * The four archive photographs of "1959'dan Bugüne" (/hikayemiz) — the only
 * place they are set. Swap a photo by replacing its file in
 * public/images/heritage/ (or pointing `src` at a new one) and updating
 * `width` / `height`; the page lays itself out from these values.
 *
 * Current files are the photos cropped out of the old site's framed
 * screenshots (435–517 px wide). Higher-resolution scans can replace them
 * one for one under the same names.
 */
export type ArchivePhoto = {
  /** File under public/. `null` shows a warm grey placeholder of the same shape. */
  src: string | null;
  /** Describes what is in the photograph (screen readers, search engines). */
  alt: string;
  /**
   * Pixel size of the file. Its aspect ratio (width / height) is the shape of
   * the photo's frame on the page — photos are never forced into one ratio.
   */
  width: number;
  height: number;
  /**
   * CSS object-position: the point that stays in view if a frame ever crops,
   * and the centre of the slight zoom of the scroll motion — keep it on the faces.
   */
  objectPosition: string;
  /** Short caption under the photo. */
  caption: string;
  /** e.g. "1960'lar" — shown after the caption; `null` when unknown. */
  date: string | null;
};

export const ARCHIVE_PHOTOS = {
  /** Section 1 — opening and "Hikâyenin başladığı yer" (tall, sticky on desktop). */
  opening: {
    src: "/images/heritage/funda-archive-01.webp",
    alt: "Siyah-beyaz arşiv fotoğrafı: önlüklü ustalar, üzerinde mumlu bir pasta duran örtülü masanın başında; biri sandalyede oturmuş, elinde bir bıçak tutuyor.",
    width: 435,
    height: 616,
    objectPosition: "50% 32%",
    caption: "Ustalar, mumlarıyla bir pastanın başında.",
    date: null,
  },
  /** Section 2 — "Fırıncılıktan pastacılığa" (landscape). */
  craft: {
    src: "/images/heritage/funda-archive-02.webp",
    alt: "Siyah-beyaz arşiv fotoğrafı: iki usta, dantel desenli şeker süslemeleriyle yükselen katlı büyük bir pastayı birlikte tutuyor.",
    width: 517,
    height: 364,
    objectPosition: "50% 30%",
    caption: "Katlı bir pasta, iki usta.",
    date: null,
  },
  /** Section 3 — 1959, the first Funda (on burgundy). */
  founding: {
    src: "/images/heritage/funda-archive-03.webp",
    alt: "Siyah-beyaz arşiv fotoğrafı: pastane vitrininin ardında beyaz ceketli ve papyonlu çalışanlar; tezgâhta tartı ve tepsiler, raflarda şekerlemeler.",
    width: 507,
    height: 358,
    objectPosition: "50% 28%",
    caption: "Tezgâhın ardında.",
    date: null,
  },
  /** Section 4 — "Büyüyen bir aile" (wide). */
  family: {
    src: "/images/heritage/funda-archive-04.webp",
    alt: "Siyah-beyaz arşiv fotoğrafı: uzun bir tezgâhın çevresinde toplanmış beyaz yakalı gençler ve ustalar; kalıplara krema sıkılıyor, arkada beyaz şapkalı pastacılar izliyor.",
    width: 506,
    height: 325,
    objectPosition: "50% 30%",
    caption: "Atölyede, kalıpların başında.",
    date: null,
  },
} satisfies Record<string, ArchivePhoto>;
