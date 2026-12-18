import type { NextConfig } from "next";
import { LEGACY_LISTING_REDIRECTS } from "./src/lib/catalog/taxonomy";

/**
 * Photos of products added in the panel (D45) come from the connected
 * project's public Storage bucket `product-images`, QR menu photos from
 * `qr-menu-images` (0017) — only those buckets, only that project (test or
 * production, from SUPABASE_URL at build time).
 */
function productImagePattern() {
  try {
    // the same variable, with the same fallback, as the addresses `productImageUrl` writes
    const url = new URL(process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return ["product-images", "qr-menu-images"].map((bucket) => ({
      protocol: url.protocol.replace(":", "") as "http" | "https",
      hostname: url.hostname,
      ...(url.port ? { port: url.port } : {}),
      pathname: `/storage/v1/object/public/${bucket}/**`,
    }));
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  // No on-screen dev indicator (the "N" badge). Next.js still shows compile
  // and runtime errors in development, and server logs are unchanged.
  devIndicators: false,
  // Homepage Instagram videos (public/social, D42) are served as static files.
  // The homepage checks /public files on disk, which pulls the whole folder
  // into the server bundle — keep the videos out of it.
  outputFileTracingExcludes: {
    "/*": ["public/social/**/*.{mp4,webm}"],
  },
  images: {
    remotePatterns: productImagePattern(),
  },
  // Category addresses of the former category list lead, permanently (308),
  // to the category their products are now in (2026-12-18). Product
  // addresses (/urunler/...) never change.
  async redirects() {
    return Object.entries(LEGACY_LISTING_REDIRECTS).map(([from, to]) => ({
      source: `/lezzetlerimiz/${from}`,
      destination: `/lezzetlerimiz/${to}`,
      permanent: true,
    }));
  },
  // The QR menu (/qr-menu) and its panel API stay out of search engines. This
  // only asks crawlers not to index; it does not restrict who can open them.
  async headers() {
    const noindex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
    // SEO: only Vercel Production may be indexed (same rule as
    // isIndexableDeployment in src/lib/seo/site.ts). Local and Preview send
    // noindex on every response, robots.txt included — robots.txt itself
    // does not block crawling there, so this header can be read.
    const notProduction = process.env.VERCEL_ENV !== "production";
    return [
      ...(notProduction ? [{ source: "/:path*", headers: noindex }] : []),
      { source: "/qr-menu", headers: noindex },
      { source: "/qr-menu/:path*", headers: noindex },
      { source: "/api/admin/qr-menu/:path*", headers: noindex },
    ];
  },
};

export default nextConfig;
