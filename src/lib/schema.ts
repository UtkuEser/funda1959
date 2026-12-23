/**
 * Structured data (JSON-LD), SEO Aşama 1.10. Every address comes from
 * `lib/seo/site.ts` (the live www address, never localhost or Preview).
 *
 * Deliberately left out until the owner has confirmed them: branch
 * addresses, telephone numbers and opening hours (a per-branch Bakery /
 * LocalBusiness schema belongs on the branch pages, Aşama 3). No ratings,
 * reviews, prices, stock or Product schema either.
 */

import { SITE_NAME, absoluteUrl } from "./seo/site";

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
