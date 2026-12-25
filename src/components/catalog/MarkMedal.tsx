import { useId } from "react";
import type { TagMark } from "@/lib/catalog/tags";

/*
 * Şefin İmza Lezzeti and Çok Satanlar marks (2026-12-22): a seal with a scalloped
 * edge, in the family of the Dünya Lezzetleri ribbon (WorldRibbon). The same
 * champagne gold for the thin frame, the same soft shadow and, every 4.5 s,
 * one gentle light passing over it (globals.css .pm-sweep). With reduced
 * motion there is no light and no twinkle.
 *
 * - chef: a burgundy field with a gold chef's hat. The hat has its puffs,
 *   creases, pleats and band drawn in, with small sparkles beside it.
 * - bestseller: a dark red field with a filled flame that runs from orange
 *   to gold, a light core, a soft glow behind and a small spark.
 *
 * Drawn in SVG on 48 × 48 units: the edge is 20 lobes around a 20.4-unit
 * circle, inside it a gold ring of beads and a thin gold ring. The glyph
 * takes about 29 units, so on a 38 px card mark it is about 23 px, a quarter
 * larger than the old 18 px line icon.
 */

export type MedalMark = Exclude<TagMark, "world">;

const C = 24;

/** the scalloped edge: n arcs bulging out between points on a circle of radius rb */
function scallop(n: number, rb: number, k: number): string {
  const pt = (i: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return `${(C + rb * Math.cos(a)).toFixed(3)} ${(C + rb * Math.sin(a)).toFixed(3)}`;
  };
  const r = (rb * Math.sin(Math.PI / n) * k).toFixed(3);
  let d = `M${pt(0)}`;
  for (let i = 1; i <= n; i++) d += `A${r} ${r} 0 0 1 ${pt(i % n)}`;
  return `${d}Z`;
}

const EDGE = scallop(20, 20.4, 1.12);

/** a four-pointed sparkle */
const star = (x: number, y: number, r: number) =>
  `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`;

const FIELD: Record<MedalMark, [string, string, string]> = {
  chef: ["#8C3444", "#722434", "#5C1A26"], // burgundy, the ribbon's #6E2230 in the middle
  bestseller: ["#A82424", "#861818", "#691010"], // dark red
};

function ChefHat({ id }: { id: (k: string) => string }) {
  return (
    <>
      <g transform="translate(24 25) scale(1.06) translate(-24 -22.6)">
        <g fill={`url(#${id("hat")})`}>
          <circle cx="15.6" cy="21.2" r="5.6" />
          <circle cx="24" cy="16.8" r="7.2" />
          <circle cx="32.4" cy="21.2" r="5.6" />
          <path d="M17.2 22.4H30.8L29.8 31.4H18.2Z" />
          <rect x="17.6" y="31" width="12.8" height="4.6" rx="1.1" />
        </g>
        {/* the creases between the puffs, the shade under them, the pleats, the band */}
        <g fill="none" stroke="#8E6A2C" strokeWidth="0.65" strokeLinecap="round">
          <path d="M19.3 17.6c1 1.6 1.3 3.6 1 5.6" />
          <path d="M28.7 17.6c-1 1.6-1.3 3.6-1 5.6" />
          <path d="M17.6 24.2c2.1.8 4.3 1.2 6.4 1.2s4.3-.4 6.4-1.2" opacity="0.55" />
          <path d="M21.2 26.2l.25 4.4M24 26v4.6M26.8 26.2l-.25 4.4" />
          <path d="M17.9 31.3H30.1" strokeWidth="0.75" />
        </g>
        {/* light on the puffs */}
        <g fill="none" stroke="#FFF8E4" strokeLinecap="round">
          <path d="M19.4 13.4a7 7 0 0 1 4.6-3.6" strokeWidth="0.9" opacity="0.85" />
          <path d="M11.2 19.6a5.4 5.4 0 0 1 2.2-3" strokeWidth="0.7" opacity="0.7" />
        </g>
      </g>
      <g fill="#FCEFC8">
        <path className="pm-spark" d={star(35.2, 12.6, 2.5)} />
        <path className="pm-spark" d={star(12.4, 12.8, 1.6)} />
        <path className="pm-spark" d={star(36.4, 31.2, 1.25)} />
      </g>
    </>
  );
}

function Flame({ id }: { id: (k: string) => string }) {
  return (
    <>
      <circle cx="24" cy="26" r="16" fill={`url(#${id("glow")})`} />
      <g transform="translate(24 24) scale(1.04) translate(-24 -23.8)">
        <path
          fill={`url(#${id("flame")})`}
          d="M24 9.8C24.9 14.4 28.2 17 30.6 20.4C32.4 23 33.4 25.6 33.4 28.4C33.4 33.6 29.2 37.8 24 37.8C18.8 37.8 14.6 33.6 14.6 28.4C14.6 24.6 16.4 21.6 18.6 19.4C18.7 21.9 19.7 23.8 21.4 24.8C20.6 19.4 21.6 14.2 24 9.8Z"
        />
        <path
          fill={`url(#${id("core")})`}
          d="M24 21.2C24.8 24 27.4 25.6 28.6 27.8C29.2 28.8 29.4 29.8 29.4 30.8C29.4 33.6 27 35.8 24 35.8C21 35.8 18.6 33.6 18.6 30.8C18.6 28.6 19.8 27 21 26C21.2 27.4 21.8 28.4 22.8 28.8C22.4 26.2 22.8 23.4 24 21.2Z"
        />
        <path d="M16.9 26.4c-.6 2.6.1 5.2 2 6.9" fill="none" stroke="#FFE7AE" strokeWidth="0.8" strokeLinecap="round" opacity="0.75" />
      </g>
      <g fill="#FFE2A0">
        <path className="pm-spark pm-late" d={star(34.4, 13.4, 1.9)} />
        <path className="pm-spark pm-late" d={star(13.6, 15, 1.2)} />
      </g>
    </>
  );
}

export function MarkMedal({ mark, className = "h-[38px] w-[38px]" }: { mark: MedalMark; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (k: string) => `pm-${k}-${uid}`;
  const [f0, f1, f2] = FIELD[mark];
  return (
    <svg aria-hidden viewBox="0 0 48 48" className={`pm-medal overflow-visible ${className}`}>
      <defs>
        <clipPath id={id("clip")}>
          <path d={EDGE} />
        </clipPath>
        {/* champagne gold, as the ribbon: light at the top-left, deeper at the bottom-right */}
        <linearGradient id={id("gold")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F3DFAE" />
          <stop offset="0.45" stopColor="#D4B06A" />
          <stop offset="1" stopColor="#A9823F" />
        </linearGradient>
        <radialGradient id={id("field")} cx="0.42" cy="0.36" r="0.7">
          <stop offset="0" stopColor={f0} />
          <stop offset="0.6" stopColor={f1} />
          <stop offset="1" stopColor={f2} />
        </radialGradient>
        <linearGradient id={id("sheen")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FFF8E8" stopOpacity="0" />
          <stop offset="0.5" stopColor="#FFF8E8" stopOpacity="0.6" />
          <stop offset="1" stopColor="#FFF8E8" stopOpacity="0" />
        </linearGradient>
        {mark === "chef" ? (
          <linearGradient id={id("hat")} gradientUnits="userSpaceOnUse" x1="14" y1="9" x2="32" y2="37">
            <stop offset="0" stopColor="#FBEBC0" />
            <stop offset="0.5" stopColor="#E2C07A" />
            <stop offset="1" stopColor="#B88F45" />
          </linearGradient>
        ) : (
          <>
            <linearGradient id={id("flame")} gradientUnits="userSpaceOnUse" x1="0" y1="9.8" x2="0" y2="37.8">
              <stop offset="0" stopColor="#FF6A14" />
              <stop offset="0.55" stopColor="#FF9A2E" />
              <stop offset="1" stopColor="#FFC94F" />
            </linearGradient>
            <linearGradient id={id("core")} gradientUnits="userSpaceOnUse" x1="0" y1="21" x2="0" y2="36">
              <stop offset="0" stopColor="#FFD15E" />
              <stop offset="1" stopColor="#FFF4D2" />
            </linearGradient>
            <radialGradient id={id("glow")} cx="0.5" cy="0.62" r="0.5">
              <stop offset="0" stopColor="#FFB23F" stopOpacity="0.6" />
              <stop offset="0.55" stopColor="#FF8A1F" stopOpacity="0.2" />
              <stop offset="1" stopColor="#FF8A1F" stopOpacity="0" />
            </radialGradient>
          </>
        )}
      </defs>

      <path d={EDGE} fill={`url(#${id("field")})`} />
      <g clipPath={`url(#${id("clip")})`}>{mark === "chef" ? <ChefHat id={id} /> : <Flame id={id} />}</g>

      {/* the rings: thin gold, beads, and the frame along the scalloped edge */}
      <circle cx={C} cy={C} r="18.3" fill="none" stroke={`url(#${id("gold")})`} strokeWidth="0.75" />
      <circle cx={C} cy={C} r="19.35" fill="none" stroke={`url(#${id("gold")})`} strokeWidth="0.7" strokeLinecap="round" strokeDasharray="0.01 1.9" />
      <path d={EDGE} fill="none" stroke={`url(#${id("gold")})`} strokeWidth="1.15" strokeLinejoin="round" />

      {/* the light passing over everything (moved by CSS) */}
      <g clipPath={`url(#${id("clip")})`}>
        <rect className={`pm-sweep ${mark === "bestseller" ? "pm-late" : ""}`} x="-14" y="-4" width="12" height="56" fill={`url(#${id("sheen")})`} />
      </g>
    </svg>
  );
}
