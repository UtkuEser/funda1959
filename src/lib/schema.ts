/**
 * Structured data (JSON-LD). Every address comes from `lib/seo/site.ts` (the
 * live www address, never localhost or Preview).
 *
 * What is published, and what deliberately is not:
 *   - Organization and WebSite (homepage), BreadcrumbList (the steps the page
 *     itself shows), FAQPage (the very questions the footer prints).
 *   - Product + Offer on a product page: the price(s) the page itself shows.
 *     No availability / stock (it differs by branch and by day), no rating,
 *     review, SKU or return policy: none of that is known to be true.
 *   - A branch (Bakery) is published only with facts the owner has confirmed
 *     (`lib/seo/branch-facts.ts`): no address, telephone or opening hours is
 *     taken from the shop's placeholder data.
 */

import { SITE_NAME, absoluteUrl } from "./seo/site";
import { BRANCH_FACTS, type BranchFacts } from "./seo/branch-facts";

const INSTAGRAM = "https://www.instagram.com/funda.1959";
/** the real logo file in /public (2000×2000) */
const LOGO_PATH = "/logo/funda_logo.png";

const organizationId = () => `${absoluteUrl("/")}#organization`;

/** The business itself — homepage. */
export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": organizationId(),
    name: SITE_NAME,
    url: absoluteUrl("/"),
    logo: { "@type": "ImageObject", url: absoluteUrl(LOGO_PATH), width: 2000, height: 2000 },
    foundingDate: "1959",
    sameAs: [INSTAGRAM],
  };
}

/** The site name Google may show for the homepage. No search box (Google retired it). */
export function websiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${absoluteUrl("/")}#website`,
    name: SITE_NAME,
    url: absoluteUrl("/"),
    inLanguage: "tr-TR",
    publisher: { "@id": organizationId() },
  };
}

/**
 * FAQPage for the homepage "Sıkça Sorulan Sorular": pass the very questions and
 * answers the section prints (`lib/seo/faq.ts` builds both from one list).
 */
export function faqPageSchema(items: { question: string; answer: string }[], sectionId: string) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${absoluteUrl("/")}#${sectionId}`,
    url: absoluteUrl("/"),
    inLanguage: "tr-TR",
    isPartOf: { "@id": `${absoluteUrl("/")}#website` },
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

/** Breadcrumbs: pass the same steps the visible breadcrumb shows, as paths ("/lezzetlerimiz"). */
export function generateBreadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* Product                                                                     */
/* -------------------------------------------------------------------------- */

export type ProductSchemaInput = {
  name: string;
  /** the description the page shows, as plain text; empty = none is published */
  description: string;
  /** the product page's own path, e.g. "/urunler/profiterol" */
  path: string;
  /** the product's own photos (never a stand-in): site paths or https addresses */
  images: string[];
  /** the category the page's breadcrumb shows */
  category?: string;
  /** every price the page offers — one per size, or the single price — in TL */
  prices: number[];
};

const toAddress = (src: string) => (src.startsWith("/") ? absoluteUrl(src) : src);
const money = (n: number) => n.toFixed(2);

/**
 * Product with its Offer. One price: Offer. Several sizes at different
 * prices: AggregateOffer from the lowest to the highest the page offers.
 * Without a usable price there is nothing to publish (null): a Product
 * without an Offer is not eligible for anything and says nothing true.
 */
export function productSchema(input: ProductSchemaInput) {
  const prices = input.prices.filter((n) => Number.isFinite(n) && n > 0);
  if (prices.length === 0) return null;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const url = absoluteUrl(input.path);
  const offers =
    low === high
      ? { "@type": "Offer", url, priceCurrency: "TRY", price: money(low) }
      : { "@type": "AggregateOffer", url, priceCurrency: "TRY", lowPrice: money(low), highPrice: money(high), offerCount: prices.length };
  const images = input.images.map(toAddress);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#product`,
    name: input.name,
    url,
    ...(input.description.trim() ? { description: input.description.trim() } : {}),
    ...(images.length > 0 ? { image: images } : {}),
    ...(input.category ? { category: input.category } : {}),
    brand: { "@type": "Brand", name: SITE_NAME },
    offers,
  };
}

/* -------------------------------------------------------------------------- */
/* Branches                                                                    */
/* -------------------------------------------------------------------------- */

/** one branch as a Bakery: only the facts the owner confirmed (lib/seo/branch-facts.ts) */
export function branchSchema(branch: BranchFacts, path = "/subeler") {
  if (!branch.confirmed || !branch.address) return null;
  const { street, district, city, postalCode } = branch.address;
  return {
    "@context": "https://schema.org",
    "@type": "Bakery",
    "@id": `${absoluteUrl(path)}#${branch.id}`,
    name: branch.name,
    url: absoluteUrl(path),
    parentOrganization: { "@id": organizationId() },
    address: {
      "@type": "PostalAddress",
      streetAddress: street,
      addressLocality: district,
      addressRegion: city,
      ...(postalCode ? { postalCode } : {}),
      addressCountry: "TR",
    },
    ...(branch.telephone ? { telephone: branch.telephone } : {}),
    ...(branch.geo ? { geo: { "@type": "GeoCoordinates", latitude: branch.geo.lat, longitude: branch.geo.lng } } : {}),
    ...(branch.mapUrl ? { hasMap: branch.mapUrl } : {}),
    ...(branch.openingHours && branch.openingHours.length > 0
      ? {
          openingHoursSpecification: branch.openingHours.map((h) => ({
            "@type": "OpeningHoursSpecification",
            dayOfWeek: h.days,
            opens: h.opens,
            closes: h.closes,
          })),
        }
      : {}),
  };
}

/** every confirmed branch; none while the owner has confirmed none (the page then carries no branch data) */
export function branchSchemas() {
  return BRANCH_FACTS.map((b) => branchSchema(b)).filter((x): x is NonNullable<typeof x> => x !== null);
}

/** `about` of the history page: the same organization, by reference plus the facts that page tells. */
export function organizationReference(extra: Record<string, unknown> = {}) {
  return {
    "@type": "Organization",
    "@id": organizationId(),
    name: SITE_NAME,
    url: absoluteUrl("/"),
    logo: absoluteUrl(LOGO_PATH),
    sameAs: [INSTAGRAM],
    ...extra,
  };
}
