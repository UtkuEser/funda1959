import type { WorldCountry } from "@/lib/catalog/world-flavours";

/*
 * Country flags for Dünya Lezzetleri — one drawing style for all eight: a 3:2
 * field with softly rounded corners and a hairline edge (so white stripes
 * stay visible on cream), simplified only where a detail would vanish at
 * small sizes (Argentina's sun is a plain disc, Iran's emblem a small mark).
 * Decorative by default; pass `title` when the flag is the only label.
 */

const FIELD: Record<WorldCountry, React.ReactNode> = {
  de: (
    <>
      <rect width="30" height="6.67" fill="#1A1A1A" />
      <rect y="6.67" width="30" height="6.67" fill="#DD0000" />
      <rect y="13.33" width="30" height="6.67" fill="#FFCE00" />
    </>
  ),
  fr: (
    <>
      <rect width="10" height="20" fill="#0055A4" />
      <rect x="10" width="10" height="20" fill="#FFFFFF" />
      <rect x="20" width="10" height="20" fill="#EF4135" />
    </>
  ),
  at: (
    <>
      <rect width="30" height="20" fill="#ED2939" />
      <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
    </>
  ),
  ch: (
    <>
      <rect width="30" height="20" fill="#DA291C" />
      <rect x="13" y="4" width="4" height="12" fill="#FFFFFF" />
      <rect x="9" y="8" width="12" height="4" fill="#FFFFFF" />
    </>
  ),
  id: (
    <>
      <rect width="30" height="10" fill="#CE1126" />
      <rect y="10" width="30" height="10" fill="#FFFFFF" />
    </>
  ),
  ar: (
    <>
      <rect width="30" height="20" fill="#74ACDF" />
      <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
      <circle cx="15" cy="10" r="2.3" fill="#F6B40E" stroke="#85340A" strokeWidth="0.35" />
    </>
  ),
  it: (
    <>
      <rect width="10" height="20" fill="#008C45" />
      <rect x="10" width="10" height="20" fill="#FFFFFF" />
      <rect x="20" width="10" height="20" fill="#CD212A" />
    </>
  ),
  ir: (
    <>
      <rect width="30" height="6.67" fill="#239F40" />
      <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
      <rect y="13.33" width="30" height="6.67" fill="#DA0000" />
      <path d="M15 7.6c-.9.8-1.4 1.6-1.4 2.5 0 1 .6 1.8 1.4 2.3.8-.5 1.4-1.3 1.4-2.3 0-.9-.5-1.7-1.4-2.5z" fill="#DA0000" />
    </>
  ),
};

export function CountryFlag({
  country,
  className = "h-3 w-[18px]",
  title,
}: {
  country: WorldCountry;
  className?: string;
  /** accessible name — leave out when the country's name is written next to it */
  title?: string;
}) {
  const id = `flag-clip-${country}`;
  return (
    <svg
      viewBox="0 0 30 20"
      className={`shrink-0 ${className}`}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <clipPath id={id}>
          <rect width="30" height="20" rx="2.6" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>{FIELD[country]}</g>
      <rect x="0.35" y="0.35" width="29.3" height="19.3" rx="2.4" fill="none" stroke="rgb(60 40 30 / 0.22)" strokeWidth="0.7" />
    </svg>
  );
}
