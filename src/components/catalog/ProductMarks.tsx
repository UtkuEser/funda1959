"use client";

import { useEffect, useRef, useState } from "react";
import { TAG_MARK_INFO, type TagMark } from "@/lib/catalog/tags";
import { WORLD_COUNTRIES, type WorldCountry } from "@/lib/catalog/world-flavours";
import { MarkMedal } from "./MarkMedal";
import { WorldRibbon } from "./WorldRibbon";

/*
 * The icon labels on a product photo (lib/catalog/tags TagMark): Şefin İmza Lezzeti,
 * Dünya Lezzetleri, Çok Satanlar, top-left of the photo, side by side. The
 * name shows under the row: on hover with a mouse, on focus, and on a tap on a phone
 * (a second tap or a tap elsewhere hides it; it never opens the product).
 * One tooltip for the row, anchored at its left edge, so it stays on the card.
 *
 * Dünya Lezzetleri (2026-12-22, design 03): the burgundy ribbon with the
 * gold globe and the product's country flag at its end (WorldRibbon).
 * Şefin İmza Lezzeti and Çok Satanlar (2026-12-22): gold-framed seals in the same
 * family (MarkMedal), a quarter larger than the old cream discs. All aligned
 * to the top of the row.
 *
 * MarkIcon (the line icons) stays for the quiet places: the search
 * suggestion rows (InlineMarks) and the admin's label list.
 */

const ICON: Record<TagMark, React.ReactNode> = {
  // chef hat
  chef: (
    <>
      <path d="M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1Z" />
      <path d="M6 17h12" />
    </>
  ),
  // globe
  world: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </>
  ),
  // flame
  bestseller: (
    <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
  ),
};

export function MarkIcon({ mark, className = "h-[19px] w-[19px]" }: { mark: TagMark; className?: string }) {
  return (
    <svg aria-hidden className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      {ICON[mark]}
    </svg>
  );
}

/** "Dünya Lezzetleri · Fransa" when the country is known */
function markName(m: TagMark, country: WorldCountry | null): string {
  const name = TAG_MARK_INFO[m].name;
  return m === "world" && country ? `${name} · ${WORLD_COUNTRIES[country].name}` : name;
}

const SIZES = {
  // product cards (listings, home, similar, search results page)
  // (seals a quarter larger than the old 30 / 32 / 36 / 28 px discs)
  card: { medal: "h-[38px] w-[38px] sm:h-10 sm:w-10", gap: "gap-1 sm:gap-1.5", ribbon: "h-[41px] w-[28px] sm:h-[46px] sm:w-[32px]" },
  // the product page's photo
  detail: { medal: "h-[45px] w-[45px]", gap: "gap-2", ribbon: "h-[55px] w-[38px]" },
  // small photos (cart suggestions, Hızlı Sipariş rows)
  small: { medal: "h-[35px] w-[35px]", gap: "gap-1", ribbon: "h-[35px] w-6" },
} as const;

export function ProductMarks({
  marks,
  size = "card",
  className = "",
  country = null,
}: {
  marks: readonly TagMark[] | undefined;
  size?: keyof typeof SIZES;
  /** Dünya Lezzetleri: the product's country (lib/catalog/world-flavours), shown as a small flag */
  country?: WorldCountry | null;
  /** placement (e.g. "absolute left-2.5 top-2.5") */
  className?: string;
}) {
  const [shown, setShown] = useState<TagMark | null>(null);
  const [pinned, setPinned] = useState(false); // opened by a tap: stays until the next tap
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pinned) return;
    const close = (e: PointerEvent) => {
      if (rowRef.current && !rowRef.current.contains(e.target as Node)) {
        setPinned(false);
        setShown(null);
      }
    };
    const t = window.setTimeout(() => {
      setPinned(false);
      setShown(null);
    }, 3000);
    document.addEventListener("pointerdown", close);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("pointerdown", close);
    };
  }, [pinned, shown]);

  if (!marks || marks.length === 0) return null;
  const s = SIZES[size];

  return (
    <div ref={rowRef} className={`z-[2] ${className}`}>
      <div className={`flex flex-wrap items-start ${s.gap}`}>
        {marks.map((m) => (
          <button
            key={m}
            type="button"
            aria-label={markName(m, country)}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse" && !pinned) setShown(m);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse" && !pinned) setShown(null);
            }}
            onFocus={() => setShown(m)}
            onBlur={() => {
              if (!pinned) setShown(null);
            }}
            onClick={(e) => {
              // a mark is information, never a way into the product
              e.preventDefault();
              e.stopPropagation();
              if (pinned && shown === m) {
                setPinned(false);
                setShown(null);
              } else {
                setPinned(true);
                setShown(m);
              }
            }}
            className={`relative flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy ${
              m === "world" ? `${s.ribbon} rounded-[3px]` : `${s.medal} rounded-full`
            }`}
          >
            {m === "world" ? (
              <WorldRibbon country={country} className={`block ${s.ribbon}`} />
            ) : (
              <MarkMedal mark={m} className={`block ${s.medal}`} />
            )}
          </button>
        ))}
      </div>
      <span
        aria-hidden
        className={`pointer-events-none absolute left-0 top-full mt-1.5 max-w-[calc(100vw-2rem)] whitespace-nowrap rounded-[4px] bg-espresso/90 px-2 py-[3px] font-sans text-[11.5px] font-medium leading-[1.35] text-cream-light transition-opacity duration-150 ${
          shown ? "opacity-100" : "opacity-0"
        }`}
      >
        {shown ? markName(shown, country) : ""}
      </span>
    </div>
  );
}

/** The marks beside text in a small row (search suggestions): quiet icons, the name as the native tooltip. */
export function InlineMarks({ marks }: { marks: readonly TagMark[] | undefined }) {
  if (!marks || marks.length === 0) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 text-[#6E2230]">
      {marks.map((m) => (
        <span key={m} role="img" aria-label={TAG_MARK_INFO[m].name} title={TAG_MARK_INFO[m].name} className="inline-flex">
          <MarkIcon mark={m} className="h-[15px] w-[15px]" />
        </span>
      ))}
    </span>
  );
}
