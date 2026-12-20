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
            <li key={step} className="relative flex gap-3 pb-4 md:flex-col md:items-center md:gap-2 md:pb-0 md:text-center">
              {/* connector to the next step */}
              {i < steps.length - 1 && (
                <span
                  aria-hidden
                  className={`absolute left-[5px] top-3.5 h-[calc(100%-0.5rem)] w-px md:left-1/2 md:top-[5px] md:h-px md:w-full ${
                    done && i < reached ? "bg-burgundy/60" : "bg-sand"
                  }`}
                />
              )}
              <span
                aria-hidden
                className={`relative z-[1] mt-1 h-[11px] w-[11px] shrink-0 rounded-full border-2 md:mt-0 ${
                  current ? "border-burgundy bg-burgundy ring-4 ring-burgundy/15" : done ? "border-burgundy bg-burgundy" : "border-sand bg-cream-light"
                }`}
              />
              <span className="min-w-0">
                <span
                  className={`block font-sans text-[13.5px] leading-snug md:text-[12.5px] ${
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
