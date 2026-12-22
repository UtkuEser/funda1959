import { useId } from "react";
import type { WorldCountry } from "@/lib/catalog/world-flavours";

/*
 * Dünya Lezzetleri ribbon (2026-12-22, the brief's design 03): a burgundy
 * (#6E2230) bookmark ribbon with a thin champagne-gold frame, a gold globe in
 * its upper part, the product's country flag across its lower part and the
 * V-cut at its end; a soft shadow and, every few seconds, one gentle light
 * passing over it (globals.css .wr-sweep — none with reduced motion).
 *
 * Drawn in SVG (never cut from the reference image): 40 × 58 units. The flag
 * band follows the reference: horizontal stripes share the part above the
 * V-cut equally (all of them visible in the middle), the last one runs on
 * into the ribbon's tails; vertical stripes run the full band; an emblem
 * (Swiss cross, Argentina's sun, Iran's emblem) sits in the middle of the
 * visible part, so the cut never hides it. Colours as CountryFlag.
 */

/** the ribbon's outline: rounded top corners, the V-cut at the bottom */
const OUTLINE = "M3.2 0H36.8A3.2 3.2 0 0 1 40 3.2V58L20 49.5L0 58V3.2A3.2 3.2 0 0 1 3.2 0Z";
/** where the flag band starts (the V-cut runs into it, as in the reference) */
const BAND_TOP = 33;
/** the V-cut's tip: the band is whole above it */
const CUT_TIP = 49.5;

/** horizontal stripes over the band: equal shares of the part above the cut, the last to the bottom */
function stripes(colors: string[]) {
  const v = (CUT_TIP - BAND_TOP) / colors.length;
  return colors.map((c, i) => (
    <rect key={i} x="0" y={BAND_TOP + i * v} width="40" height={i === colors.length - 1 ? 58 : v + 0.2} fill={c} />
  ));
}

/** vertical stripes over the whole band */
function columns(colors: string[]) {
  const w = 40 / colors.length;
  return colors.map((c, i) => <rect key={i} x={i * w} y={BAND_TOP} width={w + 0.2} height={58 - BAND_TOP} fill={c} />);
}

/** the middle of the visible band, where an emblem goes */
const MID_Y = (BAND_TOP + CUT_TIP) / 2;

function FlagBand({ country }: { country: WorldCountry }) {
  switch (country) {
    case "de":
      return <>{stripes(["#1A1A1A", "#DD0000", "#FFCE00"])}</>;
    case "at":
      return <>{stripes(["#ED2939", "#FFFFFF", "#ED2939"])}</>;
    case "id":
      return <>{stripes(["#CE1126", "#FFFFFF"])}</>;
    case "fr":
      return <>{columns(["#0055A4", "#FFFFFF", "#EF4135"])}</>;
    case "it":
      return <>{columns(["#008C45", "#FFFFFF", "#CD212A"])}</>;
    case "ch": {
      // red field, the white cross (arms a little longer than wide) in the middle
      const len = 11;
      const arm = 3.4;
      return (
        <>
          <rect x="0" y={BAND_TOP} width="40" height={58 - BAND_TOP} fill="#DA291C" />
          <rect x={20 - arm / 2} y={MID_Y - len / 2} width={arm} height={len} fill="#FFFFFF" />
          <rect x={20 - len / 2} y={MID_Y - arm / 2} width={len} height={arm} fill="#FFFFFF" />
        </>
      );
    }
    case "ar":
      return (
        <>
          {stripes(["#74ACDF", "#FFFFFF", "#74ACDF"])}
          <circle cx="20" cy={MID_Y} r="2.1" fill="#F6B40E" stroke="#85340A" strokeWidth="0.35" />
        </>
      );
    case "ir":
      return (
        <>
          {stripes(["#239F40", "#FFFFFF", "#DA0000"])}
          <path
            d={`M20 ${MID_Y - 2.3}c-1 .9-1.55 1.75-1.55 2.75 0 1.1.65 1.95 1.55 2.5.9-.55 1.55-1.4 1.55-2.5 0-1-.55-1.85-1.55-2.75z`}
            fill="#DA0000"
          />
        </>
      );
  }
}

export function WorldRibbon({ country, className = "h-[43px] w-[30px]" }: { country: WorldCountry | null; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const clip = `wr-clip-${uid}`;
  const gold = `wr-gold-${uid}`;
  const body = `wr-body-${uid}`;
  const sheen = `wr-sheen-${uid}`;
  return (
    <svg aria-hidden viewBox="0 0 40 58" className={`wr-ribbon overflow-visible ${className}`}>
      <defs>
        <clipPath id={clip}>
          <path d={OUTLINE} />
        </clipPath>
        {/* champagne gold: light at the top-left, deeper at the bottom-right */}
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F3DFAE" />
          <stop offset="0.45" stopColor="#D4B06A" />
          <stop offset="1" stopColor="#A9823F" />
        </linearGradient>
        {/* the burgundy, a touch lighter at the top so it reads as fabric, not a flat block */}
        <linearGradient id={body} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7A2836" />
          <stop offset="1" stopColor="#6E2230" />
        </linearGradient>
        <linearGradient id={sheen} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFF8E8" stopOpacity="0" />
          <stop offset="0.5" stopColor="#FFF8E8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#FFF8E8" stopOpacity="0" />
        </linearGradient>
      </defs>

      <g clipPath={`url(#${clip})`}>
        <rect width="40" height="58" fill={`url(#${body})`} />
        {country && <FlagBand country={country} />}
        {/* a hairline of gold where the flag begins */}
        {country && <path d={`M0 ${BAND_TOP}H40`} stroke={`url(#${gold})`} strokeWidth="0.6" opacity="0.7" />}
        {/* the light passing over (moved by CSS) */}
        <rect className="wr-sweep" x="-14" y="-4" width="12" height="66" fill={`url(#${sheen})`} />
      </g>

      {/* gold globe */}
      <g fill="none" stroke={`url(#${gold})`} strokeWidth="1.35" strokeLinecap="round">
        <circle cx="20" cy="16.5" r="10" />
        <ellipse cx="20" cy="16.5" rx="4.6" ry="10" />
        <path d="M10 16.5H30M11.4 11.4H28.6M11.4 21.6H28.6" />
      </g>

      {/* thin champagne-gold frame */}
      <path d={OUTLINE} fill="none" stroke={`url(#${gold})`} strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}
