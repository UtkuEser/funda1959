import type { MetadataRoute } from "next";
import { absoluteUrl, isIndexableDeployment } from "@/lib/seo/site";

/**
 * robots.txt (SEO Aşama 1.3). It steers crawling only; it is not access
 * control (admin and account pages check their sessions) and it does not by
 * itself keep a page out of the index.
 *
 * A Disallow also stops a crawler from reading that page's noindex, and a
 * blocked URL can still be indexed from links alone. So pages that carry
 * noindex and are linked from the shop (giriş, üye ol, sepet, hesabım,
 * arama, the QR menu) stay crawlable, and on Local / Preview nothing is
 * blocked at all: there every response says noindex (meta tag and
 * X-Robots-Tag header), and crawlers must be able to see it.
 *
 * Unlinked pages (the Merkez login) are not listed: robots.txt is public and
 * would only advertise them.
 */
export default function robots(): MetadataRoute.Robots {
  if (!isIndexableDeployment()) {
    return { rules: { userAgent: "*", allow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // order steps and the panel's API: nothing to find there for a search engine
      disallow: ["/checkout", "/hizli-siparis-odeme", "/siparis-basarili", "/api/admin/"],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
