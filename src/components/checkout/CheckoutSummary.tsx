"use client";

import type { ReactNode } from "react";
import type { CartItem } from "@/lib/cart";
import { formatTL, subtotal } from "@/lib/cart-utils";
import { feeAmount, type DeliveryFeeView } from "@/lib/delivery/use-delivery-fee";
import { roundMoney } from "@/lib/order-rules";
import { cartFourForThree } from "@/lib/campaigns/cart-offer";
import { OrderTotals } from "@/components/cart/OrderTotals";
import type { CartPriceStatus } from "@/lib/pricing/use-cart-prices";

function Lines({ items }: { items: CartItem[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.id} className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-sans text-[13px] font-medium text-espresso">{item.productName}</p>
            {item.variantLabel && <p className="font-sans text-[12px] text-taupe">{item.variantLabel}</p>}
            {item.customization.cardMessage && (
              <p className="whitespace-pre-line break-words font-sans text-[12px] text-taupe">
                Kart mesajı: &ldquo;{item.customization.cardMessage}&rdquo;
              </p>
            )}
          </div>
          <span className="shrink-0 font-sans text-[13px] text-espresso">
            {item.quantity} × {formatTL(item.unitPrice)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Desktop: the order summary on the right, with the page's actions under it. */
export function CheckoutSummary({
  items,
  fee,
  pointsRedeemed = 0,
  pointsControl = null,
  prices,
  children,
}: {
  items: CartItem[];
  /** the server's fee for the address / pickup of this page */
  fee: DeliveryFeeView;
  /** Funda Puan chosen for this order (only while points are on) */
  pointsRedeemed?: number;
  /** the points control — rendered only while points are on (D41) */
  pointsControl?: ReactNode;
  /** the page's price check (useCartPriceSync, D5); the server prices the order again itself */
  prices: CartPriceStatus;
  /** "Siparişi Tamamla" and its notes */
  children: ReactNode;
}) {
  const count = items.reduce((n, i) => n + i.quantity, 0);
  const discount = cartFourForThree(items).discount;
  return (
    <div className="rounded-lg border border-sand-light bg-cream-light p-5 md:p-6">
      <h2 className="font-serif text-[20px] font-semibold text-burgundy">Sipariş Özeti</h2>
      <p className="mt-1 font-sans text-[12px] text-taupe">{count} ürün</p>
      <div className="mt-4">
        <Lines items={items} />
      </div>
      <div className="my-4 border-t border-sand-light" />
      {pointsControl && <div className="mb-4">{pointsControl}</div>}
      <OrderTotals subtotal={subtotal(items)} discount={discount} fee={fee} pricesUnverified={prices === "failed"} pointsRedeemed={pointsRedeemed} />
      <div className="mt-5">{children}</div>
      <p className="mt-4 font-sans text-[12px] leading-relaxed text-taupe">Günlük üretim · özenli paketleme</p>
    </div>
  );
}

/**
 * Phones: the summary as one line (count + total) that opens to the lines
 * and amounts; `totalsOnly` is the amounts block before the button.
 */
export function MobileSummary({
  items,
  fee,
  pointsRedeemed = 0,
  totalsOnly = false,
  className = "",
}: {
  items: CartItem[];
  fee: DeliveryFeeView;
  pointsRedeemed?: number;
  totalsOnly?: boolean;
  className?: string;
}) {
  const sub = subtotal(items);
  const discount = cartFourForThree(items).discount;
  const amount = feeAmount(fee);
  const total = amount === null ? null : roundMoney(sub - discount - pointsRedeemed + amount);
  const count = items.reduce((n, i) => n + i.quantity, 0);

  if (totalsOnly) {
    return (
      <div className={`rounded-lg border border-sand-light bg-cream-light p-4 ${className}`}>
        <OrderTotals subtotal={sub} discount={discount} fee={fee} compact pointsRedeemed={pointsRedeemed} />
      </div>
    );
  }
  return (
    <details className={`group rounded-lg border border-sand-light bg-cream-light ${className}`}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-sans text-[14px] font-semibold text-espresso">
          Sipariş Özeti <span className="font-normal text-taupe">· {count} ürün</span>
        </span>
        <span className="flex items-center gap-2 font-sans text-[15px] font-semibold text-burgundy">
          {total === null ? "—" : formatTL(total)}
          <svg aria-hidden className="h-4 w-4 transition-transform group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </summary>
      <div className="border-t border-sand-light px-4 pb-4 pt-3">
        <Lines items={items} />
        <div className="my-3 border-t border-sand-light" />
        <OrderTotals subtotal={sub} discount={discount} fee={fee} compact pointsRedeemed={pointsRedeemed} />
      </div>
    </details>
  );
}
