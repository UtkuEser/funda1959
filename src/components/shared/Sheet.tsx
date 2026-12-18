"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A modal panel: a sheet from the bottom on phones; on larger screens a
 * centred dialog (`placement="center"`) or a panel on the right
 * (`placement="right"`, the mini cart). Locks the page scroll while open,
 * closes on Escape and on the backdrop, moves focus in and back out.
 */
export function Sheet({
  onClose,
  labelledBy,
  placement = "center",
  children,
  panelClassName = "",
}: {
  onClose: () => void;
  labelledBy: string;
  placement?: "center" | "right";
  children: ReactNode;
  panelClassName?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // only the panel the focus is in closes (a dialog opened over it handles its own Escape)
      if (!panel.current?.contains(document.activeElement)) return;
      e.preventDefault();
      close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  const right = placement === "right";
  return (
    <div className={`fixed inset-0 z-50 flex items-end justify-center ${right ? "lg:items-stretch lg:justify-end" : "sm:items-center sm:p-6"}`}>
      <div aria-hidden className="absolute inset-0 bg-espresso/35 animate-[fade-in_180ms_ease-out]" onClick={onClose} />
      <div
        ref={panel}
        data-sheet
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-cream-light shadow-[0_-20px_60px_-20px_rgba(42,35,32,0.35)] outline-none animate-[sheet-in_220ms_ease-out] ${
          right ? "lg:max-h-none lg:w-[440px] lg:rounded-none lg:rounded-l-2xl" : "sm:max-w-[520px] sm:rounded-2xl"
        } ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
}

export function SheetClose({ onClose, label = "Kapat" }: { onClose: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={label}
      className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-warm-brown transition-colors hover:bg-cream hover:text-burgundy"
    >
      <svg aria-hidden className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeWidth={1.7} d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}
