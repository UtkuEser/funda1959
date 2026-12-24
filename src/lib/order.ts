/**
 * Order types.
 *
 * `OrderDraft` = the shape the checkout form assembles before submit.
 * `CreateOrderRequest` = what the client POSTs to /api/orders.
 * `OrderSummary` / persistence types = the real, server-owned order.
 * These are deliberately kept separate.
 */

export type CheckoutAddress = {
  district: string;
  neighborhood: string;
  addressLine: string;
  building?: string;
  floor?: string;
  apartment?: string;
  note?: string;
};

export type OrderCustomer = {
  fullName: string;
  phone: string;
  email: string;
};

export type OrderItem = {
  productId: string;
  slug: string;
  productName: string;
  image: string;
  variantLabel: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  customization: { message?: string; note?: string; extras: string[]; cardMessage?: string };
};

export type OrderDelivery = {
  type: "delivery" | "pickup";
  branch?: string;
  address?: CheckoutAddress;
  date: string;
  timeSlot: string;
  deliveryFee: number;
};

/**
 * "Başkasına gönderiyorum": the person who receives the order, kept apart
 * from the customer who places it (orders.recipient_name / recipient_phone,
 * gift_note, delivery_note — migration 0021).
 */
export type OrderRecipient = {
  fullName: string;
  phone: string;
  /** printed on the gift card */
  giftNote?: string;
  /** for the courier / the store */
  deliveryNote?: string;
};

/** Invoice details (orders.invoice, 0021). Individual = the customer's own name. */
export type OrderInvoice =
  | { type: "individual" }
  | { type: "corporate"; companyName: string; taxOffice: string; taxNumber: string; address?: string };

/**
 * How the customer pays (orders.payment_method, 0022) — kept apart from the
 * payment status: a demo order is never "paid", whatever the method.
 * Cash on delivery is for address orders, pay at store for pickup.
 */
export type PaymentMethod = "online" | "cash_on_delivery" | "pay_at_store";

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  online: "Online Ödeme",
  cash_on_delivery: "Kapıda Ödeme",
  // customer-facing name is "Kapıda Ödeme" for pickup too (2026-12); value stays pay_at_store
  pay_at_store: "Kapıda Ödeme",
};

/**
 * What a new order may use: online only, delivery and pickup alike
 * (2026-12). The other methods stay readable for older orders' history.
 */
export const ACCEPTED_PAYMENT_METHODS: readonly PaymentMethod[] = ["online"];
export function isAcceptedPaymentMethod(v: unknown): v is PaymentMethod {
  return (ACCEPTED_PAYMENT_METHODS as readonly unknown[]).includes(v);
}

export function isPaymentMethod(v: unknown): v is PaymentMethod {
  return v === "online" || v === "cash_on_delivery" || v === "pay_at_store";
}

/** the method suits the fulfilment (same rule as orders_payment_method_fits_delivery, 0022) */
export function paymentMethodFits(m: PaymentMethod, type: "delivery" | "pickup"): boolean {
  return m === "online" || (m === "cash_on_delivery" && type === "delivery") || (m === "pay_at_store" && type === "pickup");
}

/** Pre-submit form assembly (client-side only, not persisted). */
export type OrderDraft = {
  customer: OrderCustomer;
  items: OrderItem[];
  delivery: OrderDelivery;
  subtotal: number;
  discount: number;
  total: number;
  orderNote?: string;
};

/* -------------------------------------------------------------------------- */
/* Persistence model                                                          */
/* -------------------------------------------------------------------------- */

/** Where the order was placed from — Funda Puan only accrues for "web"/"mobile". */
export type SalesChannel = "web" | "mobile" | "store";

export type OrderStatus =
  | "new"
  | "confirmed"
  | "preparing"
  | "ready"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

/**
 * An order number as customers see it: the branch code (0021, GOP-48291 —
 * 5 digits, 6 once a branch's 5-digit codes run low) or an older FND code.
 */
export function isOrderNumber(v: unknown): v is string {
  return typeof v === "string" && /^(?:FND-[0-9A-Z-]{6,24}|[A-Z]{3}-\d{5,8})$/.test(v);
}

/** Non-sensitive order info — safe to render on the confirmation page. */
export type OrderSummary = {
  orderNumber: string;
  status: OrderStatus;
  deliveryType: "delivery" | "pickup";
  deliveryDate: string;
  deliveryTimeSlot: string;
  branchName: string | null;
  total: number;
  /** demo / test order (no payment taken) — set by the server, never by the client */
  isDemo: boolean;
};

/* -------------------------------------------------------------------------- */
/* API contract — POST /api/orders                                            */
/* -------------------------------------------------------------------------- */

export type CreateOrderRequestItem = {
  productId: string;
  productSlug: string;
  productName: string;
  variantId: string | null;
  variantLabel: string | null;
  quantity: number;
  /** advisory only — the server re-prices from its own product data */
  unitPrice: number;
  cakeMessage?: string;
  extras?: string[];
  note?: string;
  /** "Kutlama Kartı" message (lib/birthday-card.ts) */
  cardMessage?: string;
};

export type CreateOrderRequest = {
  clientRequestId: string;
  customer: OrderCustomer;
  delivery: {
    type: "delivery" | "pickup";
    branchSlug: string | null;
    date: string;
    timeSlot: string;
    address: CheckoutAddress | null;
  };
  items: CreateOrderRequestItem[];
  orderNote?: string;
  /** someone else receives the order (optional) */
  recipient?: OrderRecipient;
  /** invoice details (optional; individual when left out) */
  invoice?: OrderInvoice;
  /** how the customer will pay — required, the customer chooses it */
  paymentMethod: PaymentMethod;
  /**
   * Funda Puan the member wants to use (whole points, 1 = 1 TL, products
   * only). Advisory: the server checks the session, the product amount and
   * the balance, and refuses any while points are switched off (D41).
   */
  pointsToRedeem?: number;
  /**
   * The "4 Al 3 Öde" discount the customer saw. It never sets the amount: the
   * server decides the discount itself and only refuses to take the order
   * with a smaller one than this (`code: "CAMPAIGN_CHANGED"`).
   */
  shownDiscount?: number;
};

export type CreateOrderResult =
  | { ok: true; order: OrderSummary }
  | { ok: false; error: string; code?: string | null };

/**
 * POST /api/orders/quote — the server's own figures for a CreateOrderRequest,
 * computed by the same code as POST /api/orders (nothing is written). The
 * payment screen shows these, so its total is the order's total.
 */
export type OrderQuote = {
  deliveryType: "delivery" | "pickup";
  /** D15: "paid" / "free" for delivery, null for pickup */
  deliveryFeeState: "paid" | "free" | null;
  branchName: string | null;
  lines: { productName: string; variantLabel: string | null; quantity: number; unitPrice: number; lineTotal: number }[];
  /** products only */
  subtotal: number;
  deliveryFee: number;
  discount: number;
  /** Funda Puan applied to the products (1 puan = 1 TL); 0 while points are off */
  pointsRedeemed: number;
  /** what is paid: products − discount − points + delivery fee */
  total: number;
};

export type OrderQuoteResult =
  | { ok: true; quote: OrderQuote }
  | { ok: false; error: string; reason?: string | null };

