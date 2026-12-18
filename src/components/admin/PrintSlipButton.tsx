"use client";

/**
 * Prints one of the order's slips. The slips are already on the page
 * (`.fnd-slip`, hidden on screen); `data-print-slip` on <html> tells the print
 * stylesheet (globals.css) which one to show, so nothing else is printed.
 */
export function PrintSlipButton({ kind, children }: { kind: "hazirlik" | "teslimat"; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => {
        const root = document.documentElement;
        root.dataset.printSlip = kind;
        const done = () => {
          delete root.dataset.printSlip;
          window.removeEventListener("afterprint", done);
        };
        window.addEventListener("afterprint", done);
        window.print();
      }}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 text-[12.5px] font-semibold text-neutral-900 hover:border-neutral-500"
    >
      <svg aria-hidden className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M7 8V4h10v4M7 17H5a1 1 0 01-1-1v-6a2 2 0 012-2h12a2 2 0 012 2v6a1 1 0 01-1 1h-2M7 14h10v6H7z" />
      </svg>
      {children}
    </button>
  );
}
