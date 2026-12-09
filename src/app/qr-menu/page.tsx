import Image from "next/image";
import Link from "next/link";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { QrMenuMessage, QrOrnament } from "@/components/qr-menu/QrMenuMessage";
import { readPublicMenu } from "@/lib/qr-menu/public";
import { QR_MENU_OTHER, QR_MENU_PATH, type PublicMenuSection } from "@/lib/qr-menu/rules";

/**
 * The QR menu's opening page: one tile per main category (Kahvaltılar,
 * Başlangıçlar, …) in the panel's order, each opening /qr-menu/<slug>. A tile
 * shows the main category's photo, or a "görsel gelecek" frame until one is
 * added in the panel. Categories without a main category get a plain "Diğer"
 * link at the end (only when there are any).
 */

export const dynamic = "force-dynamic";

/**
 * The tiles fill one phone screen (nothing to scroll), on a two-column grid
 * in the panel's order. The main category with the most sub-categories (Ana
 * Yemekler) is the large tile, two columns by two rows; the others are one
 * cell each (an odd one out at the end spans the row):
 *   ┌─────┬─────┐
 *   │ Kah │ Baş │
 *   ├─────┴─────┤
 *   │    Ana    │
 *   │  Yemekler │
 *   ├─────┬─────┤
 *   │ Tat │ İçe │
 *   └─────┴─────┘
 */
type Shape = "hero" | "cell" | "row";

export default async function QrMenuLandingPage() {
  const menu = await readPublicMenu();
  const all = menu.status === "ok" || menu.status === "local" ? menu.sections : [];
  if (all.length === 0) return <QrMenuMessage unavailable={menu.status === "unavailable"} />;

  const tiles = all.filter((s) => s.slug !== QR_MENU_OTHER.slug);
  const other = all.find((s) => s.slug === QR_MENU_OTHER.slug);

  // the largest main category (most sub-categories; the first on a tie) gets the large tile
  const hero = tiles.length > 2 ? tiles.reduce((a, b) => (b.categories.length > a.categories.length ? b : a)) : null;
  const rest = tiles.filter((s) => s !== hero);
  const rows = Math.ceil(rest.length / 2) + (hero ? 2 : 0);
  const shapeOf = (s: PublicMenuSection): Shape =>
    s === hero ? "hero" : rest.length % 2 === 1 && s === rest[rest.length - 1] ? "row" : "cell";

  return (
    <main className="mx-auto flex min-h-[100svh] max-w-xl flex-col px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(1.1rem,env(safe-area-inset-top))]">
      <header className="flex flex-col items-center text-center">
        <h1 className="sr-only">Funda 1959 Menü</h1>
        <BrandLogo height={44} priority className="h-[36px]" />
        <QrOrnament className="mt-2" />
        <p className="mt-1 font-serif text-[17px] italic tracking-wide text-warm-brown">Menümüze hoş geldiniz</p>
      </header>

      <nav aria-label="Ana kategoriler" className="mt-3 flex min-h-0 flex-1 flex-col">
        <ul
          className="grid min-h-0 flex-1 grid-flow-row-dense grid-cols-2 gap-2"
          style={{ gridTemplateRows: `repeat(${rows}, minmax(5.5rem, 1fr))` }}
        >
          {tiles.map((s, i) => {
            const shape = shapeOf(s);
            return (
              <li key={s.id} className={shape === "hero" ? "col-span-2 row-span-2" : shape === "row" ? "col-span-2" : ""}>
                <Tile section={s} shape={shape} priority={i < 3} />
              </li>
            );
          })}
        </ul>
        {other && (
          <Link
            href={`${QR_MENU_PATH}/${other.slug}`}
            className="mt-2 flex items-center justify-between rounded-xl border border-[#D6C4A3] bg-[#F7F1E6]/80 px-4 py-2.5 active:bg-cream"
          >
            <span className="font-serif text-[16px] text-burgundy">{other.name}</span>
            <span aria-hidden className="text-[16px] text-gold">
              ›
            </span>
          </Link>
        )}
      </nav>
    </main>
  );
}

function Tile({ section, shape, priority }: { section: PublicMenuSection; shape: Shape; priority: boolean }) {
  const photo = section.imageUrl;
  const big = shape === "hero";
  return (
    <Link
      href={`${QR_MENU_PATH}/${section.slug}`}
      className="relative flex h-full overflow-hidden rounded-xl border border-[#D6C4A3] bg-[#F6EFE3] shadow-[0_1px_0_rgba(255,255,255,.7)_inset,0_8px_20px_-16px_rgba(60,40,25,.6)] active:scale-[.985] motion-safe:transition-transform"
    >
      {photo ? (
        <>
          <Image
            src={photo}
            alt=""
            fill
            priority={priority}
            sizes={shape === "cell" ? "(max-width: 576px) 50vw, 280px" : "(max-width: 576px) 100vw, 560px"}
            className="object-cover"
          />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#2A1A12]/80 via-[#2A1A12]/20 to-transparent" />
        </>
      ) : (
        <Placeholder big={big} />
      )}
      <div className={`relative mt-auto w-full ${big ? "px-4 pb-3.5" : "px-3 pb-2.5"} ${photo ? "text-cream-light" : "text-burgundy"}`}>
        <span className={`block font-serif font-semibold leading-tight ${big ? "text-[36px]" : "text-[23px]"}`}>{section.name}</span>
        {/* the sub-categories as named in the panel (small capitals; English words keep their letters) */}
        <span
          className={`mt-0.5 line-clamp-2 uppercase leading-[1.45] tracking-[0.07em] ${big ? "text-[12px]" : "text-[10.5px]"} ${
            photo ? "text-cream-light/85" : "text-mocha"
          }`}
        >
          {section.categories.map((c) => c.name).join(" · ")}
        </span>
      </div>
    </Link>
  );
}

/** Until the panel has a photo: plain paper in a fine gold frame that says so. */
function Placeholder({ big }: { big: boolean }) {
  return (
    <div
      aria-hidden
      className="absolute inset-0"
      style={{ backgroundImage: "radial-gradient(100% 90% at 50% 30%, rgba(255,252,246,.85), rgba(255,252,246,0) 75%)" }}
    >
      <div className="absolute inset-[5px] rounded-[9px] border border-[#C8B087]/45" />
      <div
        className={`absolute flex items-center text-[#A88B63] ${big ? "inset-x-0 top-[24%] flex-col gap-1.5" : "right-3 top-2.5 gap-1"}`}
      >
        <svg width={big ? 22 : 14} height={big ? 22 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3">
          <rect x="3" y="6" width="18" height="13" rx="2" />
          <circle cx="12" cy="12.5" r="3.3" />
          <path d="M8.5 6l1.4-2h4.2l1.4 2" />
        </svg>
        <span className={`font-serif italic tracking-[0.06em] ${big ? "text-[14px]" : "text-[12.5px]"}`}>görsel gelecek</span>
      </div>
    </div>
  );
}
