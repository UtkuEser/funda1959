"use client";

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
import { cartDeliveryPlan } from "@/lib/cart-fulfillment";
import { resolveZone } from "@/lib/delivery/zones";
import { useDelivery } from "@/lib/delivery/context";
import { useDeliveryFee } from "@/lib/delivery/use-delivery-fee";
import { HORIZON_DAYS, reasonMessage, type CartAvailabilityResult, type DeliveryContext } from "@/lib/availability";
import { slotHasStarted } from "@/lib/delivery/slots";
import { addDaysISO, istanbulDateISO } from "@/lib/time/istanbul";
import { useNow } from "@/lib/time/use-now";
import { MIN_DELIVERY_ORDER_TL, deliveryMinimumShortfall } from "@/lib/order-rules";
import { LEGAL_CONSENT_ACTIVE } from "@/lib/legal/consent";
import { useCartFlow } from "@/components/cart/CartFlowProvider";
import { CartSuggestions } from "@/components/cart/CartSuggestions";
import { EMPTY_ORDER_CONSENT, OrderConsents, type OrderConsentValue } from "@/components/legal/ConsentGroups";
import { EMPTY_CARD, PaymentForm, validateCard, type CardFormErrors, type CardFormValue } from "@/components/payment/PaymentForm";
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
  type PaymentChoice,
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
  "paymentMethod",
  "cc-name",
  "cc-number",
  "cc-exp",
  "cc-csc",
  "order-preinfo",
  "order-distance-sales",
];

const CARD_FIELD_ID: Record<keyof CardFormValue, string> = { name: "cc-name", number: "cc-number", expiry: "cc-exp", cvv: "cc-csc" };

const slotStartOf = (label: string | null) => label?.match(/(\d{2}:\d{2})/)?.[1];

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
  const [card, setCard] = useState<CardFormValue>(EMPTY_CARD);
  // no default: the customer picks the payment method themselves
  const [payChoice, setPayChoice] = useState<PaymentChoice | null>(null);
  const [payChoiceError, setPayChoiceError] = useState<string | undefined>(undefined);
  const [consent, setConsent] = useState<OrderConsentValue>(EMPTY_ORDER_CONSENT);
  const [orderNote, setOrderNote] = useState("");
  const [showNote, setShowNote] = useState(false);

  const [contactErrors, setContactErrors] = useState<ContactErrors>({});
  const [addressErrors, setAddressErrors] = useState<AddressErrors>({});
  const [recipientErrors, setRecipientErrors] = useState<RecipientErrors>({});
  const [invoiceErrors, setInvoiceErrors] = useState<InvoiceErrors>({});
  const [cardErrors, setCardErrors] = useState<CardFormErrors>({});
  const [consentErrors, setConsentErrors] = useState<Partial<Record<keyof OrderConsentValue, string>>>({});
  const [showErrorHint, setShowErrorHint] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [paymentPending, setPaymentPending] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const requestIdRef = useRef("");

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
  const fillFromAccount = () => {
    if (!member) return;
    const p = member.profile;
    setContact((c) => ({ ...c, fullName: p.fullName, phone: p.phone, email: p.email }));
    setContactErrors((e) => without(e, ["fullName", "phone", "email"]));
    if (!pickup) {
      const served = member.addresses.filter((a) => !areasReady || isServiceArea(a.district, a.neighborhood));
      const pick =
        served.find((a) => a.district === district && a.neighborhood === neighborhood) ?? served.find((a) => a.isDefault) ?? served[0];
      if (pick) pickSaved(pick);
    }
    setFilled(true);
  };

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
  const deliveryShortfall = deliveryMinimumShortfall(context.fulfillmentType, sub, 0);
  const minimumError =
    deliveryShortfall > 0
      ? `Adrese teslim için minimum sipariş tutarı ${formatTL(MIN_DELIVERY_ORDER_TL)} (teslimat ücreti hariç). ${formatTL(deliveryShortfall)} daha ekleyin veya “Mağazadan Teslim”i seçin.`
      : null;
  const fee = useDeliveryFee(context.fulfillmentType, district, neighborhood, isHydrated);
  const addressGiven = !pickup && Boolean(district && neighborhood);
  const feeBlocked = addressGiven && (fee.status === "loading" || fee.status === "refused");
  const pointsMax = pointsInfo ? maxRedeemablePoints({ subtotal: sub, discount: 0 }, pointsInfo.available) : 0;
  const pointsToRedeem = Math.min(pointsWanted, pointsMax);
  const submitNote =
    minimumError ??
    (addressGiven && fee.status === "loading" ? "Teslimat ücreti hesaplanıyor…" : shipping.status === "checking" ? "Gönderim zamanı kontrol ediliyor…" : null);

  /* ------------------------------------------------------------- validation */

  const validateAll = (withCard: boolean) => {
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

    const payErr = payChoice ? undefined : "Lütfen bir ödeme yöntemi seçin.";
    setPayChoiceError(payErr);
    const k: CardFormErrors = withCard && payChoice === "online" ? validateCard(card) : {};
    const cons: Partial<Record<keyof OrderConsentValue, string>> = {};
    if (LEGAL_CONSENT_ACTIVE) {
      if (!consent.preInfo) cons.preInfo = "Devam etmek için Ön Bilgilendirme Formu’nu onaylayın.";
      if (!consent.distanceSales) cons.distanceSales = "Devam etmek için Mesafeli Satış Sözleşmesi’ni onaylayın.";
    }

    setContactErrors(c);
    setAddressErrors(a);
    setRecipientErrors(r);
    setInvoiceErrors(inv);
    setCardErrors(k);
    setConsentErrors(cons);

    const failed = new Set<string>([
      ...Object.keys(c),
      ...Object.keys(a),
      ...Object.keys(r),
      ...Object.keys(inv),
      ...(payErr ? ["paymentMethod"] : []),
      ...Object.keys(k).map((f) => CARD_FIELD_ID[f as keyof CardFormValue]),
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
    if (!requestIdRef.current) {
      requestIdRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    }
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
      paymentMethod: payChoice === "online" ? "online" : pickup ? "pay_at_store" : "cash_on_delivery",
      ...(pointsInfo && pointsToRedeem > 0 ? { pointsToRedeem } : {}),
    };
  };

  const blockedBy = minimumError || feeBlocked || shipping.status === "checking";

  /**
   * "Siparişi Tamamla": everything checked. Paying at the door or in the store
   * needs no payment provider, so where orders are taken (local + Preview) the
   * order is placed; a card can't be charged until a provider is integrated —
   * the customer is pointed to "Demo Ödeme".
   */
  const completeOrder = () => {
    if (submitting || blockedBy) return;
    setOrderError(null);
    if (demoOrdersEnabled && payChoice !== null && payChoice !== "online") {
      void demoComplete();
      return;
    }
    if (!validateAll(true)) {
      setShowErrorHint(true);
      setPaymentPending(false);
      return;
    }
    setShowErrorHint(false);
    setPaymentPending(true);
  };

  /** local + Preview only: the order is created without payment (demo, stays "pending", D8) */
  const demoComplete = async () => {
    if (submitting || blockedBy) return;
    setOrderError(null);
    setPaymentPending(false);
    if (!validateAll(false)) {
      setShowErrorHint(true);
      return;
    }
    setShowErrorHint(false);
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
        clearCart();
        router.push(`/siparis-basarili?order=${encodeURIComponent(data.order.orderNumber)}`);
        return;
      }
      setOrderError(data && !data.ok && data.error ? data.error : "Siparişiniz oluşturulamadı. Lütfen tekrar deneyin.");
    } catch {
      setOrderError("Siparişiniz oluşturulamadı. Lütfen tekrar deneyin.");
    }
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

  const actions = (
    <div>
      <button
        type="button"
        onClick={completeOrder}
        disabled={submitting}
        aria-busy={submitting}
        className="h-12 w-full rounded-md bg-burgundy font-sans text-[15px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light disabled:cursor-not-allowed disabled:bg-burgundy/45"
      >
        Siparişi Tamamla
      </button>
      {submitNote && (
        <p role="status" className="mt-2 font-sans text-[12.5px] leading-relaxed text-chocolate-light">
          {submitNote}
        </p>
      )}
      {paymentPending && (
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
          disabled={submitting}
          className="mt-3 font-sans text-[12.5px] font-semibold text-taupe underline decoration-taupe/40 underline-offset-4 transition-colors hover:text-burgundy disabled:opacity-50"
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
                  ? "Hesabınızdaki bilgiler dolduruldu; dilediğiniz alanı değiştirebilirsiniz."
                  : `Ad, telefon, e-posta${!pickup && member.addresses.length > 0 ? " ve kayıtlı adresinizle" : " ile"} formu tek dokunuşla doldurun.`}
              </p>
              <button
                type="button"
                onClick={fillFromAccount}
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
            <PaymentMethodSection
              value={payChoice}
              pickup={pickup}
              error={payChoiceError}
              onChange={(v) => {
                setPayChoice(v);
                setPayChoiceError(undefined);
                setPaymentPending(false);
                if (v !== "online") setCardErrors({});
              }}
            >
              <PaymentForm
                value={card}
                errors={cardErrors}
                onChange={(p) => {
                  setCard((c) => ({ ...c, ...p }));
                  setCardErrors((e) => without(e, Object.keys(p)));
                  setPaymentPending(false);
                }}
                onBlurField={(f) => setCardErrors((e) => ({ ...e, [f]: validateCard(card)[f] }))}
              />
            </PaymentMethodSection>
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
            <div className="mt-4">{actions}</div>
          </div>

          <Link href="/sepet" className="inline-block font-sans text-[13px] font-semibold text-burgundy hover:text-chocolate-light">
            ← Sepete Dön
          </Link>
        </div>

        <div className="hidden lg:block">
          <div className="lg:sticky lg:top-24">
            <CheckoutSummary items={items} fee={fee} pointsRedeemed={pointsToRedeem} pointsControl={pointsControl}>
              {actions}
            </CheckoutSummary>
          </div>
        </div>
      </div>
    </Container>
  );
}
