import type { OrderStatus } from "@/lib/order";
import { DELIVERY_TIMELINE, PICKUP_TIMELINE, orderStatusLabel, timelineStatus } from "@/lib/order-status";

type Event = { status: OrderStatus; at: string };

const timeText = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/**
 * The order's progress: Sipariş Alındı → Onaylandı → (Yolda, address orders
 * only) → Teslim Edildi. An order recorded in a former in-between step
 * (Hazırlanıyor, Teslime Hazır) shows at "Onaylandı". Only what the order really
 * reached is marked: the steps up to its current status (an order moves one
 * step at a time), each with the time the database recorded for it when that
 * is known. Steps ahead stay open. A cancelled order says so on its own line,
 * after the steps it had reached.
 */
export function OrderTimeline({
  status,
  deliveryType,
  placedAt,
  events,
}: {
  status: OrderStatus;
  deliveryType: "delivery" | "pickup";
  placedAt?: string;
  /** recorded status changes, oldest first; null/undefined = history not available */
  events?: Event[] | null;
}) {
  const steps = deliveryType === "pickup" ? PICKUP_TIMELINE : DELIVERY_TIMELINE;
  const at = new Map<OrderStatus, string>();
  if (placedAt) at.set("new", placedAt);
  // the first time each step was reached (a former in-between step does not move "Onaylandı"'s time)
  for (const e of events ?? []) {
    const step = timelineStatus(e.status);
    if (!at.has(step)) at.set(step, e.at);
  }

  const cancelled = status === "cancelled";
  // the furthest step reached: the current status, or for a cancelled order the last step before it
  const reached = cancelled
    ? Math.max(0, ...(events ?? []).map((e) => steps.indexOf(timelineStatus(e.status))).filter((i) => i >= 0))
    : steps.indexOf(timelineStatus(status));

  return (
    <div>
      <ol className="grid gap-0 md:grid-flow-col md:auto-cols-fr">
        {steps.map((step, i) => {
          const done = reached >= 0 && i <= reached;
          const current = !cancelled && i === reached;
          const time = done ? at.get(step) : undefined;
          return (
            <li key={step} className="relative flex items-start gap-3.5 pb-5 md:flex-col md:items-center md:gap-2.5 md:pb-0 md:text-center">
              {/* connector to the next step */}
              {i < steps.length - 1 && (
                <span
                  aria-hidden
                  className={`absolute left-[17px] top-[36px] h-[calc(100%-38px)] w-px transition-colors duration-500 md:left-1/2 md:top-[18px] md:h-px md:w-full ${
                    done && i < reached ? "bg-burgundy/60" : "bg-sand"
                  }`}
                />
              )}
              <StepMark step={step} state={current ? "current" : done ? "done" : "future"} />
              <span className="min-w-0 pt-2 md:pt-0">
                <span
                  className={`block font-sans text-[13.5px] leading-snug transition-colors duration-500 md:text-[12.5px] ${
                    current ? "font-semibold text-burgundy" : done ? "font-medium text-espresso" : "text-taupe"
                  }`}
                >
                  {orderStatusLabel(step)}
                  {current && <span className="sr-only"> (güncel durum)</span>}
                  {!done && <span className="sr-only"> (henüz değil)</span>}
                </span>
                {time && <span className="block font-sans text-[11.5px] tabular-nums text-taupe">{timeText(time)}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {cancelled && (
        <p className="mt-4 flex items-center gap-2.5 rounded-md border border-taupe/30 bg-sand-light/40 px-3 py-2 font-sans text-[13.5px] font-semibold text-espresso">
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-taupe" />
          İptal Edildi
          {at.get("cancelled") && <span className="font-normal tabular-nums text-taupe">· {timeText(at.get("cancelled")!)}</span>}
        </p>
      )}
    </div>
  );
}

const CHECK = "M11.5 18.2l4.3 4.3 8.7-9";

/**
 * A step's round mark. Done: a still check. Future: faded. The current step
 * moves (still with reduced motion): Alındı — three dots in rhythm;
 * Onaylandı — the check is drawn, a thin ring turns slowly; Yolda — the ring
 * turns around a forward mark; Teslim Edildi — the full check with a soft
 * outward wave. Bordo on krem only.
 */
function StepMark({ step, state }: { step: OrderStatus; state: "done" | "current" | "future" }) {
  const base = "relative z-[1] grid h-9 w-9 shrink-0 place-items-center rounded-full transition-all duration-500";
  if (state === "future") return <span aria-hidden className={`${base} border border-sand bg-cream-light opacity-60`} />;

  const check = (draw: boolean, tone: string) => (
    <svg viewBox="0 0 36 36" className="h-9 w-9" fill="none">
      <path d={CHECK} stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" className={`${tone} ${draw ? "ot-draw" : ""}`} />
    </svg>
  );
  const ring = (
    <svg aria-hidden viewBox="0 0 36 36" className="ot-spin absolute inset-[-3px] h-[42px] w-[42px] text-burgundy" fill="none">
      <circle cx="18" cy="18" r="16.5" stroke="currentColor" strokeOpacity={0.15} strokeWidth={1.2} />
      <circle cx="18" cy="18" r="16.5" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeDasharray="22 82" />
    </svg>
  );

  if (state === "done") return <span aria-hidden className={`${base} bg-burgundy`}>{check(false, "text-cream-light")}</span>;

  if (step === "new")
    return (
      <span aria-hidden className={`${base} border-[1.5px] border-burgundy bg-cream-light`}>
        <span className="flex items-center gap-[3px]">
          <span className="ot-dot h-[5px] w-[5px] rounded-full bg-burgundy" />
          <span className="ot-dot h-[5px] w-[5px] rounded-full bg-burgundy" />
          <span className="ot-dot h-[5px] w-[5px] rounded-full bg-burgundy" />
        </span>
      </span>
    );
  if (step === "delivered")
    return (
      <span aria-hidden className={`${base} bg-burgundy`}>
        <span className="ot-wave absolute inset-0 rounded-full border border-burgundy" />
        <span className="ot-wave ot-wave-2 absolute inset-0 rounded-full border border-burgundy" />
        {check(true, "text-cream-light")}
      </span>
    );
  if (step === "out_for_delivery")
    return (
      <span aria-hidden className={`${base} bg-cream-light`}>
        {ring}
        <svg viewBox="0 0 36 36" className="h-9 w-9 text-burgundy" fill="none">
          <path d="M11.5 18h12m-4.2-4.3L23.5 18l-4.2 4.3" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  // confirmed (and the former in-between steps shown at it)
  return (
    <span aria-hidden className={`${base} bg-cream-light`}>
      {ring}
      {check(true, "text-burgundy")}
    </span>
  );
}
