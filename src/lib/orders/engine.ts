/**
 * Order engine — the seam between "payment succeeded" and a real order.
 *
 * `placeOrder()` takes the snake_case payload `buildOrderPayload()` already
 * produces (so the API route is a thin adapter) and writes through the
 * matching Supabase project (RPC `create_order`) or — only on a developer
 * machine without Supabase — the in-memory mock. There is no capacity hold:
 * no hourly order limit exists (SUPABASE_PLAN.md, D11).
 *
 * No payment provider is connected (D8): every order is created with
 * payment status "pending" — never "paid" without a provider confirmation —
 * and is marked `is_demo = true` here, whatever the payload says. Production
 * order intake is closed (§6.1), so demo orders only reach the test project.
 *
 * No Funda Puan is earned here, in any store: points are earned in the
 * database when a payment is confirmed (complete_order_payment, 0011) and a
 * demo order is never paid (D13). Points an order uses are reserved by
 * create_order itself; a demo order can't carry any.
 */

import { storedCardMessage } from "../birthday-card";
import { isPaymentMethod, type OrderSummary } from "../order";
import {
  createOrder as createOrderViaSupabase,
  expectedDataEnvironment,
  getOrderSummary,
  isSupabaseConfigured,
  supabaseRest,
} from "../supabase-server";
import { assertPersistentWrite } from "../persistence";
import { isFundaPointsActive } from "../funda-points/config";
import {
  memoryOrders,
  orderToSummary,
  type NewOrderInput,
  type StoredOrderItem,
} from "./repository";
import { canonicalOrderCode } from "./order-code";

type PayloadItem = {
  product_id?: unknown;
  product_slug?: unknown;
  product_name?: unknown;
  variant_id?: unknown;
  variant_label?: unknown;
  quantity?: unknown;
  unit_price?: unknown;
  total_price?: unknown;
  cake_message?: unknown;
  extras?: unknown;
  note?: unknown;
  customization?: unknown;
};

type OrderPayload = {
  client_request_id?: unknown;
  points_redeemed?: unknown;
  customer_user_id?: unknown;
  customer?: { full_name?: unknown; phone?: unknown; email?: unknown };
  delivery?: {
    type?: unknown;
    branch_slug?: unknown;
    zone_id?: unknown;
    date?: unknown;
    time_slot?: unknown;
    address?: unknown;
  };
  items?: PayloadItem[];
  subtotal?: unknown;
  delivery_fee?: unknown;
  discount?: unknown;
  total?: unknown;
  order_note?: unknown;
  recipient?: { full_name?: unknown; phone?: unknown; gift_note?: unknown; delivery_note?: unknown } | null;
  invoice?: Record<string, unknown> | null;
  payment_method?: unknown;
};

/**
 * Online order intake is closed in production until a payment provider is
 * connected and opening is approved separately (SUPABASE_PLAN.md, D2/D8,
 * §6.1). Decided only by the deployment (`VERCEL_ENV`), never by a request
 * field; opening it takes a code change, not an environment variable.
 */
export function isOrderIntakeOpen(): boolean {
  return expectedDataEnvironment() !== "production";
}

export class OrderIntakeClosedError extends Error {
  constructor() {
    super("ORDER_INTAKE_CLOSED: production order intake is not open");
    this.name = "OrderIntakeClosedError";
  }
}

const s = (v: unknown): string => (typeof v === "string" ? v : "");
const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);

/**
 * Writes an order `buildOrderPayload()` produced — branch, zone and amounts
 * are already the server's own. Never call it with browser input directly.
 */
export async function placeOrder(payload: unknown): Promise<OrderSummary> {
  if (!isOrderIntakeOpen()) throw new OrderIntakeClosedError();

  // every order is a demo order (D8) — set here, never taken from the payload
  const demoPayload = { ...((payload ?? {}) as Record<string, unknown>), is_demo: true };

  // Where the order may be written: the matching Supabase project, or — only on
  // a developer machine without Supabase — the in-memory mock. On Vercel this
  // throws PersistenceUnavailableError instead of "saving" into instance memory.
  const target = await assertPersistentWrite("orders");

  if (target === "database") {
    const summary = await createOrderViaSupabase(demoPayload);
    // D37: nothing left to pay -> completed on the server (gated; unreachable while points are off)
    const pl = demoPayload as Record<string, unknown>;
    if (isFundaPointsActive() && Number(pl.total) === 0 && Number(pl.points_redeemed ?? 0) > 0) {
      const { completePointsOnlyOrder } = await import("./payment");
      await completePointsOnlyOrder(summary.orderNumber);
    }
    return summary;
  }

  // ---- local demo / mock path (developer machine without Supabase) -------
  const p = demoPayload as OrderPayload;
  // no ledger in memory: a demo order never carries points (D13)
  if (n(p.points_redeemed) > 0) throw new Error("points_not_allowed_for_demo");
  const d = p.delivery ?? {};
  const type = s(d.type) === "pickup" ? "pickup" : "delivery";
  const branchId = s(d.branch_slug) || null;

  const items: StoredOrderItem[] = (Array.isArray(p.items) ? p.items : []).map((raw) => ({
    productId: s(raw.product_id),
    productSlug: s(raw.product_slug),
    productName: s(raw.product_name),
    variantId: raw.variant_id == null ? null : s(raw.variant_id) || null,
    variantLabel: raw.variant_label == null ? null : s(raw.variant_label) || null,
    quantity: n(raw.quantity),
    unitPrice: n(raw.unit_price),
    lineTotal: n(raw.total_price),
    cakeMessage: raw.cake_message == null ? null : s(raw.cake_message) || null,
    extras: Array.isArray(raw.extras) ? (raw.extras as string[]) : null,
    note: raw.note == null ? null : s(raw.note) || null,
    cardMessage: storedCardMessage(raw.customization),
  }));

  const rawAddress = d.address as Record<string, unknown> | null | undefined;
  const address =
    type === "delivery" && rawAddress
      ? {
          district: s(rawAddress.district),
          neighborhood: s(rawAddress.neighborhood),
          addressLine: s(rawAddress.address_line),
          building: s(rawAddress.building) || undefined,
          floor: s(rawAddress.floor) || undefined,
          apartment: s(rawAddress.apartment) || undefined,
          note: s(rawAddress.note) || undefined,
        }
      : null;

  const rec = p.recipient ?? null;
  const inv = p.invoice ?? null;
  const input: NewOrderInput = {
    clientRequestId: s(p.client_request_id) || null,
    branchId,
    deliveryZoneId: type === "delivery" ? s(d.zone_id) || null : null,
    fulfillmentType: type,
    // this flow is the web checkout; a future mobile app sets "mobile" here.
    salesChannel: "web",
    // the member, as buildOrderPayload set it from the verified session (null = guest)
    customerUserId: s(p.customer_user_id) || null,
    customer: {
      fullName: s(p.customer?.full_name),
      phone: s(p.customer?.phone),
      email: s(p.customer?.email),
    },
    address,
    recipient: rec && s(rec.full_name) && s(rec.phone) ? { fullName: s(rec.full_name), phone: s(rec.phone) } : null,
    giftNote: rec ? s(rec.gift_note) || null : null,
    deliveryNote: rec ? s(rec.delivery_note) || null : null,
    invoice:
      inv?.type === "corporate"
        ? { type: "corporate", companyName: s(inv.company_name), taxOffice: s(inv.tax_office), taxNumber: s(inv.tax_number), address: s(inv.address) || undefined }
        : inv?.type === "individual"
          ? { type: "individual" }
          : null,
    paymentMethod: isPaymentMethod(p.payment_method) ? p.payment_method : null,
    orderNote: s(p.order_note) || null,
    items,
    deliveryDate: s(d.date),
    deliverySlot: s(d.time_slot),
    subtotal: n(p.subtotal),
    deliveryFee: n(p.delivery_fee),
    discount: n(p.discount),
    total: n(p.total),
    // no payment was taken (D8) — a demo order is never recorded as paid
    paymentStatus: "pending",
    isDemo: true,
    orderStatus: "new",
  };

  // a demo order earns no Funda Puan (D13) — no award call here
  const stored = memoryOrders.create(input);
  return orderToSummary(stored);
}

/**
 * The order an earlier submit with this idempotency key created, if any —
 * checked before validating again, so a retried submit returns that order even
 * when a fee, the minimum or the slot changed since. Nothing is written.
 */
export async function findOrderByRequestId(clientRequestId: string): Promise<OrderSummary | null> {
  if (isSupabaseConfigured()) {
    const rows = await supabaseRest<{ order_number: string }[]>(
      `/orders?select=order_number&client_request_id=eq.${encodeURIComponent(clientRequestId)}&limit=1`,
    );
    return rows[0] ? getOrderSummary(rows[0].order_number) : null;
  }
  const row = memoryOrders.findByClientRequestId(clientRequestId);
  return row ? orderToSummary(row) : null;
}

/**
 * PII-free summary for /siparis-takip and /siparis-basarili. The code may be
 * typed any way ("gop48291", "GOP 48291", "fnd-20261218-e95b"): it is read as
 * the stored code; something that isn't a whole code finds nothing.
 */
export async function getPublicOrder(typed: string): Promise<OrderSummary | null> {
  const orderNumber = canonicalOrderCode(typed);
  if (!orderNumber) return null;
  if (isSupabaseConfigured()) {
    const { getOrderSummary } = await import("../supabase-server");
    return getOrderSummary(orderNumber);
  }
  const row = await memoryOrders.get(orderNumber);
  return row ? orderToSummary(row) : null;
}
