"use client";

import { useEffect, useRef, useState } from "react";
import { TAG_MARK_INFO, type TagMark } from "@/lib/catalog/tags";
import { WORLD_COUNTRIES, type WorldCountry } from "@/lib/catalog/world-flavours";
import { CountryFlag } from "./CountryFlag";

/*
 * The icon labels on a product photo (lib/catalog/tags TagMark): Şefin Seçimi,
 * Dünya Lezzetleri, Çok Satanlar — line icons in the brand burgundy on a
 * translucent cream disc, top-left of the photo, side by side. The name shows
 * under the row: on hover with a mouse, on focus, and on a tap on a phone
 * (a second tap or a tap elsewhere hides it; it never opens the product).
 * One tooltip for the row, anchored at its left edge, so it stays on the card.
 *
 * Dünya Lezzetleri (2026-12-22): its disc has a fine champagne-gold frame and,
 * every few seconds, one soft light passing over it (globals.css .wm-*; none
 * with reduced motion), plus the product's country flag on its corner.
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
  card: { disc: "h-[30px] w-[30px] sm:h-8 sm:w-8", icon: "h-[18px] w-[18px] sm:h-[19px] sm:w-[19px]", gap: "gap-1 sm:gap-1.5", flag: "h-[9px] w-[13.5px] sm:h-[10px] sm:w-[15px]" },
  // the product page's photo
  detail: { disc: "h-9 w-9", icon: "h-5 w-5", gap: "gap-2", flag: "h-[11px] w-[16.5px]" },
  // small photos (cart suggestions)
  small: { disc: "h-7 w-7", icon: "h-[17px] w-[17px]", gap: "gap-1", flag: "h-[8px] w-[12px]" },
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
      <div className={`flex ${s.gap}`}>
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
            className={`relative flex ${s.disc} items-center justify-center rounded-full text-[#6E2230] backdrop-blur-[2px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy ${
              m === "world"
                ? "wm-disc"
                : "bg-cream-light/80 shadow-[0_1px_2px_rgba(60,40,30,0.10)] [@media(hover:hover)]:hover:bg-cream-light"
            }`}
          >
            {m === "world" && <span aria-hidden className="wm-shine" />}
            <MarkIcon mark={m} className={`relative ${s.icon}`} />
            {m === "world" && country && (
              <span aria-hidden className="absolute -bottom-[3px] -right-[5px] rounded-[2px] shadow-[0_1px_2px_rgba(60,40,30,0.18)]">
                <CountryFlag country={country} className={`block ${s.flag}`} />
              </span>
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
