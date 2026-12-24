"use client";

import { useEffect, useState } from "react";
import { formatTL } from "@/lib/cart-utils";

export const MAX_QTY = 20;

/**
 * The product page's one purchase row: quantity, total, "Sepete Ekle"
 * (2026-12-24). It is a single element on every screen, so two buttons can
 * never show at once — `position: sticky` moves it, no second copy exists:
 *
 *  - desktop: it stands in its own place under the delivery box. While that
 *    place is below the window it keeps to the bottom edge of the product
 *    column; once scrolled past, it keeps under the header. No line, no
 *    shadow: its background fades out above and below (the fade is hidden
 *    behind the window's edge and the header while it is held there).
 *  - phones and tablets: the last item of the product section, held at the
 *    bottom of the window from the first moment. It comes to rest where the
 *    section ends, so nothing stays covered under it.
 *
 * It only shows and changes the page's own state; adding runs through the
 * same cart flow as every other "Sepete Ekle" (ProductDetail → requestAdd).
 */
export function PurchaseBar({
  qty,
  onQty,
  total,
  caption,
  label,
  shortLabel = label,
  onPress,
  busy = false,
  disabled = false,
  error,
}: {
  qty: number;
  onQty: (qty: number) => void;
  total: number;
  /** above the total on phones: the chosen size */
  caption?: string | null;
  label: string;
  /** phones: the same in one or two words */
  shortLabel?: string;
  onPress: () => void;
  /** the press is being checked — the button keeps the focus, a second press does nothing */
  busy?: boolean;
  /** nothing to order here (the delivery box says why) */
  disabled?: boolean;
  error?: string | null;
}) {
  const typing = useKeyboardOpen();
  const step =
    "flex h-full w-8 items-center justify-center font-sans text-[18px] leading-none text-burgundy transition-colors hover:bg-cream disabled:cursor-default disabled:text-taupe/45 disabled:hover:bg-transparent min-[360px]:w-9 min-[375px]:w-10 lg:w-11";
  return (
    <div
      data-sticky-cta
      className={`sticky bottom-0 z-20 order-last -mx-5 mt-[var(--gap)] border-t border-sand-light bg-cream-light/95 px-5 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur sm:-mx-8 sm:px-8 lg:-bottom-3 lg:top-[71px] lg:z-10 lg:order-none lg:mx-0 lg:mt-0 lg:border-0 lg:bg-transparent lg:bg-[linear-gradient(to_bottom,transparent,var(--color-cream-light)_6px,var(--color-cream-light)_calc(100%_-_12px),transparent)] lg:px-0 lg:pb-[22px] lg:pt-4 lg:backdrop-blur-none xl:top-[79px] ${
        typing ? "max-lg:invisible" : ""
      }`}
    >
      {error && (
        <p role="alert" className="mb-2 font-sans text-[13px] leading-snug text-chocolate-light">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2 min-[360px]:gap-2.5 sm:gap-4">
        <div className="min-w-0 flex-1 lg:order-2 lg:min-w-[5.25rem] lg:flex-none">
          <p className="truncate font-sans text-[11.5px] leading-4 text-warm-brown">
            <span className="lg:hidden">{caption || "Toplam"}</span>
            <span className="max-lg:hidden">Toplam</span>
          </p>
          <p aria-live="polite" className="truncate font-sans text-[17px] font-semibold leading-snug tabular-nums text-burgundy lg:text-[19px]">
            {formatTL(total)}
          </p>
        </div>

        <div role="group" aria-label="Adet" className="flex h-11 shrink-0 items-center overflow-hidden rounded-md border border-sand lg:order-1 lg:h-12">
          <button type="button" aria-label="Azalt" disabled={qty <= 1} onClick={() => onQty(Math.max(1, qty - 1))} className={step}>
            −
          </button>
          <span aria-live="polite" className="w-5 text-center font-sans text-[14.5px] font-semibold tabular-nums text-espresso min-[360px]:w-6 lg:w-8">
            {qty}
          </span>
          <button type="button" aria-label="Artır" disabled={qty >= MAX_QTY} onClick={() => onQty(Math.min(MAX_QTY, qty + 1))} className={step}>
            +
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!busy) onPress();
          }}
          disabled={disabled}
          aria-disabled={busy || undefined}
          className={`h-11 min-w-[102px] shrink-0 whitespace-nowrap rounded-md px-2.5 font-sans text-[14.5px] font-semibold tracking-[0.01em] text-cream-light transition-colors duration-150 min-[360px]:min-w-[116px] min-[360px]:px-3.5 lg:order-3 lg:h-12 lg:min-w-0 lg:flex-1 lg:text-[15.5px] ${
            disabled ? "cursor-not-allowed bg-burgundy/35" : busy ? "cursor-progress bg-burgundy/70" : "bg-burgundy hover:bg-chocolate-light"
          }`}
        >
          {shortLabel === label ? (
            label
          ) : (
            <>
              <span className="lg:hidden">{shortLabel}</span>
              <span className="max-lg:hidden">{label}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

/**
 * True while the phone's keyboard is up: a text field has the focus and the
 * visible area shrank with it. The row then steps aside, so it never sits on
 * the keyboard or on the field being written in.
 */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const height = () => view.height * view.scale;
    let full = height();
    const check = () => {
      const el = document.activeElement;
      const writing = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === "text");
      if (!writing) full = height();
      setOpen(writing && height() < full - 120);
    };
    view.addEventListener("resize", check);
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", check);
    return () => {
      view.removeEventListener("resize", check);
      document.removeEventListener("focusin", check);
      document.removeEventListener("focusout", check);
    };
  }, []);
  return open;
}
