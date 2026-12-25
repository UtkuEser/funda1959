"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useDelivery } from "@/lib/delivery/context";
import { useCart } from "@/lib/use-cart";
import { isDeliveryTypeReason, reasonMessage, type CartAvailabilityResult } from "@/lib/availability";
import type { DeliveryTime, NewLine } from "@/lib/cart-time";
import { compactSlot, dateSlotText } from "@/lib/delivery/labels";
import { addDaysISO, istanbulDateISO, longDateTR, MONTHS_TR_SHORT, WEEKDAYS_TR_SHORT, weekdayOfISO } from "@/lib/time/istanbul";
import { PickupStorePicker } from "@/components/delivery/PickupStorePicker";
import { Sheet, SheetClose } from "@/components/shared/Sheet";

const DAYS = 10;

/**
 * Choosing the order's delivery day + window outside the product page —
 * quick order and the catalog cards (when no time was chosen yet) and the
 * mini cart's "Değiştir". Same method / address / store as everywhere (the
 * delivery context). Only windows the WHOLE order (the cart, plus the line
 * being added) can share are open, checked on the server per day. Nothing is
 * chosen for the customer: the customer's own earlier choice is shown
 * selected only while it still works.
 */
export function DeliveryTimeSheet({
  title,
  lead,
  line,
  initial,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  lead?: string;
  /** the product being added; null = only the cart */
  line: NewLine | null;
  initial: DeliveryTime | null;
  confirmLabel: string;
  onConfirm: (time: DeliveryTime, branchId: string) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const { context, isResolved, addressStatus, branch, setFulfillmentType, openSelector } = useDelivery();
  const items = useCart();
  const today = istanbulDateISO();
  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDaysISO(today, i)), [today]);

  const [date, setDate] = useState<string | null>(initial && initial.date >= today ? initial.date : null);
  const [slotLabel, setSlotLabel] = useState<string | null>(initial?.slotLabel ?? null);
  const [res, setRes] = useState<CartAvailabilityResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const lines = useMemo(
    () => [
      ...items.map((i) => ({ productId: i.productId, productSlug: i.slug, variantId: i.selectedVariant, quantity: i.quantity })),
      ...(line ? [line] : []),
    ],
    [items, line],
  );
  const key = JSON.stringify([context, lines, date]);

  useEffect(() => {
    if (!isResolved || lines.length === 0) return;
    const ctrl = new AbortController();
    const [ctx, its, d] = JSON.parse(key) as [typeof context, typeof lines, string | null];
    fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "cart", context: ctx, items: its, date: d ?? undefined }),
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<CartAvailabilityResult>) : Promise.reject()))
      .then((data) => {
        setFailed(false);
        setRes(data);
        // no day in view yet: open on the earliest day the whole order can go out (a day is shown, no window chosen)
        if (!d && data.earliestAvailableSlot) setDate(data.earliestAvailableSlot.date);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => ctrl.abort();
  }, [key, isResolved, lines.length]);

  const current = res && date && res.requestedDate === date ? res : null;
  const slots = current?.slots ?? [];
  const chosen = slots.find((s) => s.label === slotLabel && s.available) ?? null;

  // a remembered window that this order can't take is dropped, and the customer is told
  useEffect(() => {
    if (!current || !slotLabel || chosen) return;
    if (initial && slotLabel === initial.slotLabel && date === initial.date) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNotice(`${dateSlotText(initial.date, initial.slotLabel)} bu sipariş için uygun değil; lütfen başka bir saat seçin.`);
    }
    setSlotLabel(null);
  }, [current, slotLabel, chosen, initial, date]);

  const blocking = res?.itemIssues.find((i) => i.productId === "*") ?? null;
  const wrongWay = (res?.itemIssues ?? []).filter((i) => isDeliveryTypeReason(i.reason));
  const productIssues = (res?.itemIssues ?? []).filter((i) => i.productId !== "*" && !isDeliveryTypeReason(i.reason));

  return (
    <Sheet onClose={onClose} labelledBy={titleId}>
      <div className="flex items-start justify-between gap-3 px-5 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 id={titleId} className="font-serif text-[22px] font-semibold leading-tight text-burgundy">
            {title}
          </h2>
          {lead && <p className="mt-1 font-sans text-[13px] leading-relaxed text-warm-brown">{lead}</p>}
        </div>
        <SheetClose onClose={onClose} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 pt-3 sm:px-6">
        {/* method + place — the same delivery context as the product page */}
        <div className="grid grid-cols-2 gap-2">
          {(["delivery", "pickup"] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={context.fulfillmentType === t}
              onClick={() => {
                if (t === context.fulfillmentType) return;
                setFulfillmentType(t);
                setSlotLabel(null);
              }}
              className={`rounded-md border px-3 py-2 font-sans text-[13px] font-medium transition-colors ${
                context.fulfillmentType === t ? "border-burgundy bg-burgundy/[0.05] text-burgundy" : "border-sand text-warm-brown hover:border-burgundy/40"
              }`}
            >
              {t === "delivery" ? "Adrese Teslim" : "Mağazadan Teslim"}
            </button>
          ))}
        </div>
        <div className="mt-3">
          {context.fulfillmentType === "pickup" ? (
            <PickupStorePicker />
          ) : (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-[13px] text-warm-brown">
              {addressStatus === "none" ? (
                <span>Teslimat adresi seçilmedi</span>
              ) : (
                <span className="font-medium text-espresso">
                  {context.district}, {context.neighborhood}
                </span>
              )}
              {branch && <span>· {branch.shortName} şubesinden hazırlanır</span>}
              <button
                type="button"
                onClick={() => openSelector()}
                className="font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2 hover:decoration-burgundy"
              >
                {addressStatus === "none" ? "Adres seç" : "Değiştir"}
              </button>
            </p>
          )}
        </div>

        {!isResolved ? (
          <p className="mt-4 font-sans text-[13px] text-taupe">
            {context.fulfillmentType === "pickup" ? "Teslim alma gününü görmek için bir mağaza seçin." : "Teslimat gününü görmek için adresinizi seçin."}
          </p>
        ) : failed ? (
          <p role="alert" className="mt-4 font-sans text-[13px] text-chocolate-light">
            Teslimat saatleri yüklenemedi. Lütfen tekrar deneyin.
          </p>
        ) : blocking ? (
          <p role="alert" className="mt-4 font-sans text-[13px] text-chocolate-light">
            {reasonMessage(blocking.reason)}
          </p>
        ) : (
          <>
            {wrongWay.map((i) => (
              <p key={`${i.productId}-${i.variantId ?? ""}`} role="alert" className="mt-4 font-sans text-[12.5px] leading-relaxed text-chocolate-light">
                {i.productName}: {reasonMessage(i.reason)}
              </p>
            ))}
            {productIssues.length > 0 && (
              <p role="alert" className="mt-4 font-sans text-[12.5px] leading-relaxed text-chocolate-light">
                {productIssues.map((i) => i.productName).join(", ")} önümüzdeki günlerde bu teslimat seçeneğiyle hazırlanamıyor.
              </p>
            )}
            <p id={`${titleId}-day`} className="mt-4 font-sans text-[12px] font-semibold uppercase tracking-[0.08em] text-burgundy/60">
              Teslimat günü
            </p>
            <div
              role="radiogroup"
              aria-labelledby={`${titleId}-day`}
              className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {days.map((d) => {
                const on = d === date;
                const [, mm, dd] = d.split("-").map(Number);
                const rel = d === today ? "Bugün" : d === addDaysISO(today, 1) ? "Yarın" : "";
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${longDateTR(d)}${rel ? `, ${rel.toLowerCase()}` : ""}`}
                    onClick={() => {
                      if (d === date) return;
                      setDate(d);
                      setSlotLabel(null);
                      setNotice(null);
                    }}
                    className={`flex min-h-[64px] w-[58px] shrink-0 flex-col items-center justify-center rounded-lg border px-1 py-1.5 font-sans transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 ${
                      on ? "border-burgundy bg-burgundy text-cream-light" : "border-sand bg-cream-light text-espresso hover:border-burgundy/45"
                    }`}
                  >
                    <span className={`text-[11px] font-medium uppercase tracking-[0.04em] ${on ? "text-cream-light/80" : ""}`}>{WEEKDAYS_TR_SHORT[weekdayOfISO(d)]}</span>
                    <span className="mt-0.5 text-[17px] font-semibold leading-none">{dd}</span>
                    <span className={`mt-0.5 text-[11px] ${on ? "text-cream-light/80" : "text-taupe"}`}>{MONTHS_TR_SHORT[mm - 1]}</span>
                    <span className={`mt-0.5 h-3.5 text-[10.5px] font-semibold ${on ? "text-cream-light" : "text-burgundy/75"}`}>{rel}</span>
                  </button>
                );
              })}
            </div>

            <p id={`${titleId}-slot`} className="mt-4 font-sans text-[12px] font-semibold uppercase tracking-[0.08em] text-burgundy/60">
              Teslimat saati
            </p>
            {!current ? (
              <div aria-hidden className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="h-10 animate-pulse rounded-md bg-sand-light/70 motion-reduce:animate-none" />
                ))}
              </div>
            ) : slots.every((s) => !s.available) ? (
              <p className="mt-2 font-sans text-[12.5px] text-taupe">
                Bu gün için siparişinizin tamamına uygun saat yok.
                {res?.earliestAvailableSlot && res.earliestAvailableSlot.date !== date && (
                  <>
                    {" "}
                    <button
                      type="button"
                      onClick={() => {
                        setDate(res.earliestAvailableSlot!.date);
                        setSlotLabel(null);
                      }}
                      className="font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2"
                    >
                      En erken uygun gün: {longDateTR(res.earliestAvailableSlot.date)}
                    </button>
                  </>
                )}
              </p>
            ) : (
              <div role="radiogroup" aria-labelledby={`${titleId}-slot`} className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {slots.map((s) => {
                  const on = chosen?.slotId === s.slotId;
                  return (
                    <button
                      key={s.slotId}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={!s.available}
                      title={s.available ? undefined : reasonMessage(s.reason)}
                      onClick={() => {
                        setSlotLabel(s.label);
                        setNotice(null);
                      }}
                      className={`h-10 rounded-md border px-1 font-sans text-[13px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 ${
                        on
                          ? "border-burgundy bg-burgundy text-cream-light"
                          : s.available
                            ? "border-sand bg-cream-light text-espresso hover:border-burgundy/45"
                            : "cursor-not-allowed border-sand-light text-taupe/45"
                      }`}
                    >
                      {compactSlot(s.label)}
                    </button>
                  );
                })}
              </div>
            )}
            {notice && (
              <p aria-live="polite" className="mt-2 font-sans text-[12.5px] text-chocolate-light">
                {notice}
              </p>
            )}
          </>
        )}
      </div>

      <div className="border-t border-sand-light px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
        {chosen && date && (
          <p className="mb-2 font-sans text-[13px] font-semibold text-burgundy" aria-live="polite">
            Teslimat: {dateSlotText(date, chosen.label)}
          </p>
        )}
        <button
          type="button"
          disabled={!chosen || !date || !res?.branchId}
          onClick={() => chosen && date && res?.branchId && onConfirm({ date, slotLabel: chosen.label }, res.branchId)}
          className="flex h-12 w-full items-center justify-center rounded-md bg-burgundy font-sans text-[15px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light disabled:cursor-not-allowed disabled:opacity-50"
        >
          {chosen ? confirmLabel : "Gün ve saat seçin"}
        </button>
      </div>
    </Sheet>
  );
}
