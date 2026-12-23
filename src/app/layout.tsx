import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { RootChrome } from "@/components/layout/RootChrome";
import { ImageProtection } from "@/components/shared/ImageProtection";
import { visibleListings } from "@/lib/catalog/server";
import { SITE_NAME, isIndexableDeployment, siteUrl } from "@/lib/seo/site";
import { twitterCard } from "@/lib/seo/metadata";
import { isContactFormOpen } from "@/lib/contact/config";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  // relative canonical / og:url addresses resolve against the live address (lib/seo/site.ts)
  metadataBase: new URL(siteUrl()),
  title: {
    default: "Funda 1959 | Ankara'nın Köklü Cafe & Patisserie",
    template: "%s | Funda 1959",
  },
  description:
    "1959'dan beri Ankara'nın tatlı anlarında. Özel gün pastaları, yaş pastalar, el yapımı çikolatalar ve geleneksel lezzetler. GOP, Panora ve İncek TONA şubelerimizde.",
  keywords: [
    "Ankara pastane",
    "Ankara yaş pasta",
    "Ankara özel gün pastası",
    "GOP pastane",
    "Panora pastane",
    "İncek pastane",
    "Ankara cafe patisserie",
    "Ankara doğum günü pastası",
    "el yapımı çikolata Ankara",
    "Funda 1959",
  ],
  authors: [{ name: "Funda 1959" }],
  creator: "Funda 1959",
  openGraph: {
    type: "website",
    locale: "tr_TR",
    siteName: SITE_NAME,
    title: "Funda 1959 | Ankara'nın Köklü Cafe & Patisserie",
    description:
      "1959'dan beri Ankara'nın tatlı anlarında. Özel gün pastaları, yaş pastalar ve daha fazlası.",
  },
  twitter: twitterCard(
    "Funda 1959 | Ankara'nın Köklü Cafe & Patisserie",
    "1959'dan beri Ankara'nın tatlı anlarında.",
  ),
  // Only Vercel Production is indexed. Local and Preview: noindex here and in
  // the X-Robots-Tag header (next.config.ts). A page's own `robots` replaces
  // this one, so pages only ever set it to turn indexing off.
  robots: isIndexableDeployment()
    ? { index: true, follow: true }
    : { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr" className="scroll-smooth" data-scroll-behavior="smooth">
      <body
        className={`${fraunces.variable} ${inter.variable} font-sans bg-cream-light text-espresso antialiased`}
      >
        {/* shop chrome + providers; the QR menu (/qr-menu) renders without them. The
            categories with products, from the catalog this server last read (no
            request here): the menus render without an empty category from the
            start; unknown (null) -> every category, and the browser asks. */}
        <RootChrome visibleListings={visibleListings()} requestFormOpen={isContactFormOpen()}>
          {children}
        </RootChrome>
        <ImageProtection />
      </body>
    </html>
  );
}
