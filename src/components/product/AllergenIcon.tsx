import { ALLERGEN_BY_ID } from "@/lib/catalog/allergens";

/**
 * Allergen icons — drawn for Funda 1959: one 24-unit grid, one 1.4 stroke,
 * round ends, no fills (the SO₂ letters excepted), so every icon has the same
 * weight. The colour comes from the registry (`lib/catalog/allergens.ts`): a
 * light tint behind, its dark partner for the line. An allergen added later
 * without a drawing shows its initial in the same circle.
 */

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const GRAIN_L = (y: number) => `M11.55 ${y + 1.2}c-2.05-.1-3.35-1.3-3.55-3.2 2 .1 3.35 1.25 3.55 3.2z`;
const GRAIN_R = (y: number) => `M12.45 ${y + 1.2}c2.05-.1 3.35-1.3 3.55-3.2-2 .1-3.35 1.25-3.55 3.2z`;

const SEED = "M0-3.3c1.35 1.15 1.95 2.45 1.95 3.65 0 1.1-.88 1.95-1.95 1.95S-1.95 1.45-1.95.35C-1.95-.85-1.35-2.15 0-3.3z";

const DRAWINGS: Record<string, React.ReactNode> = {
  gluten: (
    <g {...STROKE}>
      <path d="M12 21V7.6" />
      <path d="M12 7.6c-1.1-1-1.2-2.6 0-4.2 1.2 1.6 1.1 3.2 0 4.2z" />
      {[8.6, 12.1, 15.6].map((y) => (
        <g key={y}>
          <path d={GRAIN_L(y)} />
          <path d={GRAIN_R(y)} />
        </g>
      ))}
    </g>
  ),
  milk: (
    <g {...STROKE}>
      <rect x="9.6" y="2.9" width="4.8" height="2" rx=".6" />
      <path d="M10.1 4.9v1.9c0 .7-.3 1.3-.8 1.8l-.9.9c-.5.5-.8 1.2-.8 1.9v7.5c0 1.15.95 2.1 2.1 2.1h4.6c1.15 0 2.1-.95 2.1-2.1v-7.5c0-.7-.3-1.4-.8-1.9l-.9-.9c-.5-.5-.8-1.1-.8-1.8V4.9" />
      <path d="M7.6 13.4c1.45.75 2.95.75 4.4 0s2.95-.75 4.4 0" />
    </g>
  ),
  egg: (
    <g {...STROKE}>
      <path d="M12 3.4c-3.35 0-6 5.2-6 9.45 0 3.7 2.7 6.65 6 6.65s6-2.95 6-6.65C18 8.6 15.35 3.4 12 3.4z" transform="translate(0 .6)" />
      <path d="M9.3 11.6c.25-1.5.95-2.85 1.85-3.75" />
    </g>
  ),
  tree_nuts: (
    <g {...STROKE}>
      <path d="M12 7.4c0-1.5.55-2.75 1.7-3.65" />
      <path d="M5.9 12.7c.6-3.15 3.05-5.3 6.1-5.3s5.5 2.15 6.1 5.3c-1.8.75-3.85 1.1-6.1 1.1s-4.3-.35-6.1-1.1z" />
      <path d="M7.1 13.5c.25 3.9 2.3 6.9 4.9 6.9s4.65-3 4.9-6.9" />
      <path d="M10 16.4c.35 1.05.9 1.85 1.6 2.3" />
    </g>
  ),
  peanut: (
    <g {...STROKE}>
      <path d="M12 3.4c-2.25 0-3.9 1.75-3.9 3.95 0 1.3.55 2.3 1.15 3.15.55.8.55 1.8 0 2.6-.6.85-1.15 1.85-1.15 3.15 0 2.2 1.65 3.95 3.9 3.95s3.9-1.75 3.9-3.95c0-1.3-.55-2.3-1.15-3.15-.55-.8-.55-1.8 0-2.6.6-.85 1.15-1.85 1.15-3.15 0-2.2-1.65-3.95-3.9-3.95z" />
      <path d="M10.6 6.7h.01M13.3 8.1h.01M11.6 9.6h.01M10.7 15.3h.01M13.3 16.4h.01M12.1 18.1h.01" strokeWidth={1.6} />
    </g>
  ),
  soy: (
    <g {...STROKE} transform="rotate(-38 12 12)">
      <rect x="3.6" y="8.75" width="16.8" height="6.5" rx="3.25" />
      <circle cx="8.1" cy="12" r="1.65" />
      <circle cx="12" cy="12" r="1.65" />
      <circle cx="15.9" cy="12" r="1.65" />
      <path d="M20.4 12h1.3" />
    </g>
  ),
  sesame: (
    <g {...STROKE}>
      <path d={SEED} transform="translate(8.4 9.4) rotate(-28)" />
      <path d={SEED} transform="translate(15.4 8.6) rotate(22)" />
      <path d={SEED} transform="translate(11.9 15.9) rotate(-4)" />
    </g>
  ),
  sulphites: (
    <text
      x="12"
      y="15.1"
      textAnchor="middle"
      fill="currentColor"
      fontFamily="var(--font-inter), Inter, system-ui, sans-serif"
      fontSize="8.4"
      fontWeight={500}
      letterSpacing="-.15"
    >
      SO
      <tspan fontSize="5.4" dy="1.5">
        2
      </tspan>
    </text>
  ),
};

export function AllergenIcon({ id, size = 36, muted = false }: { id: string; size?: number; muted?: boolean }) {
  const def = ALLERGEN_BY_ID.get(id);
  const bg = def?.bg ?? "#ECE5DA";
  const fg = def?.fg ?? "#5B4B3E";
  const drawing = DRAWINGS[id];
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full"
      style={{
        width: size,
        height: size,
        // "may contain" — the same icon, lighter, inside a fine dashed ring
        background: muted ? `${bg}8c` : bg,
        color: fg,
        border: muted ? `1px dashed ${fg}80` : `1px solid ${fg}1f`,
      }}
    >
      <svg viewBox="0 0 24 24" width={Math.round(size * 0.62)} height={Math.round(size * 0.62)} focusable="false">
        {drawing ?? (
          <text x="12" y="16" textAnchor="middle" fill="currentColor" fontFamily="var(--font-inter), Inter, system-ui, sans-serif" fontSize="11" fontWeight={500}>
            {(def?.label ?? id).charAt(0).toLocaleUpperCase("tr")}
          </text>
        )}
      </svg>
    </span>
  );
}
