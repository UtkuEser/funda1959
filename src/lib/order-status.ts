import type { OrderStatus } from "./order";

const LABELS: Record<OrderStatus, string> = {
  new: "Sipariş Alındı",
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
 * The order flow (2026-12): Sipariş Alındı → Onaylandı → Yolda → Teslim
 * Edildi; a pickup order has no "Yolda". "Hazırlanıyor" and "Teslime Hazır"
 * are no longer steps of their own: an order still in one of them (from
 * before) reads as "Onaylandı" on the customer's timeline and moves on from
 * there in one click. Their labels stay for the records that carry them.
 */
export const DELIVERY_TIMELINE: OrderStatus[] = ["new", "confirmed", "out_for_delivery", "delivered"];
export const PICKUP_TIMELINE: OrderStatus[] = ["new", "confirmed", "delivered"];

/** the former long flow — what update_order_status allows until migration 0026 */
export const LEGACY_DELIVERY_TIMELINE: OrderStatus[] = ["new", "confirmed", "preparing", "ready", "out_for_delivery", "delivered"];
export const LEGACY_PICKUP_TIMELINE: OrderStatus[] = ["new", "confirmed", "preparing", "ready", "delivered"];

/** the step of the short flow a status is shown at (preparing / ready -> confirmed) */
export function timelineStatus(status: OrderStatus): OrderStatus {
  return status === "preparing" || status === "ready" ? "confirmed" : status;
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
 * "short" is the 2026-12 flow (migration 0026); "legacy" is the one the
 * database allows before 0026, so the panel never offers a step the
 * database would refuse.
 */
export type OrderFlow = "short" | "legacy";

/** The single next step; null once delivered or cancelled. */
export function nextOrderStatus(
  status: OrderStatus,
  deliveryType: "delivery" | "pickup",
  flow: OrderFlow = "short",
): OrderStatus | null {
  if (flow === "legacy") {
    const timeline = deliveryType === "pickup" ? LEGACY_PICKUP_TIMELINE : LEGACY_DELIVERY_TIMELINE;
    const i = timeline.indexOf(status);
    return i >= 0 && i < timeline.length - 1 ? timeline[i + 1] : null;
  }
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
