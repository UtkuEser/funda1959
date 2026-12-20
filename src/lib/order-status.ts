import type { OrderStatus } from "./order";

const LABELS: Record<OrderStatus, string> = {
  new: "Bekliyor",
  confirmed: "Onaylandı",
  preparing: "Hazırlanıyor",
  ready: "Teslime Hazır",
  out_for_delivery: "Yolda",
  delivered: "Teslim Edildi",
  cancelled: "İptal Edildi",
};

export function orderStatusLabel(status: OrderStatus): string {
  return LABELS[status] ?? status;
}

export type StatusTone = "neutral" | "active" | "success" | "cancelled";

export function orderStatusTone(status: OrderStatus): StatusTone {
  if (status === "delivered") return "success";
  if (status === "cancelled") return "cancelled";
  if (status === "new") return "neutral";
  return "active";
}

/** Muted, palette-adjacent badge classes. */
export const STATUS_TONE_CLASS: Record<StatusTone, string> = {
  neutral: "bg-sand-light text-warm-brown",
  active: "bg-burgundy/[0.08] text-burgundy",
  success: "bg-sage/15 text-sage",
  cancelled: "bg-espresso/[0.06] text-taupe",
};

/*
 * The order flow (2026-12 revize): Bekliyor → Onaylandı → Yolda → Teslim
 * Edildi; a pickup order has no "Yolda". "Hazırlanıyor" and "Teslime Hazır"
 * are not part of the flow: an order still recorded in one of them (from
 * before) is shown as "Onaylandı" — to the customer and in the panel alike —
 * and moves on from there in one click. Their labels stay for the records.
 * Only the current status is shown; the history stays in the database.
 */

/** the former long flow — what update_order_status allows until migration 0026 */
const LEGACY_DELIVERY_FLOW: OrderStatus[] = ["new", "confirmed", "preparing", "ready", "out_for_delivery", "delivered"];
const LEGACY_PICKUP_FLOW: OrderStatus[] = ["new", "confirmed", "preparing", "ready", "delivered"];

/** the status of the short flow a record is shown as (preparing / ready -> confirmed) */
export function timelineStatus(status: OrderStatus): OrderStatus {
  return status === "preparing" || status === "ready" ? "confirmed" : status;
}

/** the label customers and staff both see for an order's status */
export function displayStatusLabel(status: OrderStatus): string {
  return orderStatusLabel(timelineStatus(status));
}

/** Statuses that count as "still in progress" (the former in-between ones too). */
export const ACTIVE_STATUSES: OrderStatus[] = [
  "new",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
];

/*
 * Admin status changes (SUPABASE_PLAN.md, A12). A branch account changes only
 * its own branch's orders, Merkez any branch — the scope check lives on the
 * server (api/admin/orders + RPC update_order_status). The same rules run in
 * the DB function; these copies drive the panel and the local in-memory
 * store.
 *
 * The panel offers only the short flow. "legacy" names a database without
 * migration 0026, whose update_order_status still walks Hazırlanıyor →
 * Teslime Hazır: there a short step it would refuse is shown, but locked
 * (stepAllowed), never as if it worked.
 */
export type OrderFlow = "short" | "legacy";

/** The single next step of the short flow; null once delivered or cancelled. */
export function nextOrderStatus(status: OrderStatus, deliveryType: "delivery" | "pickup"): OrderStatus | null {
  switch (status) {
    case "new":
      return "confirmed";
    case "confirmed":
    case "preparing":
    case "ready":
      return deliveryType === "pickup" ? "delivered" : "out_for_delivery";
    case "out_for_delivery":
      return "delivered";
    default:
      return null;
  }
}

/** Does the connected database accept this step? Before 0026 only the long flow's own steps. */
export function stepAllowed(
  status: OrderStatus,
  next: OrderStatus,
  deliveryType: "delivery" | "pickup",
  flow: OrderFlow,
): boolean {
  if (flow === "short") return true;
  const legacy = deliveryType === "pickup" ? LEGACY_PICKUP_FLOW : LEGACY_DELIVERY_FLOW;
  const i = legacy.indexOf(status);
  return i >= 0 && legacy[i + 1] === next;
}

/** the admin button for the next step — a verb, so it reads as an action */
export function nextStepAction(next: OrderStatus): string {
  switch (next) {
    case "confirmed":
      return "Onayla";
    case "out_for_delivery":
      return "Yola Çıkar";
    case "delivered":
      return "Teslim Edildi";
    default:
      return orderStatusLabel(next);
  }
}

/** Cancelling a delivered order (or refunding a payment) is not part of this phase. */
export function canCancelOrder(status: OrderStatus): boolean {
  return status !== "delivered" && status !== "cancelled";
}

export const CANCEL_REASON_MIN = 3;
export const CANCEL_REASON_MAX = 500;
