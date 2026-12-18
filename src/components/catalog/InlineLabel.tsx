/** The premium label beside text (small rows: search, suggestions) — the card label's quieter sibling. */
export function InlineLabel({ label }: { label: string }) {
  return (
    <span className="min-w-0 truncate rounded-[3px] border border-burgundy/20 bg-cream-light px-1.5 py-px font-sans text-[10px] font-medium leading-[1.35] tracking-[0.02em] text-burgundy">
      {label}
    </span>
  );
}
