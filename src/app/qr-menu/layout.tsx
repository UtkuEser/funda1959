import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, EB_Garamond } from "next/font/google";

/**
 * The in-store QR menu's frame: the opening page (/qr-menu) and each section
 * (/qr-menu/kahvalti, …). No account, no cart, no address. Reachable by anyone
 * who has the address (a printed QR code or a copied link): public content,
 * not protected. Kept out of search engines (noindex here and an X-Robots-Tag
 * header in next.config.ts) and out of the site's navigation; neither is
 * access control.
 *
 * The look: warm beige paper like a fine menu card — a soft parchment
 * mottling, a very fine brown grain and light falling from above; drawn in CSS
 * and SVG noise (no image to load, no lines or grid).
 *
 * The type: classic book faces, here only — Cormorant Garamond for names and
 * headings (font-serif), EB Garamond for everything else (font-sans). The
 * rest of the site keeps its own fonts.
 */

export const metadata: Metadata = {
  title: "Menü",
  description: "Funda 1959 menüsü.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

export const viewport: Viewport = {
  themeColor: "#EEE4D4",
};

const display = Cormorant_Garamond({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-qr-display",
  display: "swap",
});

const text = EB_Garamond({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-qr-text",
  display: "swap",
});

// inside the menu the theme's font variables point at these two (Tailwind's
// font-serif / font-sans and the h1–h6 base rule read them)
const TYPE = {
  "--font-serif": "var(--font-qr-display), Georgia, serif",
  "--font-fraunces": "var(--font-qr-display)",
  "--font-sans": "var(--font-qr-text), Georgia, serif",
  fontFamily: "var(--font-qr-text), Georgia, serif",
} as React.CSSProperties;

const svg = (body: string, size: number) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>${body}</svg>`,
  )}")`;

// parchment: large, soft, uneven clouds in brown (low-frequency noise)
const MOTTLE = svg(
  "<filter id='m'><feTurbulence type='fractalNoise' baseFrequency='.004 .006' numOctaves='3' seed='7' stitchTiles='stitch'/>" +
    "<feColorMatrix values='0 0 0 0 .45 0 0 0 0 .32 0 0 0 0 .19 0 0 0 .7 -.22'/></filter>" +
    "<rect width='100%' height='100%' filter='url(#m)' opacity='.22'/>",
  640,
);

// a very fine grain, like the tooth of good paper
const GRAIN = svg(
  "<filter id='g'><feTurbulence type='fractalNoise' baseFrequency='1.1' numOctaves='2' seed='3' stitchTiles='stitch'/>" +
    "<feColorMatrix values='0 0 0 0 .33 0 0 0 0 .22 0 0 0 0 .13 0 0 0 .55 0'/></filter>" +
    "<rect width='100%' height='100%' filter='url(#g)' opacity='.38'/>",
  180,
);

const PAPER: React.CSSProperties = {
  backgroundColor: "#EEE4D3",
  backgroundImage: [
    // light from above, a deeper, warmer tone towards the edges
    "radial-gradient(120% 65% at 50% -5%, rgba(255,251,243,.75), rgba(255,251,243,0) 62%)",
    "radial-gradient(150% 100% at 50% 50%, rgba(92,64,41,0) 55%, rgba(92,64,41,.13) 100%)",
    GRAIN,
    MOTTLE,
  ].join(","),
  backgroundAttachment: "fixed, fixed, scroll, scroll",
};

export default function QrMenuLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${display.variable} ${text.variable} min-h-[100svh] text-espresso`} style={{ ...PAPER, ...TYPE }}>
      {children}
    </div>
  );
}
