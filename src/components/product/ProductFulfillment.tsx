"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useDelivery } from "@/lib/delivery/context";
import { isDeliveryFeeReason, reasonMessage, type AvailabilityResult, type SlotAvailability } from "@/lib/availability";
import { slotHasStarted } from "@/lib/delivery/slots";
import { useNow } from "@/lib/time/use-now";
import { AreasUnavailableNotice, NotServedNotice } from "@/components/delivery/AddressPicker";
import { PickupStorePicker } from "@/components/delivery/PickupStorePicker";
import { DeliveryPill } from "@/components/delivery/DeliveryPill";
import { compactSlot, dateSlotText, deliverySummary, earliestLabel } from "@/lib/delivery/labels";
import { istanbulDateISO, addDaysISO, longDateTR, MONTHS_TR_SHORT, WEEKDAYS_TR_SHORT, weekdayOfISO } from "@/lib/time/istanbul";
import { DeliveryCalendar } from "./DeliveryCalendar";

export type FulfillmentSelection = {
  /** enough context is set + a valid slot is chosen */
  canAddToCart: boolean;
  branchId: string | null;
  branchName: string | null;
  deliveryType: "delivery" | "pickup";
  date: string | null;
  slotId: string | null;
  slotLabel: string | null;
  deliveryFee: number;
  /** earliest deliverable date at the branch — the top label uses it */
  earliestDate: string | null;
};

const EMPTY: FulfillmentSelection = {
  canAddToCart: false,
  branchId: null,
  branchName: null,
  deliveryType: "delivery",
  date: null,
  slotId: null,
  slotLabel: null,
  deliveryFee: 0,
  earliestDate: null,
};

const CARD_DAYS = 7;

export function ProductFulfillment({
  productId,
  productSlug,
  variantId,
  quantity,
  onChange,
}: {
  productId: string;
  productSlug: string;
  variantId: string | null;
  quantity: number;
  onChange: (sel: FulfillmentSelection) => void;
}) {
  const { context, isResolved, addressStatus, branch, setFulfillmentType, openSelector, chosenTime, chosenTimeExpired, rememberTime } =
    useDelivery();

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  // the remembered day + window (another product page, quick order): its
  // window is selected once that day's slots are in — only if it is still open
  const [pendingSlot, setPendingSlot] = useState<string | null>(null);
  const appliedTime = useRef<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const closeCalendar = useCallback(() => setCalendarOpen(false), []);

  const todayISO = istanbulDateISO();
  const tomorrowISO = addDaysISO(todayISO, 1);

  // One source: the server engine (branch stock status, the branch's slots —
  // Europe/Istanbul). The top label, date cards, calendar and slots all read it.
  const [availability, setAvailability] = useState<AvailabilityResult | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!isResolved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAvailability(null);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const id = setTimeout(() => {
      fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "product", productId, productSlug, variantId, quantity, context, date: selectedDate ?? undefined }),
        signal: ctrl.signal,
      })
        .then((r) => r.json())
        .then((data: AvailabilityResult) => {
          setAvailability(data);
          setLoading(false);
        })
        .catch(() => {});
    }, 80);
    return () => {
      ctrl.abort();
      clearTimeout(id);
    };
  }, [isResolved, productId, productSlug, variantId, quantity, context, selectedDate]);

  const [slotNotice, setSlotNotice] = useState<string | null>(null);

  // start from the remembered day + window (same method and branch, not started yet)
  const timeKey = chosenTime ? `${chosenTime.fulfillmentType}|${chosenTime.branchId}|${chosenTime.date}|${chosenTime.slotLabel}` : null;
  useEffect(() => {
    if (!isResolved || !chosenTime || !timeKey || appliedTime.current === timeKey) return;
    appliedTime.current = timeKey;
    setSelectedDate(chosenTime.date);
    setSelectedSlotId(null);
    setPendingSlot(chosenTime.slotLabel);
  }, [isResolved, chosenTime, timeKey]);

  // a remembered window that has passed is not used — the customer is asked again
  useEffect(() => {
    if (!chosenTimeExpired || appliedTime.current === "expired") return;
    appliedTime.current = "expired";
    setSlotNotice("Daha önce seçtiğiniz teslimat zamanı geçti; lütfen yeni bir gün ve saat seçin.");
  }, [chosenTimeExpired]);

  // keep the choice valid. Nothing is ever chosen for the customer: no date is
  // picked until they pick one, and a date that is no longer bookable is cleared
  // (with a note) instead of jumping to another day.
  useEffect(() => {
    if (!availability || !selectedDate) return;
    const day = availability.dates.find((d) => d.date === selectedDate);
    if (!day?.available) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSlotNotice(
        pendingSlot
          ? `Daha önce seçtiğiniz ${dateSlotText(selectedDate, pendingSlot)} bu ürün için uygun değil; lütfen yeni bir gün ve saat seçin.`
          : `${longDateTR(selectedDate)} bu ürün için uygun değil; lütfen başka bir gün seçin.`,
      );
      setPendingSlot(null);
      setSelectedDate(null);
      setSelectedSlotId(null);
      return;
    }
    if (availability.requestedDate !== selectedDate) return; // slots for the new date still loading
    if (pendingSlot) {
      const match = availability.slots.find((s) => s.label === pendingSlot);
      if (match?.available) {
        setSelectedSlotId(match.slotId);
        setSlotNotice(null);
      } else {
        setSlotNotice(`Daha önce seçtiğiniz ${dateSlotText(selectedDate, pendingSlot)} bu ürün için uygun değil; lütfen yeni bir saat seçin.`);
      }
      setPendingSlot(null);
      return;
    }
    if (selectedSlotId && !availability.slots.some((s) => s.slotId === selectedSlotId && s.available)) {
      setSelectedSlotId(null);
    }
  }, [availability, selectedDate, selectedSlotId, pendingSlot]);

  const current = availability && availability.requestedDate === selectedDate ? availability : null;
  // the server's windows, with any that started since it answered closed too (D44, Europe/Istanbul)
  const now = useNow();
  const liveSlots: SlotAvailability[] = (current?.slots ?? []).map((s) =>
    s.available && now && current && slotHasStarted(current.requestedDate, s.startTime, now)
      ? { ...s, available: false, reason: "SLOT_STARTED" }
      : s,
  );
  const chosenSlot = liveSlots.find((s) => s.slotId === selectedSlotId && s.available) ?? null;

  // a chosen window that starts while the page is open is dropped and a new one asked for
  const chosenStarted = liveSlots.some((s) => s.slotId === selectedSlotId && s.reason === "SLOT_STARTED");
  useEffect(() => {
    if (!chosenStarted) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedSlotId(null);
    setSlotNotice("Seçtiğiniz saat aralığı başladı; lütfen yeni bir saat seçin.");
  }, [chosenStarted]);

  // publish selection upward
  useEffect(() => {
    onChange(
      availability && current && chosenSlot
        ? {
            canAddToCart: current.available && Boolean(current.branchId),
            branchId: current.branchId,
            branchName: current.branchName,
            deliveryType: context.fulfillmentType,
            date: current.requestedDate,
            slotId: chosenSlot.slotId,
            slotLabel: chosenSlot.label,
            deliveryFee: current.deliveryFee,
            earliestDate: availability.earliestAvailableDate,
          }
        : {
            ...EMPTY,
            branchId: availability?.branchId ?? null,
            branchName: availability?.branchName ?? null,
            deliveryType: context.fulfillmentType,
            earliestDate: isResolved ? (availability?.earliestAvailableDate ?? null) : null,
          },
    );
  }, [availability, current, chosenSlot, context.fulfillmentType, isResolved, onChange]);

  const pickDate = (iso: string) => {
    if (iso === selectedDate) return;
    setSelectedDate(iso);
    setSelectedSlotId(null);
    setPendingSlot(null);
    setSlotNotice(null);
  };

  const cardDays = availability?.dates.slice(0, CARD_DAYS) ?? [];
  const selectedBeyondCards = Boolean(selectedDate && !cardDays.some((d) => d.date === selectedDate));
  const topLabel = availability?.earliestAvailableDate ? earliestLabel(availability.earliestAvailableDate) : null;
  // the first bookable window, shown (never selected) until the customer picks a day
  const firstSlot = availability?.earliestAvailableSlot ?? null;

  return (
    <div className="rounded-lg border border-sand-light bg-cream-light p-4">
      <p className="font-sans text-[13px] font-semibold text-espresso">Teslimat</p>

      {/* fulfilment type */}
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(["delivery", "pickup"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={context.fulfillmentType === t}
            onClick={() => {
              if (t === context.fulfillmentType) return;
              setFulfillmentType(t);
              setSelectedSlotId(null);
              setPendingSlot(null);
            }}
            className={`rounded-md border px-3 py-2 font-sans text-[13px] font-medium transition-colors ${
              context.fulfillmentType === t
                ? "border-burgundy bg-burgundy/[0.05] text-burgundy"
                : "border-sand text-warm-brown hover:border-burgundy/40"
            }`}
          >
            {t === "delivery" ? "Adrese Teslim" : "Mağazadan Teslim"}
          </button>
        ))}
      </div>

      {/* where: delivery -> the address (branch follows from it); pickup -> the store */}
      <div className="mt-3">
        {context.fulfillmentType === "pickup" ? (
          <PickupStorePicker />
        ) : addressStatus === "none" ? (
          <button
            type="button"
            onClick={() => openSelector("stock")}
            className="inline-flex h-10 w-full items-center justify-between rounded-md border border-sand bg-cream-light px-3 font-sans text-[13.5px] text-warm-brown transition-colors hover:border-burgundy/40"
          >
            Adresinizi girin
            <span aria-hidden className="text-burgundy">→</span>
          </button>
        ) : (
          <>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-[13px] text-warm-brown">
              <span className="font-medium text-espresso">
                {context.district}, {context.neighborhood}
              </span>
              {branch && (
                <>
                  <span aria-hidden>·</span>
                  <span>{branch.shortName} şubesinden hazırlanır</span>
                </>
              )}
              <button
                type="button"
                onClick={() => openSelector()}
                className="font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2 hover:decoration-burgundy"
              >
                Değiştir
              </button>
            </p>
            {addressStatus === "unserved" && (
              <NotServedNotice
                className="mt-1.5"
                // the store picker above replaces the address once pickup is on
                onPickup={() => {
                  setSelectedSlotId(null);
                  setPendingSlot(null);
                }}
              />
            )}
            {addressStatus === "unknown" && <AreasUnavailableNotice className="mt-1.5" />}
          </>
        )}
      </div>

      {/* availability */}
      {!isResolved ? (
        <p className="mt-3 font-sans text-[12.5px] leading-relaxed text-taupe">
          {context.fulfillmentType === "pickup"
            ? "Teslim alma gününü görmek için bir mağaza seçin."
            : "Teslimat gününü ve saatini görmek için adresinizi girin."}
        </p>
      ) : !availability ? (
        <div aria-hidden className="mt-4 space-y-3">
          <div className="h-6 w-40 animate-pulse rounded-full bg-sand-light" />
          <div className="flex gap-2">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="h-[72px] w-16 animate-pulse rounded-lg bg-sand-light/70" />
            ))}
          </div>
        </div>
      ) : availability.reason === "PRODUCT_DISABLED_AT_BRANCH" ? (
        <div className="mt-3 rounded-md border border-sand bg-cream px-3 py-2.5">
          <p className="font-sans text-[13px] font-medium text-warm-brown">{reasonMessage(availability.reason)}</p>
          <Link href="/hizli-siparis" className="mt-1 inline-flex font-sans text-[12.5px] font-semibold text-burgundy hover:text-chocolate-light">
            Bu bölgede uygun ürünleri gör →
          </Link>
        </div>
      ) : !availability.earliestAvailableDate ? (
        <p className="mt-3 font-sans text-[13px] text-warm-brown">
          {isDeliveryFeeReason(availability.reason)
            ? reasonMessage(availability.reason)
            : "Önümüzdeki günlerde bu ürün için teslimat saati bulunmuyor. Lütfen şubemizle iletişime geçin."}
        </p>
      ) : (
        <>
          {/* top label — same engine result as the cards, calendar and slots */}
          {topLabel && <DeliveryPill label={topLabel} className="mt-3" />}

          {/* day cards + calendar trigger */}
          <div className="relative mt-3">
            <div className="flex items-center justify-between gap-3">
              <p id="delivery-day-label" className="font-sans text-[12px] font-semibold uppercase tracking-[0.08em] text-burgundy/60">
                Teslimat günü
              </p>
              <button
                type="button"
                onClick={() => setCalendarOpen((v) => !v)}
                aria-expanded={calendarOpen}
                aria-haspopup="dialog"
                className="inline-flex items-center gap-1.5 rounded-md border border-sand px-2.5 py-1.5 font-sans text-[12.5px] font-semibold text-burgundy transition-colors hover:border-burgundy/40"
              >
                <svg aria-hidden className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M7 3v3M17 3v3M4 9h16M5 5.5h14a1 1 0 011 1V19a1 1 0 01-1 1H5a1 1 0 01-1-1V6.5a1 1 0 011-1z" />
                </svg>
                Takvimden seç
              </button>
            </div>

            <div
              role="radiogroup"
              aria-labelledby="delivery-day-label"
              className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {cardDays.map((d) => {
                const on = d.date === selectedDate;
                const [, mm, dd] = d.date.split("-").map(Number);
                const rel = d.date === todayISO ? "Bugün" : d.date === tomorrowISO ? "Yarın" : "";
                return (
                  <button
                    key={d.date}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!d.available}
                    aria-label={`${longDateTR(d.date)}${rel ? `, ${rel.toLowerCase()}` : ""}${d.available ? "" : ", seçilemez"}`}
                    onClick={() => pickDate(d.date)}
                    className={`flex min-h-[64px] w-[58px] shrink-0 flex-col sm:w-auto sm:min-w-[52px] sm:flex-1 items-center justify-center rounded-lg border px-1 py-1.5 font-sans transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 ${
                      on
                        ? "border-burgundy bg-burgundy text-cream-light"
                        : d.available
                          ? "border-sand bg-cream-light text-espresso hover:border-burgundy/45"
                          : "cursor-not-allowed border-sand-light bg-cream-light/60 text-taupe/45"
                    }`}
                  >
                    <span className={`text-[11px] font-medium uppercase tracking-[0.04em] ${on ? "text-cream-light/80" : ""}`}>
                      {WEEKDAYS_TR_SHORT[weekdayOfISO(d.date)]}
                    </span>
                    <span className="mt-0.5 text-[17px] font-semibold leading-none">{dd}</span>
                    <span className={`mt-0.5 text-[11px] ${on ? "text-cream-light/80" : "text-taupe"}`}>{MONTHS_TR_SHORT[mm - 1]}</span>
                    <span className={`mt-0.5 h-3.5 text-[10.5px] font-semibold ${on ? "text-cream-light" : "text-burgundy/75"}`}>{rel}</span>
                  </button>
                );
              })}
            </div>

            {selectedBeyondCards && selectedDate && (
              <p className="mt-2 inline-flex items-center gap-2 rounded-md border border-burgundy bg-burgundy/[0.05] px-2.5 py-1.5 font-sans text-[12.5px] font-semibold text-burgundy">
                Takvimden seçildi: {longDateTR(selectedDate)}
              </p>
            )}

            {calendarOpen && (
              <DeliveryCalendar
                todayISO={todayISO}
                dates={availability.dates}
                selected={selectedDate}
                onSelect={pickDate}
                onClose={closeCalendar}
              />
            )}
          </div>

          {/* one-hour slots */}
          <div className="mt-3">
            <p id="delivery-slot-label" className="font-sans text-[12px] font-semibold uppercase tracking-[0.08em] text-burgundy/60">
              Teslimat saati
            </p>
            {!selectedDate ? (
              <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-warm-brown">
                {firstSlot && (
                  <>
                    İlk uygun zaman: <span className="font-semibold text-burgundy">{dateSlotText(firstSlot.date, firstSlot.label)}</span>.{" "}
                  </>
                )}
                Saatleri görmek için bir gün seçin.
              </p>
            ) : !current || loading ? (
              <div aria-hidden className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="h-10 animate-pulse rounded-md bg-sand-light/70" />
                ))}
              </div>
            ) : liveSlots.length === 0 ? (
              <p className="mt-2 font-sans text-[12.5px] text-taupe">{reasonMessage(current.reason)}</p>
            ) : (
              <div role="radiogroup" aria-labelledby="delivery-slot-label" className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {liveSlots.map((s) => {
                  const on = selectedSlotId === s.slotId && s.available;
                  return (
                    <button
                      key={s.slotId}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={!s.available}
                      title={s.available ? undefined : reasonMessage(s.reason)}
                      onClick={() => {
                        setSelectedSlotId(s.slotId);
                        setSlotNotice(null);
                        // remembered for the next product, quick order and the cards
                        if (current) {
                          rememberTime(current.requestedDate, s.label);
                          appliedTime.current = `${context.fulfillmentType}|${current.branchId}|${current.requestedDate}|${s.label}`;
                        }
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
            {slotNotice && !chosenSlot && (
              <p className="mt-2 font-sans text-[12.5px] text-chocolate-light" aria-live="polite">
                {slotNotice}
              </p>
            )}
          </div>

          {/* summary */}
          {current && chosenSlot && (
            <p className="mt-3 rounded-md bg-cream px-3 py-2 font-sans text-[13.5px] font-semibold text-burgundy" aria-live="polite">
              {deliverySummary(current.requestedDate, chosenSlot.label)}
            </p>
          )}

          {/* the delivery fee is shown from the cart on, not on the product page */}
        </>
      )}
    </div>
  );
}
