import type { Metadata } from "next";
import { SITE_NAME } from "./site";

/**
 * The site-wide share image (Open Graph / X), 1200×630. Not chosen yet, so
 * none is published: no og:image and no twitter:image appear, rather than a
 * placeholder or a broken link. When the photo is ready, put it in /public
 * (e.g. /public/og/funda1959-paylasim.jpg) and fill this in — every page
 * built with `pageMetadata` picks it up, and the X card becomes the large one.
 */
export const SHARE_IMAGE: { path: string; width: number; height: number; alt: string } | null = null;

type PageSeo = {
  /** the page title, without the brand: the root layout's template adds " | Funda 1959" once */
  title: string;
  description: string;
  /** the page's own path, e.g. "/lezzetlerimiz/yas-pastalar": its canonical and og:url */
  path: string;
  keywords?: string[];
  /** share title; default "<title> | Funda 1959" */
  shareTitle?: string;
  type?: "website" | "article";
  /**
   * Keep this page out of the index while its links are still followed.
   * Only ever turns indexing off: on a deployment that is not indexed (local,
   * Preview) the root layout's noindex stays in force either way.
   */
  noindex?: boolean;
};

function shareImages() {
  if (!SHARE_IMAGE) return undefined;
  return [{ url: SHARE_IMAGE.path, width: SHARE_IMAGE.width, height: SHARE_IMAGE.height, alt: SHARE_IMAGE.alt }];
}

/** Shared X (Twitter) card settings; the large card only with an image. */
export function twitterCard(title: string, description: string): Metadata["twitter"] {
  const images = shareImages();
  return { card: images ? "summary_large_image" : "summary", title, description, ...(images ? { images } : {}) };
}

/**
 * Title, description, canonical and share data for one indexable page.
 * Next.js merges metadata shallowly — a page's `openGraph` replaces the
 * layout's whole `openGraph` — so every field a share card needs is set here,
 * not inherited. Addresses stay relative; `metadataBase` (root layout) makes
 * them absolute on the live address.
 */
export function pageMetadata({ title, description, path, keywords, shareTitle, type = "website", noindex }: PageSeo): Metadata {
  const ogTitle = shareTitle ?? `${title} | ${SITE_NAME}`;
  const images = shareImages();
  return {
    title,
    description,
    ...(keywords ? { keywords } : {}),
    alternates: { canonical: path },
    openGraph: {
      type,
      locale: "tr_TR",
      siteName: SITE_NAME,
      title: ogTitle,
      description,
      url: path,
      ...(images ? { images } : {}),
    },
    twitter: twitterCard(ogTitle, description),
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

/**
 * A product page: the page's own metadata plus the product's own photo as
 * the share image (never a stand-in). Product photos are square, so the X
 * card is the small one next to the picture.
 */
export function productPageMetadata(input: { title: string; description: string; path: string; image: string | null; imageAlt: string }): Metadata {
  const base = pageMetadata({ title: input.title, description: input.description, path: input.path });
  if (!input.image) return base;
  const shareTitle = `${input.title} | ${SITE_NAME}`;
  return {
    ...base,
    openGraph: { ...base.openGraph, images: [{ url: input.image, alt: input.imageAlt }] },
    twitter: { card: "summary", title: shareTitle, description: input.description, images: [{ url: input.image, alt: input.imageAlt }] },
  };
}
