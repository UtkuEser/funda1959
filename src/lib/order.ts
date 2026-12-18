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
  customization: { message?: string; note?: string; extras: string[] };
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
  /**
   * Funda Puan the member wants to use (whole points, 1 = 1 TL, products
   * only). Advisory: the server checks the session, the product amount and
   * the balance, and refuses any while points are switched off (D41).
   */
  pointsToRedeem?: number;
};

export type CreateOrderResult =
  | { ok: true; order: OrderSummary }
  | { ok: false; error: string };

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

