"use client";

import { CARD_OPTION } from "@/lib/birthday-card";
import { isServiceArea } from "@/lib/customers/validation";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Container } from "@/components/shared/Container";
import { EmptyCart } from "@/components/cart/EmptyCart";
import { clearCart } from "@/lib/cart";
import { useCart } from "@/lib/use-cart";
import { formatTL, subtotal } from "@/lib/cart-utils";
import { isValidEmail, isValidFullName, isValidPhone } from "@/lib/checkout-utils";
import type { CreateOrderRequest, CreateOrderResult } from "@/lib/order";
import type { AccountAddress, CheckoutMember } from "@/lib/account-service";
import { maxRedeemablePoints } from "@/lib/funda-points";
import { refreshCartPrices, useCartPriceSync } from "@/lib/pricing/use-cart-prices";
import { cartDeliveryPlan } from "@/lib/cart-fulfillment";
import { useCartOffer } from "@/lib/campaigns/cart-offer";
import { resolveZone } from "@/lib/delivery/zones";
import { useDelivery } from "@/lib/delivery/context";
import { useDeliveryFee } from "@/lib/delivery/use-delivery-fee";
import { HORIZON_DAYS, isDeliveryTypeReason, reasonMessage, type CartAvailabilityResult, type DeliveryContext } from "@/lib/availability";
import { slotHasStarted } from "@/lib/delivery/slots";
import { addDaysISO, istanbulDateISO } from "@/lib/time/istanbul";
import { useNow } from "@/lib/time/use-now";
import { MIN_DELIVERY_ORDER_TL, deliveryMinimumShortfall } from "@/lib/order-rules";
import { LEGAL_CONSENT_ACTIVE } from "@/lib/legal/consent";
import { useCartFlow } from "@/components/cart/CartFlowProvider";
import { CartSuggestions } from "@/components/cart/CartSuggestions";
import { EMPTY_ORDER_CONSENT, OrderConsents, type OrderConsentValue } from "@/components/legal/ConsentGroups";
import { FundaPointsRedeem } from "./FundaPointsRedeem";
import { CheckoutSummary, MobileSummary } from "./CheckoutSummary";
import { TextAreaField } from "./fields";
import {
  AddressSection,
  ContactSection,
  DeliveryOverview,
  InvoiceSection,
  NOTE_MAX,
  PaymentMethodSection,
  RecipientSection,
  type AddressErrors,
  type AddressFields,
  type ContactErrors,
  type ContactInfo,
  type InvoiceErrors,
  type InvoiceValue,
  type RecipientErrors,
  type RecipientValue,
} from "./sections";

export type { ContactErrors, ContactInfo } from "./sections";

/**
 * Checkout on one page (2026-12 brief): contact, the delivery chosen on the
 * product pages (summary + "Değiştir", never asked again), the open address
 * (delivery only), "başkasına gönderiyorum", invoice, payment, agreements,
 * the summary and "Siparişi Tamamla". Method, district / neighbourhood and
 * the pickup store are the shared delivery context; the day + window is the
 * cart's shipping time. Membership is optional. A member's saved details and
 * addresses fill the form only on the customer's click, and the account is
 * never changed from here.
 *
 * Payment is not integrated yet: "Siparişi Tamamla" checks everything and
 * says so; local / Preview also offer the demo order (no payment, D8).
 */

/** "Gönderim Zamanı": the cart's shipping time and whether the order can go out then. */
type ShippingTime = {
  date: string | null;
  slotLabel: string | null;
  mixed: boolean;
  status: "ok" | "pending" | "checking" | "blocked";
  problem: string | null;
};

const EMPTY_ADDRESS: AddressFields = { addressLine: "", building: "", floor: "", apartment: "", note: "" };
const EMPTY_RECIPIENT: RecipientValue = { enabled: false, fullName: "", phone: "", giftNote: "", deliveryNote: "" };
const EMPTY_INVOICE: InvoiceValue = { type: "individual", companyName: "", taxOffice: "", taxNumber: "", address: "" };

// the page's order — the first invalid one is scrolled to and focused
const FIELD_ORDER = [
  "fullName",
  "phone",
  "email",
  "shipTime",
  "addressLine",
  "recipientName",
  "recipientPhone",
  "giftNote",
  "deliveryNote",
  "companyName",
  "taxOffice",
  "taxNumber",
  "invoiceAddress",
  "order-preinfo",
  "order-distance-sales",
];


const slotStartOf = (label: string | null) => label?.match(/(\d{2}:\d{2})/)?.[1];

/** names for the button's checklist */
const FIELD_LABEL: Record<string, string> = {
  fullName: "Ad Soyad",
  phone: "Telefon",
  email: "E-posta",
  addressLine: "Açık adres",
  recipientName: "Alıcı adı",
  recipientPhone: "Alıcı telefonu",
  giftNote: "Hediye notu",
  deliveryNote: "Teslimat notu",
  companyName: "Firma unvanı",
  taxOffice: "Vergi dairesi",
  taxNumber: "Vergi / T.C. kimlik no",
  invoiceAddress: "Fatura adresi",
  "order-preinfo": "Ön Bilgilendirme onayı",
  "order-distance-sales": "Mesafeli Satış onayı",
};

type Blocker = {
  key: string;
  text: string;
  /** a field id to take the customer to */
  target?: string;
  href?: string;
  action?: string;
  /** the missing / invalid fields: marked on the page when followed */
  fields?: boolean;
  /** a check still running — no action, it clears itself */
  busy?: boolean;
};

function focusField(id: string) {
  const el = document.getElementById(id);
  el?.scrollIntoView({ behavior: "smooth", block: "center" });
  if (el instanceof HTMLElement) el.focus({ preventScroll: true });
}

/**
 * The order's idempotency key (clientRequestId) is kept for the tab while the
 * cart, method and time stay the same: a refresh, "back" or a retry after a
 * dropped connection sends the same key, and the server returns the order it
 * already made instead of a second one (unique index + lock, 0001/0007).
 */
const REQUEST_KEY = "funda-checkout-request";
function requestSignature(items: { productId: string; selectedVariant?: string | null; quantity: number }[], method: string, date: string | null, slot: string | null) {
  return JSON.stringify([method, date, slot, items.map((i) => [i.productId, i.selectedVariant ?? "", i.quantity])]);
}
function orderRequestId(signature: string): string {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(REQUEST_KEY) ?? "null") as { id?: string; sig?: string } | null;
    if (saved?.id && saved.sig === signature) return saved.id;
  } catch {
    /* storage unavailable — a fresh key for this page */
  }
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    window.sessionStorage.setItem(REQUEST_KEY, JSON.stringify({ id, sig: signature }));
  } catch {
    /* kept in memory only */
  }
  return id;
}
function forgetOrderRequestId() {
  try {
    window.sessionStorage.removeItem(REQUEST_KEY);
  } catch {
    /* nothing stored */
  }
}

function Breadcrumb() {
  return (
    <nav className="flex flex-wrap items-center gap-1.5 font-sans text-[12px] text-taupe">
      <Link href="/" className="hover:text-burgundy">
        Ana Sayfa
      </Link>
      <span>/</span>
      <Link href="/sepet" className="hover:text-burgundy">
        Sepet
      </Link>
      <span>/</span>
      <span className="text-warm-brown">Ödeme</span>
    </nav>
  );
}

const without = <T extends object>(o: T, keys: string[]): T => {
  const next = { ...o } as Record<string, unknown>;
  for (const k of keys) delete next[k];
  return next as T;
};

export function CheckoutPage({
  member = null,
  demoOrdersEnabled = false,
  extrasEnabled = true,
}: {
  member?: CheckoutMember | null;
  demoOrdersEnabled?: boolean;
  /** the database stores a recipient and an invoice (0021); otherwise those sections are not shown */
  extrasEnabled?: boolean;
}) {
  const router = useRouter();
  const items = useCart();
  const { context, isHydrated, setDeliveryAddress, rememberTime, areasReady } = useDelivery();
  const { changeDeliveryTime } = useCartFlow();

  const [contact, setContact] = useState<ContactInfo>({ fullName: "", phone: "", email: "" });
  const [address, setAddress] = useState<AddressFields>(EMPTY_ADDRESS);
  const [savedAddressId, setSavedAddressId] = useState<string | null>(null);
  const [savedOpen, setSavedOpen] = useState(false);
  const [recipient, setRecipient] = useState<RecipientValue>(EMPTY_RECIPIENT);
  const [invoice, setInvoice] = useState<InvoiceValue>(EMPTY_INVOICE);
  // no default: the customer picks the payment method themselves
  const [consent, setConsent] = useState<OrderConsentValue>(EMPTY_ORDER_CONSENT);
  const [orderNote, setOrderNote] = useState("");
  const [showNote, setShowNote] = useState(false);

  const [contactErrors, setContactErrors] = useState<ContactErrors>({});
  const [addressErrors, setAddressErrors] = useState<AddressErrors>({});
  const [recipientErrors, setRecipientErrors] = useState<RecipientErrors>({});
  const [invoiceErrors, setInvoiceErrors] = useState<InvoiceErrors>({});
  const [consentErrors, setConsentErrors] = useState<Partial<Record<keyof OrderConsentValue, string>>>({});
  const [showErrorHint, setShowErrorHint] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [paymentPending, setPaymentPending] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const requestIdRef = useRef("");
  // set synchronously: a second click in the same frame sees it before `submitting` re-renders
  const inFlight = useRef(false);

  const pointsInfo = member?.points ?? null;
  const [pointsWanted, setPointsWanted] = useState(0);

  const now = useNow();
  const todayISO = now ? istanbulDateISO(now) : "";

  const pickup = context.fulfillmentType === "pickup";
  const district = context.district ?? "";
  const neighborhood = context.neighborhood ?? "";
  const plan = cartDeliveryPlan(items);

  /* ---------------------------------------------------------------- address */

  /** a member picks a saved address: its area goes to the shared context (branch, fee, stock and time are checked again), the rest to the form */
  const pickSaved = (a: AccountAddress) => {
    if (a.district !== district || a.neighborhood !== neighborhood) setDeliveryAddress(a.district, a.neighborhood);
    setAddress({ addressLine: a.addressLine, building: a.building ?? "", floor: a.floor ?? "", apartment: a.apartment ?? "", note: a.note ?? "" });
    setSavedAddressId(a.id);
    setSavedOpen(false);
    setAddressErrors({});
  };

  /**
   * "Kayıtlı Bilgilerimle Doldur" (members only): the profile's name, phone
   * and e-mail, and for delivery a saved address — the one in the area already
   * chosen, else the default, else the first one delivered to. Everything stays
   * editable; nothing is saved back to the account.
   */
  const [filled, setFilled] = useState(false);
  const fillFromAccount = (auto = false) => {
    if (!member) return;
    const p = member.profile;
    // on arrival only empty fields are filled; the button overwrites
    setContact((c) =>
      auto
        ? { fullName: c.fullName || p.fullName, phone: c.phone || p.phone, email: c.email || p.email }
        : { ...c, fullName: p.fullName, phone: p.phone, email: p.email },
    );
    setContactErrors((e) => without(e, ["fullName", "phone", "email"]));
    if (!pickup) {
      const served = member.addresses.filter((a) => !areasReady || isServiceArea(a.district, a.neighborhood));
      const sameArea = served.find((a) => a.district === district && a.neighborhood === neighborhood);
      // on arrival the area the customer chose is never changed: only an address in it (or, with no area yet, the default)
      const pick = auto
        ? (sameArea ?? (!district ? (served.find((a) => a.isDefault) ?? served[0]) : undefined))
        : (sameArea ?? served.find((a) => a.isDefault) ?? served[0]);
      if (pick && !(auto && address.addressLine)) pickSaved(pick);
    }
    setFilled(true);
  };

  // members: the saved details are filled on arrival (still editable; nothing is saved back)
  const autoFilled = useRef(false);
  useEffect(() => {
    if (!member || !isHydrated || autoFilled.current) return;
    autoFilled.current = true;
    fillFromAccount(true);
    // runs once, when the stored area is known
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member, isHydrated]);

  // a changed address / method -> the cart is checked for it: serving branch, delivery fee and products offered there
  const regionKey = isHydrated ? `${context.fulfillmentType}|${district}|${neighborhood}` : null;
  const lastBranch = useRef<string | null>(null);
  const firstRegion = useRef(true);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  });
  const [regionNotice, setRegionNotice] = useState<string | null>(null);
  useEffect(() => {
    if (regionKey === null) return;
    const cart = itemsRef.current;
    if (firstRegion.current) {
      firstRegion.current = false;
      lastBranch.current = resolveZone(district, neighborhood)?.branchId ?? cart[0]?.branch ?? null;
    }
    if (pickup || !district || !neighborhood || cart.length === 0) {
      setRegionNotice(null);
      return;
    }
    const ctrl = new AbortController();
    fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "cart",
        context: { fulfillmentType: "delivery", district, neighborhood, deliveryZoneId: null, branchId: null },
        items: cart.map((i) => ({ productId: i.productId, productSlug: i.slug, variantId: i.selectedVariant, quantity: i.quantity })),
      }),
      signal: ctrl.signal,
    })
      .then((r) => r.json() as Promise<CartAvailabilityResult>)
      .then((res) => {
        const noBranch = res.itemIssues.find((i) => i.productId === "*");
        if (noBranch || !res.branchId) {
          lastBranch.current = null;
          setRegionNotice(reasonMessage(noBranch?.reason ?? "DELIVERY_ZONE_NOT_FOUND"));
          return;
        }
        const parts: string[] = [];
        if (lastBranch.current && res.branchId !== lastBranch.current && res.branchName) {
          parts.push(`Teslimat bölgeniz güncellendi; siparişiniz ${res.branchName} şubesinden hazırlanacak.`);
        }
        lastBranch.current = res.branchId;
        const notOffered = res.itemIssues.filter((i) => i.reason === "PRODUCT_DISABLED_AT_BRANCH").map((i) => i.productName);
        if (notOffered.length > 0) parts.push(`${notOffered.join(", ")} bu bölgede sunulmuyor.`);
        for (const i of res.itemIssues) if (isDeliveryTypeReason(i.reason)) parts.push(`${i.productName}: ${reasonMessage(i.reason)}`);
        setRegionNotice(parts.length > 0 ? parts.join(" ") : null);
      })
      .catch(() => {});
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionKey]);

  /* ---------------------------------------------------------- shipping time */

  // the order goes out at the cart's time, checked with the server's own rules (the ones POST /api/orders runs)
  const slotContext: DeliveryContext | null = pickup
    ? context.branchId
      ? { fulfillmentType: "pickup", district: null, neighborhood: null, deliveryZoneId: null, branchId: context.branchId }
      : null
    : district && neighborhood
      ? { fulfillmentType: "delivery", district, neighborhood, deliveryZoneId: null, branchId: null }
      : null;
  const cartKey = items.map((i) => `${i.productId}:${i.slug}:${i.selectedVariant ?? ""}:${i.quantity}`).join(",");
  const planStart = slotStartOf(plan.slotLabel);
  const shipKey =
    isHydrated && todayISO && slotContext && plan.date && planStart && !plan.incomplete
      ? JSON.stringify([slotContext, plan.date, planStart, cartKey, todayISO])
      : null;
  const [shipCheck, setShipCheck] = useState<{ key: string; result: CartAvailabilityResult | null } | null>(null);
  useEffect(() => {
    if (!shipKey) return;
    const [ctx, date, slotStart] = JSON.parse(shipKey) as [DeliveryContext, string, string];
    const ctrl = new AbortController();
    fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "cart",
        context: ctx,
        items: itemsRef.current.map((i) => ({ productId: i.productId, productSlug: i.slug, variantId: i.selectedVariant, quantity: i.quantity })),
        date,
        slotStart,
      }),
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<CartAvailabilityResult>) : null))
      .then((result) => setShipCheck({ key: shipKey, result }))
      .catch(() => {
        if (!ctrl.signal.aborted) setShipCheck({ key: shipKey, result: null });
      });
    return () => ctrl.abort();
  }, [shipKey]);

  const shipping = ((): ShippingTime => {
    const base = { date: plan.date, slotLabel: plan.slotLabel, mixed: plan.mixed };
    const blocked = (problem: string): ShippingTime => ({ ...base, status: "blocked", problem });
    const waiting = (status: "pending" | "checking"): ShippingTime => ({ ...base, status, problem: null });
    if (!slotContext && isHydrated) return blocked(pickup ? "Teslim alacağınız mağazayı seçin." : "Teslimat adresinizin ilçe ve mahallesini seçin.");
    if (!plan.date || !planStart) return blocked("Siparişiniz için teslimat zamanı seçilmedi.");
    if (plan.incomplete) return blocked("Sepetinizdeki bazı ürünler için teslimat zamanı seçilmedi.");
    if (!now) return waiting("pending");
    if (plan.date < todayISO) return blocked("Seçilen teslimat tarihi geçti; lütfen yeni bir zaman seçin.");
    if (slotHasStarted(plan.date, planStart, now)) return blocked("Seçilen saat aralığı başladı; lütfen yeni bir zaman seçin.");
    if (plan.date > addDaysISO(todayISO, HORIZON_DAYS - 1)) return blocked("Seçilen teslimat tarihi için henüz sipariş alınmıyor.");
    if (!shipKey) return waiting("pending");
    if (shipCheck?.key !== shipKey) return waiting("checking");
    const res = shipCheck.result;
    if (!res) return blocked("Gönderim zamanı şu an doğrulanamadı. Lütfen biraz sonra tekrar deneyin.");
    if (res.available && res.requestedDate === plan.date) return { ...base, status: "ok", problem: null };
    const place = res.itemIssues.find((i) => i.productId === "*");
    if (place) return blocked(reasonMessage(place.reason));
    // handed over one way only (panel): not a matter of the branch or the time
    const wrongWay = res.itemIssues.find((i) => isDeliveryTypeReason(i.reason));
    if (wrongWay) return blocked(`${wrongWay.productName}: ${reasonMessage(wrongWay.reason)}`);
    const issue = res.itemIssues[0];
    const slot = res.slots.find((s) => s.startTime === planStart);
    const why = issue
      ? `${issue.productName}: ${reasonMessage(issue.reason)}`
      : !slot
        ? "Seçilen saat aralığı bu şubenin teslimat saatleri arasında yok."
        : reasonMessage(slot.reason) || "Seçilen tarih ve saat bu sipariş için uygun değil.";
    return blocked(`Bu gönderim zamanı ${res.branchName ? `${res.branchName} şubesi` : "şube"} için uygun değil. ${why}`);
  })();

  /* ------------------------------------------------------- money and rules */

  const sub = subtotal(items);
  // "4 Al 3 Öde": the figure the server decides again for the order
  const discount = useCartOffer(items).discount;
  const deliveryShortfall = deliveryMinimumShortfall(context.fulfillmentType, sub, discount);
  const minimumError =
    deliveryShortfall > 0
      ? `Adrese teslim için minimum sipariş tutarı ${formatTL(MIN_DELIVERY_ORDER_TL)} (${discount > 0 ? "indirim sonrası ürün toplamı, " : ""}teslimat ücreti hariç). ${formatTL(deliveryShortfall)} daha ekleyin veya “Mağazadan Teslim”i seçin.`
      : null;
  const fee = useDeliveryFee(context.fulfillmentType, district, neighborhood, isHydrated);
  // current unit prices (D5) — one check for the page; the server prices the order again itself
  const prices = useCartPriceSync(items);
  const addressGiven = !pickup && Boolean(district && neighborhood);
  const pointsMax = pointsInfo ? maxRedeemablePoints({ subtotal: sub, discount }, pointsInfo.available) : 0;
  const pointsToRedeem = Math.min(pointsWanted, pointsMax);

  /* ------------------------------------------------------------- validation */

  /** every field rule, without touching the page — read live for the button's checklist and on submit */
  const collectErrors = () => {
    const c: ContactErrors = {};
    if (!isValidFullName(contact.fullName)) c.fullName = "Ad ve soyadınızı girin.";
    if (!isValidPhone(contact.phone)) c.phone = "Geçerli bir telefon numarası girin.";
    if (!isValidEmail(contact.email)) c.email = "Geçerli bir e-posta adresi girin.";

    const a: AddressErrors = {};
    if (!pickup && address.addressLine.trim().length < 10) a.addressLine = "Sokak / cadde ve açık adresinizi girin (en az 10 karakter).";

    const r: RecipientErrors = {};
    if (extrasEnabled && recipient.enabled) {
      if (!isValidFullName(recipient.fullName)) r.recipientName = "Alıcının adını ve soyadını girin.";
      if (!isValidPhone(recipient.phone)) r.recipientPhone = "Alıcının telefon numarasını girin.";
      if (recipient.giftNote.length > NOTE_MAX) r.giftNote = `En fazla ${NOTE_MAX} karakter.`;
      if (recipient.deliveryNote.length > NOTE_MAX) r.deliveryNote = `En fazla ${NOTE_MAX} karakter.`;
    }

    const inv: InvoiceErrors = {};
    if (extrasEnabled && invoice.type === "corporate") {
      const name = invoice.companyName.trim();
      if (name.length < 2 || name.length > 160) inv.companyName = "Firma unvanını girin.";
      if (invoice.taxOffice.trim().length < 2) inv.taxOffice = "Vergi dairesini girin.";
      if (!/^\d{10,11}$/.test(invoice.taxNumber.replace(/\s/g, ""))) inv.taxNumber = "Vergi numarası 10, T.C. kimlik numarası 11 haneli olmalıdır.";
    }

    const cons: Partial<Record<keyof OrderConsentValue, string>> = {};
    if (LEGAL_CONSENT_ACTIVE) {
      if (!consent.preInfo) cons.preInfo = "Devam etmek için Ön Bilgilendirme Formu’nu onaylayın.";
      if (!consent.distanceSales) cons.distanceSales = "Devam etmek için Mesafeli Satış Sözleşmesi’ni onaylayın.";
    }

    return { c, a, r, inv, cons };
  };

  const validateAll = () => {
    const { c, a, r, inv, cons } = collectErrors();
    setContactErrors(c);
    setAddressErrors(a);
    setRecipientErrors(r);
    setInvoiceErrors(inv);
    setConsentErrors(cons);

    const failed = new Set<string>([
      ...Object.keys(c),
      ...Object.keys(a),
      ...Object.keys(r),
      ...Object.keys(inv),
      ...(cons.preInfo ? ["order-preinfo"] : []),
      ...(cons.distanceSales ? ["order-distance-sales"] : []),
      ...(shipping.status === "blocked" ? ["shipTime"] : []),
    ]);
    const first = FIELD_ORDER.find((id) => failed.has(id));
    if (first) {
      const el = document.getElementById(first);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (el instanceof HTMLElement) el.focus({ preventScroll: true });
    }
    return failed.size === 0 && shipping.status === "ok";
  };

  const buildRequest = (): CreateOrderRequest => {
    if (!requestIdRef.current) requestIdRef.current = orderRequestId(requestSignature(items, context.fulfillmentType, plan.date, plan.slotLabel));
    const zone = pickup ? null : resolveZone(district, neighborhood);
    return {
      clientRequestId: requestIdRef.current,
      customer: { fullName: contact.fullName.trim(), phone: contact.phone.trim(), email: contact.email.trim() },
      delivery: {
        type: context.fulfillmentType,
        branchSlug: pickup ? context.branchId : (zone?.branchId ?? null),
        date: plan.date ?? "",
        timeSlot: plan.slotLabel ?? "",
        address: pickup
          ? null
          : {
              district,
              neighborhood,
              addressLine: address.addressLine.trim(),
              building: address.building.trim() || undefined,
              floor: address.floor.trim() || undefined,
              apartment: address.apartment.trim() || undefined,
              note: address.note.trim() || undefined,
            },
      },
      items: items.map((ci) => ({
        productId: ci.productId,
        productSlug: ci.slug,
        productName: ci.productName,
        variantId: ci.selectedVariant,
        variantLabel: ci.variantLabel,
        quantity: ci.quantity,
        unitPrice: ci.unitPrice,
        cakeMessage: ci.customization.message || undefined,
        extras: ci.customization.extras.length > 0 ? ci.customization.extras : undefined,
        note: ci.customization.note || undefined,
        // only with the extra still ticked — the server checks the same
        cardMessage: ci.customization.extras.includes(CARD_OPTION) ? ci.customization.cardMessage || undefined : undefined,
      })),
      orderNote: orderNote.trim() || undefined,
      recipient: extrasEnabled && recipient.enabled
        ? {
            fullName: recipient.fullName.trim(),
            phone: recipient.phone.trim(),
            giftNote: recipient.giftNote.trim() || undefined,
            deliveryNote: recipient.deliveryNote.trim() || undefined,
          }
        : undefined,
      invoice: !extrasEnabled
        ? undefined
        : invoice.type === "corporate"
          ? {
              type: "corporate",
              companyName: invoice.companyName.trim(),
              taxOffice: invoice.taxOffice.trim(),
              taxNumber: invoice.taxNumber.replace(/\s/g, ""),
              address: invoice.address.trim() || undefined,
            }
          : { type: "individual" },
      // online only (2026-12), delivery and pickup alike
      paymentMethod: "online",
      ...(pointsInfo && pointsToRedeem > 0 ? { pointsToRedeem } : {}),
      // what the customer agreed to: the server never takes the order with a smaller discount
      ...(discount > 0 ? { shownDiscount: discount } : {}),
    };
  };

  /**
   * Why "Siparişi Tamamla" cannot be used yet, in the page's order; each one
   * leads to its field. The server checks all of it again on the order.
   */
  const live = collectErrors();
  const missing = [
    ...(Object.keys(live.c) as string[]),
    ...Object.keys(live.a),
    ...Object.keys(live.r),
    ...Object.keys(live.inv),
    ...(live.cons.preInfo ? ["order-preinfo"] : []),
    ...(live.cons.distanceSales ? ["order-distance-sales"] : []),
  ];
  const blockers: Blocker[] = [];
  if (minimumError) blockers.push({ key: "minimum", text: minimumError, href: "/sepet", action: "Sepete dön" });
  // the zone map already says so: no need to wait for the server's answer (which says the same)
  const zoneClosed = addressGiven && areasReady && !resolveZone(district, neighborhood);
  if (zoneClosed) blockers.push({ key: "zone", text: reasonMessage("DELIVERY_ZONE_NOT_FOUND"), target: "shipTime", action: "Adresi değiştir" });
  if (shipping.status === "blocked" && shipping.problem && !blockers.some((b) => b.text === shipping.problem))
    blockers.push({ key: "ship", text: shipping.problem, target: "shipTime", action: "Düzenle" });
  if (shipping.status === "checking" || shipping.status === "pending")
    blockers.push({ key: "ship-check", text: "Gönderim zamanı ve stok kontrol ediliyor…", busy: true });
  if (addressGiven && fee.status === "loading") blockers.push({ key: "fee", text: "Teslimat ücreti hesaplanıyor…", busy: true });
  if (addressGiven && fee.status === "refused" && shipping.status !== "blocked")
    blockers.push({ key: "fee", text: fee.message, target: "shipTime", action: "Düzenle" });
  if (prices === "checking") blockers.push({ key: "prices", text: "Güncel fiyatlar kontrol ediliyor…", busy: true });
  if (missing.length > 0) {
    const names = [...new Set(FIELD_ORDER.filter((id) => missing.includes(id)).map((id) => FIELD_LABEL[id] ?? id))];
    blockers.push({ key: "fields", text: `Eksik veya hatalı bilgi: ${names.join(", ")}.`, fields: true, action: "Alana git" });
  }
  const blockedBy = blockers.length > 0;

  /**
   * "Siparişi Tamamla": everything checked. Payment is online only and no
   * provider is connected yet, so no card is charged and no order is placed
   * here; where demo orders are taken (local + Preview) the customer is
   * pointed to "Demo Ödeme" (order created, payment pending, D8).
   */
  /** a blocked button still answers: it marks the fields and takes the customer to the first problem */
  const guideToBlocker = () => {
    const first = blockers.find((b) => !b.busy);
    if (!first) return;
    if (first.fields) {
      validateAll();
      setShowErrorHint(true);
      return;
    }
    if (first.target) focusField(first.target);
  };

  const completeOrder = () => {
    if (submitting) return;
    if (blockedBy) {
      guideToBlocker();
      return;
    }
    setOrderError(null);
    if (!validateAll()) {
      setShowErrorHint(true);
      setPaymentPending(false);
      return;
    }
    setShowErrorHint(false);
    setPaymentPending(true);
  };

  /** local + Preview only: the order is created without payment (demo, stays "pending", D8) */
  const demoComplete = async () => {
    if (inFlight.current || submitting) return;
    if (blockedBy) {
      guideToBlocker();
      return;
    }
    setOrderError(null);
    setPaymentPending(false);
    if (!validateAll()) {
      setShowErrorHint(true);
      return;
    }
    setShowErrorHint(false);
    inFlight.current = true;
    setSubmitting(true);
    try {
      const request = buildRequest();
      const zone = pickup ? null : resolveZone(district, neighborhood);
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...request, deliveryZoneId: zone?.id ?? null }),
      });
      const data = (await res.json().catch(() => null)) as CreateOrderResult | null;
      if (res.ok && data && data.ok) {
        if (plan.date && plan.slotLabel) rememberTime(plan.date, plan.slotLabel);
        forgetOrderRequestId();
        clearCart();
        router.push(`/siparis-basarili?order=${encodeURIComponent(data.order.orderNumber)}`);
        return;
      }
      // the campaign changed since the amount was shown: the page takes the current one before the next try
      if (data && !data.ok && data.code === "CAMPAIGN_CHANGED") refreshCartPrices();
      setOrderError(data && !data.ok && data.error ? data.error : "Siparişiniz oluşturulamadı. Lütfen tekrar deneyin.");
    } catch {
      // the connection may have dropped after the order was made: the same request id is sent again on retry
      setOrderError("Bağlantı kurulamadı. Lütfen tekrar deneyin; aynı sipariş iki kez oluşturulmaz.");
    }
    inFlight.current = false;
    setSubmitting(false);
  };

  if (items.length === 0) {
    return (
      <Container className="pt-24 pb-20 md:pt-28">
        <Breadcrumb />
        <EmptyCart />
      </Container>
    );
  }

  const shippingNote =
    shipping.status === "ok" ? (shipping.mixed ? "Tüm ürünleriniz bu zamanda birlikte gönderilir." : "Tüm ürünleriniz birlikte gönderilir.") : null;
  const pointsControl = pointsInfo ? (
    <FundaPointsRedeem available={pointsInfo.available} max={pointsMax} value={pointsToRedeem} onChange={setPointsWanted} />
  ) : null;

  // rendered twice (phone form end / desktop summary), so ids carry the place
  const renderActions = (place: "m" | "d") => (
    <div>
      <button
        type="button"
        onClick={completeOrder}
        aria-disabled={blockedBy || submitting}
        aria-describedby={blockedBy ? `order-blockers-${place}` : undefined}
        aria-busy={submitting}
        className={`h-12 w-full rounded-md font-sans text-[15px] font-semibold text-cream-light transition-colors ${
          blockedBy || submitting ? "cursor-not-allowed bg-burgundy/45" : "bg-burgundy hover:bg-chocolate-light"
        }`}
      >
        Siparişi Tamamla
      </button>
      {blockedBy && (
        <div id={`order-blockers-${place}`} data-order-blockers role="status" className="mt-2.5">
          <p className="font-sans text-[12.5px] font-semibold text-espresso">Siparişi tamamlamak için:</p>
          <ul className="mt-1 space-y-1">
            {blockers.map((b) => (
              <li key={b.key} className={`font-sans text-[12.5px] leading-relaxed ${b.busy ? "text-taupe" : "text-chocolate-light"}`}>
                {b.text}{" "}
                {b.href ? (
                  <Link href={b.href} className="font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2 hover:decoration-burgundy">
                    {b.action}
                  </Link>
                ) : b.action ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (b.fields) {
                        validateAll();
                        setShowErrorHint(true);
                      } else if (b.target) focusField(b.target);
                    }}
                    className="font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2 hover:decoration-burgundy"
                  >
                    {b.action}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      )}
      {paymentPending && !blockedBy && (
        <p role="status" className="mt-3 rounded-md border border-burgundy/15 bg-burgundy/[0.03] px-4 py-3 font-sans text-[13px] leading-relaxed text-warm-brown">
          {demoOrdersEnabled
            ? "Kartla ödeme henüz kullanıma açılmadı; kartınızdan çekim yapılmadı. Siparişinizi aşağıdaki “Demo Ödeme” ile tamamlayabilirsiniz."
            : "Online sipariş alımı çok yakında başlıyor; kartınızdan çekim yapılmadı ve sipariş oluşturulmadı. Siparişleriniz için mağazalarımızı arayabilirsiniz."}
        </p>
      )}
      {demoOrdersEnabled && (
        <button
          type="button"
          onClick={demoComplete}
          aria-disabled={blockedBy || submitting}
          className={`mt-3 font-sans text-[12.5px] font-semibold text-taupe underline decoration-taupe/40 underline-offset-4 transition-colors ${
            blockedBy || submitting ? "cursor-not-allowed opacity-50" : "hover:text-burgundy"
          }`}
        >
          {submitting ? "Sipariş oluşturuluyor…" : "Demo Ödeme ile Tamamla (ödeme alınmaz)"}
        </button>
      )}
    </div>
  );

  return (
    <Container className="pt-24 pb-16 md:pt-28 md:pb-16">
      <Breadcrumb />
      <h1 className="mt-5 font-serif text-[30px] font-semibold leading-[1.12] text-burgundy md:text-[38px]">Siparişinizi Tamamlayın</h1>
      <p className="mt-2 font-sans text-[14px] text-warm-brown">Bilgilerinizi kontrol edin ve siparişinizi tek adımda tamamlayın.</p>

      {/* phones: the summary on top, compact and expandable */}
      <MobileSummary items={items} fee={fee} pointsRedeemed={pointsToRedeem} className="mt-5 lg:hidden" />

      {orderError && (
        <p role="alert" className="mt-4 rounded-md border border-chocolate-light/30 bg-chocolate-light/[0.05] px-3 py-2 font-sans text-[13px] text-chocolate-light">
          {orderError}
        </p>
      )}
      {showErrorHint && <p className="mt-4 font-sans text-[13px] text-chocolate-light">Lütfen işaretli alanları kontrol edin.</p>}

      <div className="mt-7 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-14">
        <div className="space-y-9">
          {member && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-burgundy/15 bg-burgundy/[0.03] px-4 py-3">
              <p className="min-w-0 font-sans text-[13px] leading-snug text-warm-brown">
                {filled
                  ? "Hesabınızdaki bilgiler dolduruldu; dilediğiniz alanı değiştirebilirsiniz. Değişiklikler hesabınıza kaydedilmez."
                  : `Ad, telefon, e-posta${!pickup && member.addresses.length > 0 ? " ve kayıtlı adresinizle" : " ile"} formu tek dokunuşla doldurun.`}
              </p>
              <button
                type="button"
                onClick={() => fillFromAccount()}
                className="inline-flex min-h-10 shrink-0 items-center rounded-md border border-burgundy px-4 font-sans text-[13px] font-semibold text-burgundy transition-colors hover:bg-burgundy hover:text-cream-light"
              >
                Kayıtlı Bilgilerimle Doldur
              </button>
            </div>
          )}
          <ContactSection
            value={contact}
            errors={contactErrors}
            profile={member?.profile ?? null}
            onChange={(p) => {
              setContact((c) => ({ ...c, ...p }));
              setContactErrors((e) => without(e, Object.keys(p)));
            }}
          />

          <div className="border-t border-sand-light pt-8">
            <DeliveryOverview
              date={shipping.date}
              slotLabel={shipping.slotLabel}
              problem={shipping.status === "blocked" ? shipping.problem : null}
              note={shippingNote}
              onChange={() => void changeDeliveryTime()}
            />
          </div>

          {!pickup && (
            <div className="border-t border-sand-light pt-8">
              <AddressSection
                value={address}
                errors={addressErrors}
                onChange={(p) => {
                  setAddress((a) => ({ ...a, ...p }));
                  setSavedAddressId(null);
                  setAddressErrors((e) => without(e, Object.keys(p)));
                }}
                saved={member?.addresses ?? []}
                savedId={savedAddressId}
                onPickSaved={pickSaved}
                pickerOpen={savedOpen}
                onTogglePicker={() => setSavedOpen((v) => !v)}
                regionNotice={regionNotice}
              />
            </div>
          )}

          <div className="border-t border-sand-light pt-8">
            {extrasEnabled && (
            <RecipientSection
              value={recipient}
              errors={recipientErrors}
              pickup={pickup}
              onChange={(p) => {
                setRecipient((r) => ({ ...r, ...p }));
                setRecipientErrors({});
              }}
            />
            )}
            <div className={extrasEnabled ? "mt-6" : ""}>
              {!showNote ? (
                <button type="button" onClick={() => setShowNote(true)} className="font-sans text-[13px] font-semibold text-burgundy hover:text-chocolate-light">
                  + Sipariş notu ekle
                </button>
              ) : (
                <div>
                  <label htmlFor="orderNote" className="block font-sans text-[13px] font-semibold text-espresso">
                    Sipariş Notu
                  </label>
                  <div className="mt-1.5">
                    <TextAreaField
                      id="orderNote"
                      rows={3}
                      value={orderNote}
                      onChange={setOrderNote}
                      placeholder="Siparişinizle ilgili eklemek istediğiniz bir not varsa yazabilirsiniz."
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {extrasEnabled && (
          <div className="border-t border-sand-light pt-8">
            <InvoiceSection
              value={invoice}
              errors={invoiceErrors}
              onChange={(p) => {
                setInvoice((v) => ({ ...v, ...p }));
                setInvoiceErrors({});
              }}
            />
          </div>
          )}

          <div className="border-t border-sand-light pt-8">
            <PaymentMethodSection demo={demoOrdersEnabled} />
          </div>

          <div className="rounded-xl border border-sand-light bg-white/50 px-4 py-4 sm:px-5">
            <OrderConsents
              value={consent}
              errors={consentErrors}
              onChange={(p) => {
                setConsent((c) => ({ ...c, ...p }));
                setConsentErrors((e) => without(e, Object.keys(p)));
              }}
            />
          </div>

          <CartSuggestions context={slotContext} hydrated={isHydrated} className="border-t border-sand-light pt-7" />

          {/* phones: the order total and the button at the end of the form */}
          <div className="lg:hidden">
            {pointsControl && <div className="mb-4">{pointsControl}</div>}
            <MobileSummary items={items} fee={fee} pointsRedeemed={pointsToRedeem} totalsOnly />
            <div className="mt-4">{renderActions("m")}</div>
          </div>

          <Link href="/sepet" className="inline-block font-sans text-[13px] font-semibold text-burgundy hover:text-chocolate-light">
            ← Sepete Dön
          </Link>
        </div>

        <div className="hidden lg:block">
          <div className="lg:sticky lg:top-24">
            <CheckoutSummary items={items} fee={fee} prices={prices} pointsRedeemed={pointsToRedeem} pointsControl={pointsControl}>
              {renderActions("d")}
            </CheckoutSummary>
          </div>
        </div>
      </div>
    </Container>
  );
}
