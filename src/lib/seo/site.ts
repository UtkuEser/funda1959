/**
 * The one source for the site's public address and for "may search engines
 * index this deployment?" (SEO Aşama 1.1). Canonical links, Open Graph
 * addresses, the sitemap, robots.txt and the structured data all take their
 * address from here, so a localhost or Preview address never reaches them.
 */

export const SITE_NAME = "Funda 1959";

/** Used when `PUBLIC_SITE_URL` is missing or unusable. */
export const DEFAULT_SITE_URL = "https://www.funda1959.com";

/**
 * Hosts that must never be published as the site's address, even when
 * `PUBLIC_SITE_URL` names one by mistake: they are test or deployment
 * addresses, not the live site.
 */
function isPublishableHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return !(
    host === "localhost" ||
    host.endsWith(".localhost") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.startsWith("[") ||
    host.endsWith(".vercel.app")
  );
}

/**
 * The live site's origin, without a trailing slash: `PUBLIC_SITE_URL` (the
 * same setting the QR menu reads) when it is an https address of a real
 * domain, otherwise https://www.funda1959.com. The same answer in every
 * environment: a Preview page that is not indexed still points its
 * canonical at the live address.
 */
export function siteUrl(): string {
  const configured = process.env.PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const u = new URL(configured);
      if (u.protocol === "https:" && isPublishableHost(u.hostname)) return u.origin;
    } catch {
      /* not a URL — the default is used */
    }
  }
  return DEFAULT_SITE_URL;
}

/** An absolute address on the live site for a path such as "/lezzetlerimiz". */
export function absoluteUrl(path: string = "/"): string {
  return `${siteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Only Vercel Production may be indexed. Local development, a local
 * production build and every Vercel Preview answer no: those pages carry
 * noindex (meta tag and X-Robots-Tag header). `next.config.ts` applies the
 * same rule to the header; keep the two in step.
 */
export function isIndexableDeployment(): boolean {
  return process.env.VERCEL_ENV === "production";
}
