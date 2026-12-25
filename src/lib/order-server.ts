/**
 * Server-side validation + pricing for POST /api/orders. Nothing the browser
 * sends is trusted beyond the customer's choices:
 *   - unit prices: the price Merkez stored for the product or the chosen size
 *     (`product_prices`, D5, D20), else the catalog's starting price
 *     (`src/lib/data.ts`); a product with sizes needs one of its sizes.
 *     Discount and delivery fee are decided here, the total is recomputed.
 *     Prices that can't be read answer 503 — never an older or catalog value;
 *   - a delivery order's branch and zone follow from the address
 *     (`resolveContextBranch`), the client's branch / zone fields are ignored;
 *   - date and slot are checked again at order time against the availability
 *     engine with this server's clock and the freshly read branch stock —
 *     opening hours, the branch's own slots, a window that has started, a
 *     passive product today (D44) — in Europe/Istanbul time.
 *   - delivery fee from the fee store (D15) — never the zone list; an unset
 *     fee refuses delivery, an unreadable one answers 503 (no older values);
 *   - discount: "4 Al 3 Öde" (`lib/campaigns/four-for-three.ts`) — decided here,
 *     from the lines this server re-priced and the campaign record the route
 *     read (its products, dates, state and branches, `offer`). The discount the
 *     browser showed never sets it; it is only compared: an order is not taken
 *     at a higher price than the customer saw (409, the cart is refreshed). The
 *     database re-checks total = products − discount − points + fee;
 *   - delivery minimum 500 TL on products − discount, fee excluded, pickup
 *     exempt (D14, `lib/order-rules.ts`);
 *   - the member an order belongs to comes from the route's verified session
 *     (`customerUserId`), never from the request body (D24);
 *   - Funda Puan (D33–D36): refused while points are off; otherwise members
 *     only, whole points, products only (never the fee), at most the product
 *     amount after discount and the balance the route read. The 500 TL
 *     minimum is checked BEFORE points. The database reserves the points
 *     with the order and checks all of this again.
 * Errors: 400 = malformed request, 409 = valid request the order can't be
 * fulfilled as asked (the message says why), 503 = prices or delivery fees
 * can't be read.
 */

import { allCatalogProducts, catalogWithHidden, getProductDetail, storefrontExtras } from "./data";
import { getBranch, listBranches } from "./branch";
import { findArea } from "./delivery/zones";
import { isAcceptedPaymentMethod, isPaymentMethod, paymentMethodFits, type OrderQuote } from "./order";
import { checkCardMessage, currentExtras } from "./birthday-card";
import { cardMessageAllowed, withdrawnExtra } from "./catalog/content";
import { deliveryMinimumShortfall, MIN_DELIVERY_ORDER_TL, roundMoney } from "./order-rules";
import { fourForThree } from "./campaigns/four-for-three";
import { offerCoversBranch, type FourForThreeOffer } from "./campaigns/offer";
import { formatTL } from "./cart-utils";
import {
  HORIZON_DAYS,
  getCartAvailability,
  isDeliveryTypeReason,
  reasonMessage,
  resolveContextBranch,
  type DeliveryContext,
  type ReasonCode,
} from "./availability";
import { addDaysISO, istanbulDateISO } from "./time/istanbul";
import { effectiveUnitPrice, priceRowsForCalculation } from "./pricing/prices";
import { maxRedeemablePoints } from "./funda-points/rules";
import { currentSizeKey, isRetiredSize } from "./catalog/weight";
import {
  ANKARA_DISTRICTS,
  DELIVERY_TIME_SLOTS,
  isValidEmail,
  isValidFullName,
  isValidPhone,
} from "./checkout-utils";

const BRANCH_SLUGS = listBranches().map((b) => b.slug);

export const PRICES_UNAVAILABLE_ERROR = "Ürün fiyatları şu an doğrulanamadı; tutar hesaplanamadı. Lütfen biraz sonra tekrar deneyin.";
const MAX_QTY = 20;

export type BuildResult =
  | { ok: true; payload: Record<string, unknown>; deliveryFeeState: "paid" | "free" | null }
  | { ok: false; status: 400 | 409 | 503; error: string; reason?: ReasonCode | null; code?: string };

/** Funda Puan as the route sees it: switched on, and the member's spendable balance (null = not read). */
export type OrderPointsContext = { active: boolean; available: number | null };

export const POINTS_DISABLED_ERROR = "Funda Puan kullanımı henüz açılmadı.";

/** the discount the customer saw is no longer given (the campaign changed or ended in between) */
export const CAMPAIGN_CHANGED = "CAMPAIGN_CHANGED";
const CAMPAIGN_CHANGED_ERROR =
  "4 Al 3 Öde kampanyası sepetiniz için az önce değişti; siparişiniz alınmadı. Lütfen güncel tutarı kontrol edip yeniden deneyin.";

const fail = (error: string): BuildResult => ({ ok: false, status: 400, error });
const unavailable = (error: string, reason: ReasonCode | null = null): BuildResult => ({ ok: false, status: 409, error, reason });
const str = (v: unknown): string => (typeof v === "string" ? v : "");
/** money in kuruş precision, so the database's sum checks match exactly */
const money = roundMoney;

/**
 * `customerUserId` — the signed-in member the order belongs to (D24), taken by
 * the route from the verified session; null for a guest. Nothing in `body`
 * can set or change it. `offer` — the running "4 Al 3 Öde" campaign as the
 * route read it from the database; null: it doesn't run, no discount.
 */
export function buildOrderPayload(
  body: unknown,
  {
    now = new Date(),
    customerUserId = null,
    points = { active: false, available: null },
    offer = null,
  }: { now?: Date; customerUserId?: string | null; points?: OrderPointsContext; offer?: FourForThreeOffer | null } = {},
): BuildResult {
  if (!body || typeof body !== "object") return fail("Geçersiz istek.");
  const b = body as Record<string, unknown>;

  /* ---- Funda Puan request (D33–D36, D41) ---- */
  const rawPoints = b.pointsToRedeem;
  const pointsRequested = rawPoints === undefined || rawPoints === null || rawPoints === 0 ? 0 : Number(rawPoints);
  if (!Number.isInteger(pointsRequested) || pointsRequested < 0 || pointsRequested > 1_000_000) {
    return fail("Funda Puan değeri geçersiz.");
  }
  if (pointsRequested > 0) {
    if (!points.active) return { ok: false, status: 409, error: POINTS_DISABLED_ERROR, code: "POINTS_DISABLED" };
    if (!customerUserId) {
      return { ok: false, status: 409, error: "Funda Puan yalnızca üye girişiyle kullanılabilir.", code: "POINTS_MEMBER_ONLY" };
    }
  }

  /* ---- customer ---- */
  const c = (b.customer ?? {}) as Record<string, unknown>;
  const fullName = str(c.fullName).trim();
  const phone = str(c.phone).trim();
  const email = str(c.email).trim();
  if (!isValidFullName(fullName)) return fail("Ad soyad geçersiz.");
  if (!isValidPhone(phone)) return fail("Telefon numarası geçersiz.");
  if (!isValidEmail(email)) return fail("E-posta adresi geçersiz.");

  /* ---- "Başkasına gönderiyorum" + invoice (0021) ---- */
  const extra = readRecipientAndInvoice(b);
  if (!extra.ok) return fail(extra.error);

  /* ---- payment method (0022): online only for every new order (2026-12) ---- */
  if (!isPaymentMethod(b.paymentMethod)) return fail("Lütfen bir ödeme yöntemi seçin.");
  if (!isAcceptedPaymentMethod(b.paymentMethod)) return fail("Siparişler yalnızca online ödeme ile alınmaktadır.");
  const paymentMethod = b.paymentMethod;

  /* ---- items (re-priced) ---- */
  const rawItems = Array.isArray(b.items) ? b.items : [];
  if (rawItems.length === 0) return fail("Sepetinizde ürün bulunmuyor.");

  // the prices of this request's read (refreshProductPrices, strict) — never a guess
  const prices = priceRowsForCalculation();
  if (!prices) return { ok: false, status: 503, error: PRICES_UNAVAILABLE_ERROR, reason: null };

  const items: Record<string, unknown>[] = [];
  const cartLines: { productId: string; productSlug: string; variantId: string | null; quantity: number }[] = [];
  // the re-priced lines — the input of the "4 Al 3 Öde" rule
  const pricedLines: { productId: string; unitPrice: number; quantity: number }[] = [];
  let subtotal = 0;

  for (const raw of rawItems) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const slug = str(r.productSlug);
    // the code products and the published panel products (D45) — never a draft,
    // never a product Merkez took off the site (D48)
    const product = allCatalogProducts().find((p) => p.slug === slug);
    if (!product) {
      const offSite = catalogWithHidden().find((p) => p.slug === slug);
      if (offSite) return unavailable(`${offSite.name} şu an satışta değil. Lütfen sepetinizden çıkarın.`, "PRODUCT_DISABLED");
      return fail("Geçersiz ürün.");
    }

    const quantity = Math.floor(Number(r.quantity));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > MAX_QTY) {
      return fail("Geçersiz ürün adedi.");
    }

    const detail = getProductDetail(slug);
    // a line from before 2026-12-18 may carry a former key of the 1 kg price ("kg"): read as "1kg"
    const variantId = r.variantId == null ? null : currentSizeKey(str(r.variantId)) || null;
    let variantLabel: string | null = null;

    if (variantId) {
      const variant = detail?.variants.find((v) => v.id === variantId);
      // a size no longer sold (1.5 kg): the customer chooses again — never priced as another weight
      if (!variant && isRetiredSize(variantId)) return fail(`${product.name}: seçtiğiniz gramaj artık sunulmuyor. Lütfen ürün sayfasından yeni bir gramaj seçin.`);
      if (!variant) return fail("Geçersiz ürün seçeneği.");
      variantLabel = variant.label;
    } else if ((detail?.variants.length ?? 0) > 0) {
      // D20: sizes are priced one by one — there is no price "without a size"
      return fail("Ürün için bir boyut seçin.");
    }

    let unitPrice = effectiveUnitPrice(product, variantId, prices) ?? Number.NaN;
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) return fail("Ürün fiyatı belirlenemedi.");
    unitPrice = money(unitPrice);

    const totalPrice = money(unitPrice * quantity);
    subtotal = money(subtotal + totalPrice);

    // a former extra name (an older cart: "Doğum Günü Kartı") is kept under its current one
    const extras = currentExtras(Array.isArray(r.extras) ? r.extras.filter((x): x is string => typeof x === "string") : []);
    const cakeMessage = str(r.cakeMessage).trim();
    const note = str(r.note).trim();
    // what the panel says about this product's extras (0029); without it, its category decides
    const content = storefrontExtras()[product.id]?.content;
    const gone = withdrawnExtra(extras, content);
    if (gone) return fail(`${product.name}: “${gone}” seçeneği artık sunulmuyor. Lütfen sepetinizde ürünü düzenleyin.`);
    const card = checkCardMessage({ raw: r.cardMessage, allowed: cardMessageAllowed(product.categorySlug, content), extras, productName: product.name });
    if (!card.ok) return fail(card.error);
    const cardMessage = card.message;

    items.push({
      product_id: product.id,
      product_slug: product.slug,
      product_name: product.name,
      variant_id: variantId,
      variant_label: variantLabel,
      quantity,
      unit_price: unitPrice,
      total_price: totalPrice,
      cake_message: cakeMessage || null,
      customization:
        cakeMessage || note || extras.length > 0 || cardMessage
          ? { message: cakeMessage || null, note: note || null, extras, ...(cardMessage ? { card_message: cardMessage } : {}) }
          : null,
      extras: extras.length > 0 ? extras : null,
      note: note || null,
    });
    cartLines.push({ productId: product.id, productSlug: product.slug, variantId, quantity });
    pricedLines.push({ productId: product.id, unitPrice, quantity });
  }

  /* ---- delivery: form ---- */
  const d = (b.delivery ?? {}) as Record<string, unknown>;
  const type = str(d.type);
  if (type !== "delivery" && type !== "pickup") return fail("Teslimat türü geçersiz.");
  if (!paymentMethodFits(paymentMethod, type)) {
    return fail("Seçilen ödeme yöntemi bu teslimat türüne uymuyor. Lütfen ödeme yöntemini yeniden seçin.");
  }

  const date = str(d.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("Teslimat tarihi geçersiz.");

  const timeSlot = str(d.timeSlot);
  if (!DELIVERY_TIME_SLOTS.includes(timeSlot)) return fail("Teslimat saati geçersiz.");
  const slotStart = timeSlot.slice(0, 5); // "10:00 – 11:00" -> "10:00"

  let context: DeliveryContext;
  let address: Record<string, unknown> | null = null;

  if (type === "pickup") {
    // pickup: the customer picks the store
    const branchSlug = str(d.branchSlug);
    if (!branchSlug) return fail("Bir mağaza seçin.");
    if (!BRANCH_SLUGS.includes(branchSlug)) return fail("Mağaza seçimi geçersiz.");
    context = { fulfillmentType: "pickup", district: null, neighborhood: null, deliveryZoneId: null, branchId: branchSlug };
  } else {
    // delivery: the branch follows from the address — d.branchSlug is ignored
    const a = (d.address ?? null) as Record<string, unknown> | null;
    if (!a) return fail("Teslimat adresi gerekli.");
    const district = str(a.district).trim();
    const neighborhood = str(a.neighborhood).trim();
    const addressLine = str(a.addressLine).trim();
    if (!ANKARA_DISTRICTS.includes(district)) return fail("İlçe geçersiz.");
    if (neighborhood.length < 2) return fail("Mahalle bilgisi gerekli.");
    if (addressLine.length < 10) return fail("Açık adres bilgisi gerekli.");
    address = {
      district,
      neighborhood,
      address_line: addressLine,
      building: str(a.building).trim() || null,
      floor: str(a.floor).trim() || null,
      apartment: str(a.apartment).trim() || null,
      note: str(a.note).trim() || null,
    };
    context = { fulfillmentType: "delivery", district, neighborhood, deliveryZoneId: null, branchId: null };
  }

  /* ---- delivery: availability at order time (Europe/Istanbul) ---- */
  const today = istanbulDateISO(now);
  if (date < today) return unavailable("Seçilen teslimat tarihi geçmişte kaldı. Lütfen yeni bir tarih seçin.", "DATE_UNAVAILABLE");
  if (date > addDaysISO(today, HORIZON_DAYS - 1)) return unavailable("Seçilen teslimat tarihi için henüz sipariş alınmıyor.", "DATE_UNAVAILABLE");

  const resolved = resolveContextBranch(context);
  if (!resolved.ok) {
    // fees unreadable: a service problem, not "this can't be delivered"
    if (resolved.reason === "DELIVERY_INFO_UNAVAILABLE") {
      return { ok: false, status: 503, error: reasonMessage(resolved.reason), reason: resolved.reason };
    }
    return unavailable(reasonMessage(resolved.reason), resolved.reason);
  }
  // D50: the address carries the area's own names (the database checks the order's address is its area)
  if (address && context.fulfillmentType === "delivery") {
    const area = findArea(context.district, context.neighborhood);
    if (area) address = { ...address, district: area.district, neighborhood: area.neighborhood };
  }

  const cart = getCartAvailability({ context, items: cartLines, date, slotStart, now });
  if (!cart.available) {
    const slot = cart.slots.find((s) => s.startTime === slotStart);
    // a product handed over one way only (panel): the customer needs to know which one it is
    const wrongWay = cart.itemIssues.find((i) => isDeliveryTypeReason(i.reason));
    if (wrongWay) return unavailable(`${wrongWay.productName}: ${reasonMessage(wrongWay.reason)}`, wrongWay.reason);
    const reason = cart.itemIssues[0]?.reason ?? slot?.reason ?? null;
    if (!slot && !cart.itemIssues.length) {
      return unavailable("Seçilen teslimat saati bu mağaza için tanımlı değil.", "NO_SLOTS_DEFINED");
    }
    return unavailable(reasonMessage(reason) || "Seçilen tarih ve saat bu sipariş için uygun değil.", reason);
  }

  /* ---- totals (server-owned) ---- */
  // "4 Al 3 Öde": one free per full four of the campaign's products, from the server's own
  // prices and the campaign record; only for the branches it is meant for
  const covered = new Set(offer && offerCoversBranch(offer, resolved.branch.id) ? offer.productIds : []);
  const discount = money(
    Math.min(subtotal, fourForThree(pricedLines.map((l) => ({ eligible: covered.has(l.productId), unitPrice: l.unitPrice, quantity: l.quantity }))).discount),
  );
  // the customer agreed to the amount with this discount: less than that is asked again, never taken silently
  if (typeof b.shownDiscount === "number" && Number.isFinite(b.shownDiscount) && money(b.shownDiscount) > discount) {
    return { ok: false, status: 409, error: CAMPAIGN_CHANGED_ERROR, code: CAMPAIGN_CHANGED };
  }

  // D14: delivery minimum on products − discount; the fee doesn't count; pickup exempt
  const shortfall = deliveryMinimumShortfall(type, subtotal, discount);
  if (shortfall > 0) {
    return unavailable(
      `Adrese teslim için minimum sipariş tutarı ${formatTL(MIN_DELIVERY_ORDER_TL)} (indirim sonrası ürün toplamı, teslimat ücreti hariç). ` +
        `${formatTL(shortfall)} daha ekleyin veya mağazadan teslim alın.`,
      "BELOW_MINIMUM",
    );
  }

  // D15: the zone's fee from the fee store (0 only when explicitly free)
  const deliveryFee = type === "delivery" ? money(resolved.deliveryFee) : 0;

  // D36: points pay products only, up to the whole product amount, within the balance
  if (pointsRequested > 0) {
    const byProducts = maxRedeemablePoints({ subtotal, discount }, Number.MAX_SAFE_INTEGER);
    if (pointsRequested > byProducts) {
      return {
        ok: false,
        status: 409,
        error: `Bu siparişte en fazla ${byProducts} Funda Puan kullanılabilir (ürün tutarı; teslimat ücreti puanla ödenmez).`,
        code: "POINTS_EXCEED_PRODUCTS",
      };
    }
    if (points.available === null || pointsRequested > points.available) {
      return { ok: false, status: 409, error: "Funda Puan bakiyeniz bu tutar için yeterli değil.", code: "POINTS_INSUFFICIENT" };
    }
  }
  const total = money(subtotal - discount - pointsRequested + deliveryFee);

  const clientRequestId = str(b.clientRequestId).slice(0, 64) || null;

  return {
    ok: true,
    payload: {
      client_request_id: clientRequestId,
      sales_channel: "web",
      customer_user_id: customerUserId,
      customer: { full_name: fullName, phone, email },
      delivery: {
        type,
        branch_slug: resolved.branch.slug,
        zone_id: resolved.zoneId,
        date,
        time_slot: timeSlot,
        address,
      },
      items,
      subtotal,
      delivery_fee: deliveryFee,
      discount,
      points_redeemed: pointsRequested,
      total,
      order_note: str(b.orderNote).trim() || null,
      recipient: extra.recipient,
      invoice: extra.invoice,
      payment_method: paymentMethod,
    },
    deliveryFeeState: resolved.deliveryFeeState,
  };
}

/** The figures of a built payload, for the payment screen (POST /api/orders/quote). */
export function quoteFromPayload(payload: Record<string, unknown>, deliveryFeeState: "paid" | "free" | null): OrderQuote {
  const d = payload.delivery as { type: "delivery" | "pickup"; branch_slug: string };
  const items = payload.items as {
    product_name: string;
    variant_label: string | null;
    quantity: number;
    unit_price: number;
    total_price: number;
  }[];
  return {
    deliveryType: d.type,
    deliveryFeeState,
    branchName: getBranch(d.branch_slug)?.name ?? null,
    lines: items.map((i) => ({
      productName: i.product_name,
      variantLabel: i.variant_label,
      quantity: i.quantity,
      unitPrice: i.unit_price,
      lineTotal: i.total_price,
    })),
    subtotal: payload.subtotal as number,
    deliveryFee: payload.delivery_fee as number,
    discount: payload.discount as number,
    pointsRedeemed: (payload.points_redeemed as number | undefined) ?? 0,
    total: payload.total as number,
  };
}

/* -------------------------------------------------------------------------- */
/* Recipient ("Başkasına gönderiyorum") + invoice — orders columns of 0021     */
/* -------------------------------------------------------------------------- */

export const NOTE_MAX = 300;

type RecipientPayload = { full_name: string; phone: string; gift_note: string | null; delivery_note: string | null };
type InvoicePayload =
  | { type: "individual" }
  | { type: "corporate"; company_name: string; tax_office: string; tax_number: string; address: string | null };

/**
 * Both optional. A recipient needs a name and a phone (the database refuses
 * one without the other); notes are short. A corporate invoice needs the
 * company's title, tax office and a 10-digit tax number (11 digits: a sole
 * proprietor's T.C. number).
 */
export function readRecipientAndInvoice(
  b: Record<string, unknown>,
): { ok: true; recipient: RecipientPayload | null; invoice: InvoicePayload | null } | { ok: false; error: string } {
  let recipient: RecipientPayload | null = null;
  if (b.recipient != null) {
    if (typeof b.recipient !== "object") return { ok: false, error: "Alıcı bilgisi geçersiz." };
    const r = b.recipient as Record<string, unknown>;
    const fullName = str(r.fullName).trim();
    const phone = str(r.phone).trim();
    const giftNote = str(r.giftNote).trim();
    const deliveryNote = str(r.deliveryNote).trim();
    if (!isValidFullName(fullName)) return { ok: false, error: "Alıcının adını ve soyadını girin." };
    if (!isValidPhone(phone)) return { ok: false, error: "Alıcının telefon numarası geçersiz." };
    if (giftNote.length > NOTE_MAX) return { ok: false, error: `Hediye kartı notu en fazla ${NOTE_MAX} karakter olabilir.` };
    if (deliveryNote.length > NOTE_MAX) return { ok: false, error: `Teslimat notu en fazla ${NOTE_MAX} karakter olabilir.` };
    recipient = { full_name: fullName, phone, gift_note: giftNote || null, delivery_note: deliveryNote || null };
  }

  let invoice: InvoicePayload | null = null;
  if (b.invoice != null) {
    const v = (typeof b.invoice === "object" ? b.invoice : {}) as Record<string, unknown>;
    if (v.type === "individual") invoice = { type: "individual" };
    else if (v.type === "corporate") {
      const companyName = str(v.companyName).trim();
      const taxOffice = str(v.taxOffice).trim();
      const taxNumber = str(v.taxNumber).replace(/\s/g, "");
      const address = str(v.address).trim();
      if (companyName.length < 2 || companyName.length > 160) return { ok: false, error: "Fatura için firma unvanını girin." };
      if (taxOffice.length < 2 || taxOffice.length > 80) return { ok: false, error: "Fatura için vergi dairesini girin." };
      if (!/^\d{10,11}$/.test(taxNumber)) return { ok: false, error: "Vergi numarası 10, T.C. kimlik numarası 11 haneli olmalıdır." };
      if (address.length > NOTE_MAX) return { ok: false, error: "Fatura adresi çok uzun." };
      invoice = { type: "corporate", company_name: companyName, tax_office: taxOffice, tax_number: taxNumber, address: address || null };
    } else return { ok: false, error: "Fatura bilgisi geçersiz." };
  }
  return { ok: true, recipient, invoice };
}
