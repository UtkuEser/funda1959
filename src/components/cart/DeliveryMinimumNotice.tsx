"use client";

import { useDelivery } from "@/lib/delivery/context";
import { markCartForPickup } from "@/lib/cart-fulfillment";
import { formatTL } from "@/lib/cart-utils";
import { MIN_DELIVERY_ORDER_TL, deliveryMinimumShortfall } from "@/lib/order-rules";

/**
 * Delivery minimum in the cart and the quick-order summary (SUPABASE_PLAN.md,
 * D14): 500 TL on products − discount, delivery fee excluded, pickup exempt.
 * Below it the way to checkout is closed for delivery; switching to pickup
 * stays open. The server checks the same rule again (quote + order).
 */
export function useDeliveryMinimum(subtotal: number, discount = 0) {
  const { context, isHydrated, setFulfillmentType, openSelector } = useDelivery();
  // `discount` = the "4 Al 3 Öde" discount of the cart (lib/campaigns); the server
  // checks the same rule on the figure it decides itself
  const shortfall = isHydrated ? deliveryMinimumShortfall(context.fulfillmentType, subtotal, discount) : 0;
  const switchToPickup = () => {
    markCartForPickup();
    setFulfillmentType("pickup");
    if (!context.branchId) openSelector("cart");
  };
  return { shortfall, blocked: shortfall > 0, switchToPickup };
}

/**
 * The delivery minimum as a thin progress bar (2026-12-20): "Minimum sipariş
 * tutarına ulaşmak için 120 TL daha ürün ekleyin." Products only — the
 * delivery fee never counts (the server rule, `deliveryMinimumShortfall`).
 * Nothing shows once the minimum is reached, or for pickup (shortfall 0).
 */
export function MinimumProgress({
  sub,
  shortfall,
  onPickup,
  className = "",
}: {
  sub: number;
  shortfall: number;
  onPickup: () => void;
  className?: string;
}) {
  if (shortfall <= 0) return null;
  const reached = Math.max(0, MIN_DELIVERY_ORDER_TL - shortfall);
  const pct = Math.min(100, Math.max(0, Math.round((reached / MIN_DELIVERY_ORDER_TL) * 100)));
  return (
    <div role="status" className={`rounded-lg bg-cream px-3.5 py-3 ${className}`}>
      <p className="font-sans text-[12.5px] leading-relaxed text-warm-brown" aria-live="polite">
        Minimum sipariş tutarına ulaşmak için <span className="font-semibold text-burgundy">{formatTL(shortfall)}</span> daha ürün ekleyin.
      </p>
      <div
        role="progressbar"
        aria-label={`Adrese teslim minimum sipariş tutarı ${formatTL(MIN_DELIVERY_ORDER_TL)}`}
        aria-valuemin={0}
        aria-valuemax={MIN_DELIVERY_ORDER_TL}
        aria-valuenow={Math.min(sub, MIN_DELIVERY_ORDER_TL)}
        className="mt-2 h-[3px] overflow-hidden rounded-full bg-sand-light"
      >
        <div className="h-full rounded-full bg-burgundy transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 font-sans text-[11.5px] text-taupe">
        Adrese teslimde minimum {formatTL(MIN_DELIVERY_ORDER_TL)}; teslimat ücreti bu tutara dahil değildir.
      </p>
      <button
        type="button"
        onClick={onPickup}
        className="mt-1.5 font-sans text-[12px] font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2 hover:decoration-burgundy"
      >
        Mağazadan teslim al (minimum tutar yok)
      </button>
    </div>
  );
}

/** The cart and quick-order summary: the same bar, with the page's spacing. */
export function DeliveryMinimumNotice({ shortfall, onPickup, sub }: { shortfall: number; onPickup: () => void; sub?: number }) {
  return <MinimumProgress sub={sub ?? MIN_DELIVERY_ORDER_TL - shortfall} shortfall={shortfall} onPickup={onPickup} className="mt-4" />;
}
