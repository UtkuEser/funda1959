"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { removeItem, updateQuantity, type CartItem } from "@/lib/cart";
import { useCart } from "@/lib/use-cart";
import { formatTL, subtotal } from "@/lib/cart-utils";
import { useDelivery } from "@/lib/delivery/context";
import { useDeliveryFee, feeAmount } from "@/lib/delivery/use-delivery-fee";
import { useCartPriceSync } from "@/lib/pricing/use-cart-prices";
import { cartDeliveryPlan, revalidateCart } from "@/lib/cart-fulfillment";
import { openCartTime } from "@/lib/cart-time";
import { compactSlot, dateSlotText, dayWord } from "@/lib/delivery/labels";
import { MIN_DELIVERY_ORDER_TL, roundMoney } from "@/lib/order-rules";
import { isRetiredSize } from "@/lib/catalog/weight";
import { PRODUCT_PLACEHOLDER_IMAGE } from "@/lib/product-images";
import { Sheet, SheetClose } from "@/components/shared/Sheet";
import { OrderTotals } from "./OrderTotals";
import { CartSuggestions } from "./CartSuggestions";
import { useDeliveryMinimum } from "./DeliveryMinimumNotice";
import { RetiredSizeNotice } from "./RetiredSizeNotice";

const MAX_QTY = 20;

function Line({ item }: { item: CartItem }) {
  const extras = item.customization.extras?.filter(Boolean) ?? [];
  const note = item.customization.note?.trim();
  return (
    <li className="flex gap-3 py-3.5">
      <Link href={`/urunler/${item.slug}`} className="relative h-[68px] w-[68px] shrink-0 overflow-hidden rounded-md bg-cream">
        <Image src={item.image || PRODUCT_PLACEHOLDER_IMAGE} alt={item.productName} fill sizes="68px" className="object-cover" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <Link href={`/urunler/${item.slug}`} className="line-clamp-2 font-sans text-[13.5px] font-semibold leading-snug text-espresso hover:text-burgundy">
            {item.productName}
          </Link>
          <span className="shrink-0 font-sans text-[13.5px] font-semibold tabular-nums text-burgundy">{formatTL(item.unitPrice * item.quantity)}</span>
        </div>
        {item.variantLabel && <p className="font-sans text-[12.5px] text-warm-brown">{item.variantLabel}</p>}
        {extras.length > 0 && <p className="font-sans text-[12px] text-taupe">Ek: {extras.join(", ")}</p>}
        {note && <p className="line-clamp-2 font-sans text-[12px] text-taupe">Not: {note}</p>}
        {item.customization.cardMessage && (
          <p className="line-clamp-2 break-words font-sans text-[12px] text-taupe">Kart mesajı: &ldquo;{item.customization.cardMessage}&rdquo;</p>
        )}
        <div className="mt-2 flex items-center justify-between gap-2">
          {item.quantityEnabled ? (
            <div className="inline-flex items-center rounded-md border border-sand">
              <button
                type="button"
                aria-label={`${item.productName}: adedi azalt`}
                disabled={item.quantity <= 1}
                onClick={() => updateQuantity(item.id, item.quantity - 1)}
                className="flex h-9 w-9 items-center justify-center font-sans text-[16px] leading-none text-espresso hover:text-burgundy disabled:opacity-30"
              >
                −
              </button>
              <span aria-label={`Adet ${item.quantity}`} className="min-w-[2ch] text-center font-sans text-[13px] font-medium tabular-nums text-espresso">
                {item.quantity}
              </span>
              <button
                type="button"
                aria-label={`${item.productName}: adedi artır`}
                disabled={item.quantity >= MAX_QTY}
                onClick={() => updateQuantity(item.id, item.quantity + 1)}
                className="flex h-9 w-9 items-center justify-center font-sans text-[16px] leading-none text-espresso hover:text-burgundy disabled:opacity-30"
              >
                +
              </button>
            </div>
          ) : (
            <span className="font-sans text-[12.5px] text-taupe">{item.quantity} adet</span>
          )}
          <button
            type="button"
            onClick={() => removeItem(item.id)}
            className="inline-flex h-9 items-center gap-1 px-1 font-sans text-[12.5px] font-medium text-taupe transition-colors hover:text-chocolate-light"
          >
            <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 7h14M10 11v6M14 11v6M6 7l1 12a1.5 1.5 0 0 0 1.5 1.4h7a1.5 1.5 0 0 0 1.5-1.4L18 7M9 7V5h6v2" />
            </svg>
            Kaldır
          </button>
        </div>
      </div>
    </li>
  );
}

/** "Minimum sipariş tutarına ulaşmanıza 120 TL kaldı." with a thin bar — delivery only (pickup has no minimum). */
function MinimumProgress({ sub, shortfall, onPickup }: { sub: number; shortfall: number; onPickup: () => void }) {
  const pct = Math.min(100, Math.round((sub / MIN_DELIVERY_ORDER_TL) * 100));
  return (
    <div className="rounded-lg bg-cream px-3.5 py-3">
      <p className="font-sans text-[12.5px] leading-relaxed text-warm-brown" aria-live="polite">
        {shortfall > 0 ? (
          <>
            Minimum sipariş tutarına ulaşmanıza <span className="font-semibold text-burgundy">{formatTL(shortfall)}</span> kaldı.
          </>
        ) : (
          <>Minimum sipariş tutarına ulaştınız.</>
        )}
      </p>
      <div
        role="progressbar"
        aria-label="Minimum sipariş tutarı"
        aria-valuemin={0}
        aria-valuemax={MIN_DELIVERY_ORDER_TL}
        aria-valuenow={Math.min(sub, MIN_DELIVERY_ORDER_TL)}
        className="mt-2 h-[3px] overflow-hidden rounded-full bg-sand-light"
      >
        <div className="h-full rounded-full bg-burgundy transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
      </div>
      {shortfall > 0 && (
        <button
          type="button"
          onClick={onPickup}
          className="mt-2 font-sans text-[12px] font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2 hover:decoration-burgundy"
        >
          Mağazadan teslim al (minimum tutar yok)
        </button>
      )}
    </div>
  );
}

/**
 * The mini cart (2026-12 brief): opened after an add and from the header's
 * cart icon, so the customer stays on the page. A panel on the right on
 * desktop, a sheet from the bottom on phones; the total and the pay button
 * stay in view at the bottom. /sepet still works on its own.
 */
export function MiniCart({ onClose, onChangeTime }: { onClose: () => void; onChangeTime: () => void }) {
  const titleId = useId();
  const items = useCart();
  const { context, isHydrated, isResolved, branch, openSelector } = useDelivery();
  const sub = subtotal(items);
  const fee = useDeliveryFee(context.fulfillmentType, context.district, context.neighborhood, isHydrated);
  const prices = useCartPriceSync(items);
  const minimum = useDeliveryMinimum(sub);
  const retired = items.some((i) => isRetiredSize(i.selectedVariant));
  const plan = cartDeliveryPlan(items);
  const time = openCartTime(items);
  const amount = feeAmount(fee);
  const total = amount === null ? null : roundMoney(sub + amount);
  const count = items.reduce((n, i) => n + i.quantity, 0);

  // the chosen time, checked on the server like /sepet and /checkout (branch stock included):
  // a product the branch set passive after it was added can't go out today — said here too.
  // The time is never changed for the customer; "Değiştir" opens the picker.
  const checkKey =
    isResolved && time
      ? `${JSON.stringify(context)}|${time.date}|${time.slotLabel}|${items.map((i) => `${i.productId}:${i.selectedVariant}:${i.quantity}`).join(",")}`
      : "";
  const [check, setCheck] = useState<{ for: string; message: string | null; earliest: { date: string; label: string } | null } | null>(null);
  useEffect(() => {
    if (!checkKey || !time) return;
    let cancelled = false;
    revalidateCart(context, items).then((r) => {
      if (cancelled) return;
      // no branch in the answer = the check itself failed — no warning built on that
      const fits = !r.availability.branchId || (r.status !== "unavailable" && r.availability.available && r.availability.requestedDate === time.date);
      setCheck({
        for: checkKey,
        message: fits ? null : (r.message ?? "Seçtiğiniz teslimat günü veya saati artık uygun değil; lütfen yeni bir zaman seçin."),
        earliest: r.availability.earliestAvailableSlot ? { date: r.availability.earliestAvailableSlot.date, label: r.availability.earliestAvailableSlot.label } : null,
      });
    });
    return () => {
      cancelled = true;
    };
    // checkKey encodes the place, the time and the lines
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkKey]);
  const timeIssue = check && check.for === checkKey && check.message ? check : null;

  const blocked = minimum.blocked || retired || !time || Boolean(timeIssue);

  const place =
    context.fulfillmentType === "pickup"
      ? `Mağazadan Teslim${branch ? ` · ${branch.shortName}` : ""}`
      : `Adrese Teslim${context.district ? ` · ${context.district}, ${context.neighborhood}` : ""}`;

  return (
    <Sheet onClose={onClose} labelledBy={titleId} placement="right" panelClassName="lg:h-full">
      <div className="flex items-center justify-between gap-3 border-b border-sand-light px-5 py-3">
        <h2 id={titleId} className="font-serif text-[21px] font-semibold text-burgundy">
          Sepetim{count > 0 && <span className="ml-1.5 font-sans text-[13px] font-medium text-taupe">({count} ürün)</span>}
        </h2>
        <SheetClose onClose={onClose} label="Sepeti kapat" />
      </div>

      {items.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <p className="font-sans text-[14px] text-warm-brown">Sepetiniz boş.</p>
          <button
            type="button"
            onClick={onClose}
            className="mt-4 inline-flex h-11 items-center rounded-md border border-burgundy px-5 font-sans text-[14px] font-semibold text-burgundy hover:bg-burgundy/[0.05]"
          >
            Alışverişe Devam Et
          </button>
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
            {/* delivery — the same choice the product pages use; changed here for the whole order */}
            <div className="mt-4 rounded-lg border border-sand-light px-3.5 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 font-sans">
                  <p className="text-[13px] font-medium text-espresso">{place}</p>
                  {time ? (
                    <>
                      <p className="mt-0.5 text-[13px] font-semibold text-burgundy">{dateSlotText(time.date, time.slotLabel)}</p>
                      {timeIssue && (
                        <p role="alert" className="mt-0.5 text-[12.5px] text-chocolate-light">
                          {timeIssue.message}
                          {timeIssue.earliest && ` En erken: ${dayWord(timeIssue.earliest.date)} ${compactSlot(timeIssue.earliest.label)}.`}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="mt-0.5 text-[12.5px] text-chocolate-light">
                      {plan.date ? "Seçtiğiniz teslimat zamanı geçti; lütfen yeni bir zaman seçin." : "Teslimat zamanı henüz seçilmedi."}
                    </p>
                  )}
                  {plan.mixed && time && <p className="mt-0.5 text-[12px] text-taupe">Tüm ürünler bu zamanda birlikte gönderilir.</p>}
                </div>
                <button
                  type="button"
                  onClick={() => (isResolved ? onChangeTime() : openSelector("cart"))}
                  className="shrink-0 font-sans text-[13px] font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2 hover:decoration-burgundy"
                >
                  Değiştir
                </button>
              </div>
            </div>

            <ul className="divide-y divide-sand-light">
              {items.map((i) => (
                <Line key={i.id} item={i} />
              ))}
            </ul>
            {retired && <RetiredSizeNotice className="mb-3" />}

            {isHydrated && context.fulfillmentType === "delivery" && (
              <MinimumProgress sub={sub} shortfall={minimum.shortfall} onPickup={minimum.switchToPickup} />
            )}

            <CartSuggestions context={isResolved ? context : null} hydrated={isHydrated} compact className="mt-5" />

            <div className="mt-5 border-t border-sand-light pt-4">
              <OrderTotals subtotal={sub} fee={fee} compact pricesUnverified={prices === "failed"} />
            </div>
            <Link
              href="/sepet"
              onClick={onClose}
              className="mt-3 inline-block font-sans text-[12.5px] font-semibold text-taupe underline decoration-taupe/30 underline-offset-2 hover:text-burgundy"
            >
              Sepet sayfasını aç
            </Link>
          </div>

          {/* always in view: the total and the way to pay */}
          <div className="border-t border-sand-light bg-cream-light px-5 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3">
            <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-[auto_1fr]">
              <button
                type="button"
                onClick={onClose}
                className="flex h-12 items-center justify-center whitespace-nowrap rounded-md border border-sand px-3 font-sans text-[13px] font-semibold sm:px-3.5 sm:text-[13.5px] text-warm-brown transition-colors hover:border-burgundy/40 hover:text-burgundy"
              >
                Alışverişe Devam Et
              </button>
              {blocked ? (
                <span
                  aria-disabled
                  className="order-first flex h-12 cursor-not-allowed items-center justify-center whitespace-nowrap rounded-md bg-burgundy/40 px-2.5 font-sans min-[380px]:order-none text-[14px] font-semibold text-cream-light"
                >
                  Ödemeye Geç
                </span>
              ) : (
                <Link
                  href="/checkout"
                  onClick={onClose}
                  className="order-first flex h-12 items-center justify-center whitespace-nowrap rounded-md bg-burgundy px-2.5 font-sans text-[14px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light min-[380px]:order-none"
                >
                  Ödemeye Geç{total !== null && <span className="ml-1.5 tabular-nums">— {formatTL(total)}</span>}
                </Link>
              )}
            </div>
            {blocked && (
              <p className="mt-1.5 text-center font-sans text-[11.5px] text-taupe">
                {retired
                  ? "Satıştan kalkan bir boyutu yeniden seçin."
                  : !time
                    ? "Ödemeye geçmek için teslimat zamanı seçin."
                    : timeIssue
                      ? "Ödemeye geçmek için yeni bir teslimat zamanı seçin."
                    : "Adrese teslim için minimum sipariş tutarı tamamlanmalı."}
              </p>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}
