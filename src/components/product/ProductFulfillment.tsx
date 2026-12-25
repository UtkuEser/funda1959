"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useDelivery } from "@/lib/delivery/context";
import { isDeliveryFeeReason, reasonMessage, type AvailabilityResult, type FulfillmentType, type SlotAvailability } from "@/lib/availability";
import { slotHasStarted } from "@/lib/delivery/slots";
import { useNow } from "@/lib/time/use-now";
import { AreasUnavailableNotice, NotServedNotice } from "@/components/delivery/AddressPicker";
import { PickupStorePicker } from "@/components/delivery/PickupStorePicker";
import { compactSlot, dateSlotText } from "@/lib/delivery/labels";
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
  /** earliest deliverable date at the branch — the label beside the price uses it */
  earliestDate: string | null;
  /**
   * what is still open here, for "Sepete Ekle" to lead to: "wait" = the answer
   * isn't in yet, "closed" = the branch has no bookable day (the box says why)
   */
  missing: "wait" | "day" | "slot" | "closed" | null;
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
  missing: "wait",
};

const CARD_DAYS = 7;

export function ProductFulfillment({
  productId,
  productSlug,
  variantId,
  quantity,
  only = null,
  guide = null,
  onChange,
}: {
  productId: string;
  productSlug: string;
  variantId: string | null;
  quantity: number;
  /** the product is handed over this way only (panel "Teslimat uygunluğu"); null: the customer chooses */
  only?: FulfillmentType | null;
  /** "Sepete Ekle" was pressed with this choice still open: its label asks for it */
  guide?: "type" | "store" | "day" | "slot" | null;
  onChange: (sel: FulfillmentSelection) => void;
}) {
  const { context, isHydrated, isResolved, addressStatus, branch, setFulfillmentType, openSelector, chosenTime, chosenTimeExpired, rememberTime } =
    useDelivery();
  // the customer's method doesn't fit this product: nothing to ask the engine until it does
  const wrongWay = isHydrated && only !== null && context.fulfillmentType !== only;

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
  // the address / store the answer on screen belongs to
  const [answeredFor, setAnsweredFor] = useState<typeof context | null>(null);
  // the quantity goes along with a check but never starts one: no answer depends on it
  // (branches keep no stock counts), and "Sepete Ekle" checks again with it anyway
  const quantityNow = useRef(quantity);
  useEffect(() => {
    quantityNow.current = quantity;
  });
  useEffect(() => {
    if (!isResolved || wrongWay) {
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
        body: JSON.stringify({ kind: "product", productId, productSlug, variantId, quantity: quantityNow.current, context, date: selectedDate ?? undefined }),
        signal: ctrl.signal,
      })
        .then((r) => r.json())
        .then((data: AvailabilityResult) => {
          setAvailability(data);
          setAnsweredFor(context);
          setLoading(false);
        })
        .catch(() => {});
    }, 80);
    return () => {
      ctrl.abort();
      clearTimeout(id);
    };
  }, [isResolved, wrongWay, productId, productSlug, variantId, context, selectedDate]);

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

  const missing: FulfillmentSelection["missing"] =
    !availability || pendingSlot
      ? "wait"
      : !availability.earliestAvailableDate
        ? "closed"
        : !selectedDate
          ? "day"
          : !current
            ? "wait"
            : !chosenSlot
              ? "slot"
              : current.available && current.branchId
                ? null
                : "closed";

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
            missing,
          }
        : {
            ...EMPTY,
            branchId: availability?.branchId ?? null,
            branchName: availability?.branchName ?? null,
            deliveryType: context.fulfillmentType,
            earliestDate: isResolved ? (availability?.earliestAvailableDate ?? null) : null,
            missing,
          },
    );
  }, [availability, current, chosenSlot, missing, context.fulfillmentType, isResolved, onChange]);

  // the day just picked opens its windows below: brought into view if the window's edge (or the
  // purchase row held there) covers them. Never for a remembered day — the page doesn't move on its own
  const slotsRef = useRef<HTMLDivElement>(null);
  const justPicked = useRef(false);
  useEffect(() => {
    if (!justPicked.current) return;
    justPicked.current = false;
    slotsRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedDate]);

  const pickDate = (iso: string) => {
    if (iso === selectedDate) return;
    justPicked.current = true;
    setSelectedDate(iso);
    setSelectedSlotId(null);
    setPendingSlot(null);
    setSlotNotice(null);
  };

  const cardDays = availability?.dates.slice(0, CARD_DAYS) ?? [];
  const selectedBeyondCards = Boolean(selectedDate && !cardDays.some((d) => d.date === selectedDate));
  // the first bookable window, shown (never selected) until the customer picks a day
  const firstSlot = availability?.earliestAvailableSlot ?? null;

  // another address or store was chosen: the windows on screen are the old branch's until its answer is in
  const stale = loading && answeredFor !== context;

  return (
    <div className="rounded-lg border border-sand-light bg-cream-light p-3 sm:p-3.5">
      {/* fulfilment type — the box's title shares the line (phones: the two buttons alone) */}
      <div className="flex items-center gap-4" data-step="type">
        <p className="shrink-0 font-sans text-[13px] font-semibold text-espresso max-sm:sr-only">Teslimat</p>
        <div className="grid flex-1 grid-cols-2 gap-2">
          {(["delivery", "pickup"] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={context.fulfillmentType === t}
              disabled={only !== null && t !== only}
              onClick={() => {
                if (t === context.fulfillmentType) return;
                setFulfillmentType(t);
                setSelectedSlotId(null);
                setPendingSlot(null);
              }}
              className={`h-10 rounded-md border px-2 font-sans text-[13px] font-medium transition-colors lg:h-9 ${
                only !== null && t !== only
                  ? "cursor-not-allowed border-sand-light text-taupe/45"
                  : context.fulfillmentType === t
                    ? "border-burgundy bg-burgundy/[0.05] text-burgundy"
                    : `${guide === "type" ? "border-burgundy/45" : "border-sand"} text-warm-brown hover:border-burgundy/40`
              }`}
            >
              {t === "delivery" ? "Adrese Teslim" : "Mağazadan Teslim"}
            </button>
          ))}
        </div>
      </div>

      {only !== null && (wrongWay || !isResolved) && (
        <p
          role="status"
          className={`mt-2 font-sans text-[12.5px] leading-snug ${guide === "type" ? "font-semibold text-chocolate-light" : "text-warm-brown"}`}
        >
          {reasonMessage(only === "pickup" ? "PRODUCT_PICKUP_ONLY" : "PRODUCT_DELIVERY_ONLY")}
        </p>
      )}

      {/* where: delivery -> the address (branch follows from it); pickup -> the store */}
      <div className="mt-2" data-step="store" hidden={wrongWay}>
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
            {/* one line; a long neighbourhood name is cut, its full text on hover */}
            <div className="flex items-center gap-3 font-sans text-[13px] leading-5 text-warm-brown">
              <p className="min-w-0 flex-1 truncate leading-5" title={`${context.district}, ${context.neighborhood}`}>
                <span className="font-medium text-espresso">
                  {context.district}, {context.neighborhood}
                </span>
                {branch && (
                  <>
                    <span aria-hidden className="px-1.5">·</span>
                    {branch.shortName} şubesi<span className="max-sm:hidden">nden hazırlanır</span>
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => openSelector()}
                className="-my-2 shrink-0 py-2 font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2 hover:decoration-burgundy"
              >
                Değiştir
              </button>
            </div>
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
      {wrongWay ? null : !isResolved ? (
        <p
          role="status"
          className={`mt-2 font-sans text-[12.5px] leading-snug ${guide === "store" ? "font-semibold text-chocolate-light" : "text-warm-brown"}`}
        >
          {context.fulfillmentType === "pickup"
            ? "Teslim alma gününü görmek için bir mağaza seçin."
            : "Teslimat gününü ve saatini görmek için adresinizi girin."}
        </p>
      ) : !availability ? (
        // as tall as the days and the line under them, so nothing below moves when they arrive
        <div aria-hidden className="mt-2.5">
          <div className="h-5 w-32 animate-pulse rounded bg-sand-light" />
          <div className="mt-1.5 flex gap-1.5 overflow-hidden">
            {Array.from({ length: CARD_DAYS }, (_, i) => (
              <div key={i} className="h-12 w-[58px] shrink-0 animate-pulse rounded-md bg-sand-light/70 sm:w-auto sm:flex-1" />
            ))}
          </div>
          <div className="mt-2 h-5 w-4/5 animate-pulse rounded bg-sand-light/70" />
        </div>
      ) : availability.reason === "PRODUCT_DISABLED_AT_BRANCH" ? (
        <div className="mt-2.5 rounded-md border border-sand bg-cream px-3 py-2.5">
          <p className="font-sans text-[13px] font-medium text-warm-brown">{reasonMessage(availability.reason)}</p>
          <Link href="/hizli-siparis" className="mt-1 inline-flex font-sans text-[12.5px] font-semibold text-burgundy hover:text-chocolate-light">
            Bu bölgede uygun ürünleri gör →
          </Link>
        </div>
      ) : !availability.earliestAvailableDate ? (
        <p className="mt-2.5 font-sans text-[13px] text-warm-brown">
          {isDeliveryFeeReason(availability.reason)
            ? reasonMessage(availability.reason)
            : "Önümüzdeki günlerde bu ürün için teslimat saati bulunmuyor. Lütfen şubemizle iletişime geçin."}
        </p>
      ) : (
        <>
          {/* day cards + calendar trigger */}
          <div className="relative mt-2.5" data-step="day">
            <div className="flex items-center justify-between gap-3">
              <StepLabel id="delivery-day-label" ask={guide === "day"} question="Lütfen teslimat gününü seçin">
                Teslimat günü
              </StepLabel>
              <button
                type="button"
                onClick={() => setCalendarOpen((v) => !v)}
                aria-expanded={calendarOpen}
                aria-haspopup="dialog"
                className="-my-2 inline-flex shrink-0 items-center gap-1.5 py-2 font-sans text-[12.5px] font-semibold leading-5 text-burgundy transition-colors hover:text-chocolate-light"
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
              className="-mx-1 mt-1.5 flex gap-1.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                    className={`flex h-12 w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-md border px-1 font-sans transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 sm:w-auto sm:min-w-[52px] sm:flex-1 ${
                      on
                        ? "border-burgundy bg-burgundy text-cream-light"
                        : d.available
                          ? `${guide === "day" ? "border-burgundy/45" : "border-sand"} bg-cream-light text-espresso hover:border-burgundy/45`
                          : "cursor-not-allowed border-sand-light bg-cream-light/60 text-taupe/45"
                    }`}
                  >
                    {/* "Bugün" / "Yarın" stand where the weekday does: two lines, not four */}
                    <span
                      className={`text-[11px] uppercase leading-none tracking-[0.03em] ${rel ? "font-semibold" : "font-medium"} ${
                        on ? "text-cream-light/85" : rel && d.available ? "text-burgundy" : ""
                      }`}
                    >
                      {rel || WEEKDAYS_TR_SHORT[weekdayOfISO(d.date)]}
                    </span>
                    <span className="whitespace-nowrap text-[16px] font-semibold leading-none">
                      {dd}
                      <span className={`ml-[3px] text-[11px] font-medium ${on ? "text-cream-light/85" : d.available ? "text-warm-brown" : ""}`}>
                        {MONTHS_TR_SHORT[mm - 1]}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedBeyondCards && selectedDate && (
              <p className="mt-1.5 font-sans text-[12.5px] font-semibold leading-5 text-burgundy">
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

          {/* one-hour slots — until a day is chosen, one line with the first bookable window */}
          <div ref={slotsRef} className="mt-2 scroll-mb-24 scroll-mt-28" data-step="slot">
            {!selectedDate ? (
              <p className="font-sans text-[12.5px] leading-5 text-warm-brown">
                {firstSlot && (
                  <>
                    İlk uygun zaman: <span className="font-semibold text-burgundy">{dateSlotText(firstSlot.date, firstSlot.label)}</span>.{" "}
                  </>
                )}
                Saatler için bir gün seçin.
              </p>
            ) : (
              <>
                {/* the chosen day and window share the label's line, so choosing one moves nothing */}
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <StepLabel id="delivery-slot-label" ask={guide === "slot"} question="Lütfen teslimat saatini seçin">
                    Teslimat saati
                  </StepLabel>
                  <p className="font-sans text-[12.5px] font-semibold leading-5 text-burgundy" aria-live="polite">
                    {current && chosenSlot ? dateSlotText(current.requestedDate, chosenSlot.label) : ""}
                  </p>
                </div>
                {/* its own width decides the columns: 3 on phones, 4, then 6 (all twelve windows in two rows) */}
                <div className="@container mt-1.5">
                  {!current || stale ? (
                    <div aria-hidden className={SLOT_GRID}>
                      {Array.from({ length: 12 }, (_, i) => (
                        <div key={i} className="h-10 animate-pulse rounded-md bg-sand-light/70 lg:h-9" />
                      ))}
                    </div>
                  ) : liveSlots.length === 0 ? (
                    <p className="font-sans text-[12.5px] text-warm-brown">{reasonMessage(current.reason)}</p>
                  ) : (
                    <div role="radiogroup" aria-labelledby="delivery-slot-label" className={SLOT_GRID}>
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
                            className={`h-10 whitespace-nowrap rounded-md border px-0.5 font-sans text-[12.5px] font-medium tabular-nums tracking-[-0.01em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 lg:h-9 ${
                              on
                                ? "border-burgundy bg-burgundy text-cream-light"
                                : s.available
                                  ? `${guide === "slot" ? "border-burgundy/45" : "border-sand"} bg-cream-light text-espresso hover:border-burgundy/45`
                                  : "cursor-not-allowed border-sand-light text-taupe/45"
                            }`}
                          >
                            {compactSlot(s.label)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
            {slotNotice && !chosenSlot && (
              <p className="mt-1.5 font-sans text-[12.5px] leading-snug text-chocolate-light" aria-live="polite">
                {slotNotice}
              </p>
            )}
          </div>

          {/* the delivery fee is shown from the cart on, not on the product page */}
        </>
      )}
    </div>
  );
}

const SLOT_GRID = "grid grid-cols-3 gap-1.5 @min-[380px]:grid-cols-4 @min-[530px]:grid-cols-6";

/** A choice's label; asked for by "Sepete Ekle", it turns into the request itself — in the same line. */
function StepLabel({ id, ask, question, children }: { id: string; ask: boolean; question: string; children: string }) {
  return (
    <p
      id={id}
      role={ask ? "alert" : undefined}
      className={`font-sans text-[12px] font-semibold leading-5 ${ask ? "text-chocolate-light" : "uppercase tracking-[0.08em] text-burgundy/65"}`}
    >
      {ask ? question : children}
    </p>
  );
}
