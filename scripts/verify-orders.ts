/**
 * Manual domain check for Aşama 2 — run with:
 *   npx tsx scripts/verify-orders.ts
 * Not part of the build. No database: order validation (buildOrderPayload),
 * the in-memory order store and the status rules (SUPABASE_PLAN.md, A12).
 * Times are fixed Europe/Istanbul instants, so it behaves the same on a UTC
 * server (run it with TZ=UTC to check).
 */
import { buildOrderPayload, quoteFromPayload } from "@/lib/order-server";
import { findOrderByRequestId, memoryOrders, placeOrder, type NewOrderInput, type StatusChangeRequest } from "@/lib/orders";
import type { StoredOrder } from "@/lib/orders/repository";
import { deliveryMinimumShortfall } from "@/lib/order-rules";
import { formatTL } from "@/lib/cart-utils";
import { getBranch } from "@/lib/branch";
import { resolveZone } from "@/lib/delivery/zones";
import { allCatalogProducts, getProductDetail } from "@/lib/data";
import { installTestCatalog } from "./test-catalog";
import { storedCardMessage } from "@/lib/birthday-card";
import { nextOrderStatus, stepAllowed } from "@/lib/order-status";
import { requireTestEnvironmentForWrites } from "./test-environment-guard";
import { installMemoryFeeStore } from "./test-fee-store";
import { installMemoryPriceStore } from "./test-price-store";

let failures = 0;
function check(label: string, cond: boolean, detail = "") {
  console.log(`${cond ? "  ok  " : " FAIL "} ${label}${cond || !detail ? "" : `  -> ${detail}`}`);
  if (!cond) failures += 1;
}

const at = (iso: string) => new Date(`${iso}+03:00`);
const NOW = at("2026-10-12T11:00:00"); // Monday 11:00 Istanbul
const TODAY = "2026-10-12";
const customer = { fullName: "Test Kullanıcı", phone: "0555 123 45 67", email: "test@example.com" };
const incekAddress = { district: "Gölbaşı", neighborhood: "İncek", addressLine: "TONA Residence B blok 12" };
const macaron = (extra: Record<string, unknown> = {}) => ({ productSlug: "test-macaron", quantity: 2, ...extra });

type Built = ReturnType<typeof buildOrderPayload>;
const delivery = (b: Built) => (b.ok ? (b.payload.delivery as Record<string, unknown>) : {});
const reasonOf = (b: Built) => (b.ok ? "OK" : `${b.status} ${b.reason ?? ""} ${b.error}`);

async function main() {
  await requireTestEnvironmentForWrites("verify-orders");
  // the products to order (test fixtures in this process; the real catalogue is in the database)
  installTestCatalog();
  // test fixtures, not approved prices (D15); İncek-Çankaya güney stays unset
  const fees = installMemoryFeeStore();
  // catalog prices (nothing stored) — orders are priced only from a successful price read
  await installMemoryPriceStore().ready;
  await fees.set("zone-incek-golbasi", "paid", 70);
  await fees.set("zone-gop-cankaya", "paid", 60);

  console.log("\n── order-time availability (Monday 11:00 Istanbul) ──");
  const pickupOk = buildOrderPayload(
    { customer, paymentMethod: "online", items: [macaron({ unitPrice: 1 })], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "16:00 – 17:00" } },
    { now: NOW },
  );
  check("pickup GOP, macaron today 16:00 -> accepted", pickupOk.ok, reasonOf(pickupOk));
  check("…branch gop, no zone, no delivery fee", delivery(pickupOk).branch_slug === "gop" && delivery(pickupOk).zone_id === null && pickupOk.ok && pickupOk.payload.delivery_fee === 0);
  check("…unit price from the catalog (browser sent 1)", pickupOk.ok && (pickupOk.payload.items as { unit_price: number }[])[0].unit_price === 45);
  check("…total = 2 × 45", pickupOk.ok && pickupOk.payload.total === 90 && pickupOk.payload.subtotal === 90);

  console.log("\n── Kutlama Kartı message (2026-12) ──");
  {
    const pickup = { type: "pickup" as const, branchSlug: "gop", date: TODAY, timeSlot: "16:00 – 17:00" };
    const cake = (extra: Record<string, unknown>) => ({ productSlug: "test-pasta", variantId: "4-6", quantity: 1, ...extra });
    const items = (b: Built) => (b.ok ? (b.payload.items as Record<string, unknown>[]) : []);
    const card = (b: Built, i = 0) => storedCardMessage(items(b)[i]?.customization);
    const ok = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({ extras: ["Kutlama Kartı"], cardMessage: "  İyi ki doğdun\r\nEce 🎂  ", cakeMessage: "Ece 7 yaşında" })], delivery: pickup }, { now: NOW });
    check("card + ticked extra -> accepted", ok.ok, reasonOf(ok));
    check("card kept on customization.card_message (trimmed, CRLF -> LF)", card(ok) === "İyi ki doğdun\nEce 🎂", JSON.stringify(card(ok)));
    check("card is not the cake writing", items(ok)[0]?.cake_message === "Ece 7 yaşında");
    const max = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({ extras: ["Kutlama Kartı"], cardMessage: "ş".repeat(250) })], delivery: pickup }, { now: NOW });
    check("250 Turkish characters -> accepted", max.ok, reasonOf(max));
    const emoji = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({ extras: ["Kutlama Kartı"], cardMessage: "🎂".repeat(250) })], delivery: pickup }, { now: NOW });
    check("250 emoji (one character each) -> accepted", emoji.ok, reasonOf(emoji));
    const long = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({ extras: ["Kutlama Kartı"], cardMessage: "a".repeat(251) })], delivery: pickup }, { now: NOW });
    check("251 characters -> refused", !long.ok && /250/.test(reasonOf(long)), reasonOf(long));
    const noExtra = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({ extras: ["Mum Ekle"], cardMessage: "Mesaj" })], delivery: pickup }, { now: NOW });
    check("card text without the extra -> refused", !noExtra.ok, reasonOf(noExtra));
    const wrongCat = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron({ extras: ["Kutlama Kartı"], cardMessage: "Mesaj" })], delivery: pickup }, { now: NOW });
    check("card on a non-Pastalar product -> refused", !wrongCat.ok, reasonOf(wrongCat));
    const notText = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({ extras: ["Kutlama Kartı"], cardMessage: { x: 1 } })], delivery: pickup }, { now: NOW });
    check("card that is not text -> refused", !notText.ok, reasonOf(notText));
    const blank = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({ extras: ["Kutlama Kartı"], cardMessage: "   " })], delivery: pickup }, { now: NOW });
    check("blank card with the extra -> accepted, nothing kept", blank.ok && card(blank) === null, reasonOf(blank));
    const two = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({ extras: ["Kutlama Kartı"], cardMessage: "Ece'ye" }), cake({ extras: ["Kutlama Kartı"], cardMessage: "Ali'ye" })], delivery: pickup }, { now: NOW });
    check("two lines of the same cake keep their own messages", two.ok && card(two, 0) === "Ece'ye" && card(two, 1) === "Ali'ye", reasonOf(two));
    const none = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({})], delivery: pickup }, { now: NOW });
    check("no card -> customization has no card_message", none.ok && card(none) === null);
    check("card text without the extra -> the error names “Kutlama Kartı”", /Kutlama Kartı/.test(reasonOf(noExtra) ?? ""), reasonOf(noExtra));
    // an older cart still carries the former name: accepted, stored under the new one
    const former = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({ extras: ["Doğum Günü Kartı"], cardMessage: "Eski sepet" })], delivery: pickup }, { now: NOW });
    const formerItem = items(former)[0] as { extras?: string[]; customization?: { extras?: string[] } } | undefined;
    check("former name “Doğum Günü Kartı” + message -> accepted", former.ok && card(former) === "Eski sepet", reasonOf(former));
    check("…stored as “Kutlama Kartı” (extras and customization)", JSON.stringify(formerItem?.extras) === '["Kutlama Kartı"]' && JSON.stringify(formerItem?.customization?.extras) === '["Kutlama Kartı"]', JSON.stringify(formerItem?.extras));
    const both = buildOrderPayload({ customer, paymentMethod: "online", items: [cake({ extras: ["Mum Ekle", "Doğum Günü Kartı", "Kutlama Kartı"] })], delivery: pickup }, { now: NOW });
    check("former + new name together -> one “Kutlama Kartı”", JSON.stringify((items(both)[0] as { extras?: string[] })?.extras) === '["Mum Ekle","Kutlama Kartı"]', JSON.stringify((items(both)[0] as { extras?: string[] })?.extras));
  }

  console.log("\n── Ek Seçenekler on the product page (2026-12-20) ──");
  {
    const opts = (slug: string) => JSON.stringify(getProductDetail(slug)?.extraOptions ?? null);
    const two = '["Mum Ekle","Kutlama Kartı"]';
    check("Yaş Pastalar (test-pasta): Mum Ekle + Kutlama Kartı only", opts("test-pasta") === two, opts("test-pasta"));
    check("non-Pastalar product (test-macaron): no extras", opts("test-macaron") === "[]", opts("test-macaron"));
    for (const sub of ["adet-pastalar", "baton-pastalar"]) {
      const p = allCatalogProducts().find((x) => x.categorySlug === sub);
      if (p) check(`${sub} (${p.slug}): Mum Ekle + Kutlama Kartı only`, opts(p.slug) === two, opts(p.slug));
      else console.log(`  (no ${sub} product in this catalog — checked on Preview)`);
    }
    const stale = allCatalogProducts().filter((p) => (getProductDetail(p.slug)?.extraOptions ?? []).some((o) => o === "Hediye Notu" || o === "Doğum Günü Kartı"));
    check("no product offers “Hediye Notu” or “Doğum Günü Kartı”", stale.length === 0, stale.map((p) => p.slug).join(", "));
  }

  console.log("\n── payment: online only (2026-12) ──");
  for (const [m, type] of [["pay_at_store", "pickup"], ["cash_on_delivery", "delivery"], ["cash_on_delivery", "pickup"]] as const) {
    const r = buildOrderPayload(
      type === "pickup"
        ? { customer, paymentMethod: m, items: [macaron()], delivery: { type, branchSlug: "gop", date: TODAY, timeSlot: "16:00 – 17:00" } }
        : { customer, paymentMethod: m, items: [macaron({ quantity: 12 })], delivery: { type, date: TODAY, timeSlot: "16:00 – 17:00", address: { district: "Çankaya", neighborhood: "Gaziosmanpaşa", addressLine: "Test sokak no 1 daire 2" } } },
      { now: NOW },
    );
    check(`${m} (${type}) -> refused, online only`, !r.ok && /yalnızca online/i.test(reasonOf(r) ?? ""), reasonOf(r));
  }
  check("no payment method -> refused", !buildOrderPayload({ customer, items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "16:00 – 17:00" } }, { now: NOW }).ok);
  const late = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "21:00 – 22:00" } }, { now: NOW });
  check("pickup GOP today 21:00 – 22:00 (last window) -> accepted", late.ok, reasonOf(late));
  const after22 = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "22:00 – 23:00" } }, { now: NOW });
  check("22:00 – 23:00 (not a window) -> refused", !after22.ok, reasonOf(after22));

  const past = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "10:00 – 11:00" } }, { now: NOW });
  check("slot already over (10:00–11:00 at 11:00) -> 409 SLOT_STARTED", !past.ok && past.status === 409 && past.reason === "SLOT_STARTED", reasonOf(past));
  const startsNow = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "11:00 – 12:00" } }, { now: NOW });
  check("slot starting right now (11:00 at 11:00) -> 409 SLOT_STARTED", !startsNow.ok && startsNow.status === 409 && startsNow.reason === "SLOT_STARTED", reasonOf(startsNow));
  const nextHour = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "12:00 – 13:00" } }, { now: NOW });
  check("next window today (12:00 at 11:00), no lead time (D44) -> accepted", nextHour.ok, reasonOf(nextHour));

  const passiveToday = buildOrderPayload(
    { customer, paymentMethod: "online", items: [{ productSlug: "test-kurabiye", variantId: "500g", quantity: 1 }], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "17:00 – 18:00" } },
    { now: NOW },
  );
  check("product passive at GOP today -> 409 NEXT_DAY_ONLY", !passiveToday.ok && passiveToday.status === 409 && passiveToday.reason === "NEXT_DAY_ONLY", reasonOf(passiveToday));

  const panora10 = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "panora", date: "2026-10-14", timeSlot: "10:00 – 11:00" } }, { now: NOW });
  check("Panora 10:00 (its windows start 12:00) -> 409", !panora10.ok && panora10.status === 409, reasonOf(panora10));

  const yesterday = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: "2026-10-11", timeSlot: "16:00 – 17:00" } }, { now: NOW });
  check("date in the past -> 409 DATE_UNAVAILABLE", !yesterday.ok && yesterday.status === 409 && yesterday.reason === "DATE_UNAVAILABLE", reasonOf(yesterday));
  const tooFar = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: "2026-12-11", timeSlot: "16:00 – 17:00" } }, { now: NOW });
  check("date beyond the 60-day horizon -> 409", !tooFar.ok && tooFar.status === 409, reasonOf(tooFar));

  const badSlot = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "16:30" } }, { now: NOW });
  check("malformed slot -> 400", !badSlot.ok && badSlot.status === 400, reasonOf(badSlot));

  console.log("\n── delivery: branch, zone and fee come from the address ──");
  const zone = resolveZone("Gölbaşı", "İncek");
  const spoof = buildOrderPayload(
    {
      customer,
      paymentMethod: "online",
      items: [macaron({ quantity: 12 })],
      delivery: { type: "delivery", branchSlug: "gop", zoneId: "zone-gop-cankaya", date: TODAY, timeSlot: "16:00 – 17:00", address: incekAddress },
      deliveryFee: 0,
      total: 1,
    },
    { now: NOW },
  );
  check("İncek address + branchSlug gop -> accepted", spoof.ok, reasonOf(spoof));
  check("…branch incek, zone from the address", delivery(spoof).branch_slug === "incek" && delivery(spoof).zone_id === zone?.id, JSON.stringify(delivery(spoof)));
  check("…delivery fee = İncek's stored fee (70, not GOP's 60), total = 540 + 70", spoof.ok && spoof.payload.delivery_fee === 70 && spoof.payload.total === 610 && spoof.deliveryFeeState === "paid");
  const outside = buildOrderPayload(
    { customer, paymentMethod: "online", items: [macaron()], delivery: { type: "delivery", date: TODAY, timeSlot: "16:00 – 17:00", address: { district: "Keçiören", neighborhood: "Bilinmeyen", addressLine: "Test sokak no 1 daire 2" } } },
    { now: NOW },
  );
  check("address outside every zone -> 409 DELIVERY_ZONE_NOT_FOUND", !outside.ok && outside.status === 409 && outside.reason === "DELIVERY_ZONE_NOT_FOUND", reasonOf(outside));

  console.log("\n── Europe/Istanbul, not the server's clock ──");
  const midnight = at("2026-10-12T00:30:00"); // still 2026-10-11 in UTC
  const utcToday = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: "2026-10-11", timeSlot: "18:00 – 19:00" } }, { now: midnight });
  check("00:30 Istanbul: yesterday's date (UTC 'today') -> 409", !utcToday.ok && utcToday.status === 409, reasonOf(utcToday));
  const istToday = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: "2026-10-12", timeSlot: "10:00 – 11:00" } }, { now: midnight });
  check("00:30 Istanbul: the Istanbul day's 10:00 slot -> accepted", istToday.ok, reasonOf(istToday));

  console.log("\n── variant price is the catalog's ──");
  const withVariants = allCatalogProducts().find((p) => (getProductDetail(p.slug)?.variants.length ?? 0) > 1);
  const variant = withVariants ? getProductDetail(withVariants.slug)!.variants[1] : null;
  if (withVariants && variant) {
    let accepted: Built | null = null;
    for (const branchSlug of ["gop", "panora", "incek"]) {
      const r = buildOrderPayload(
        { customer, paymentMethod: "online", items: [{ productSlug: withVariants.slug, variantId: variant.id, quantity: 1, unitPrice: 1 }], delivery: { type: "pickup", branchSlug, date: "2026-10-20", timeSlot: "14:00 – 15:00" } },
        { now: NOW },
      );
      if (r.ok) {
        accepted = r;
        break;
      }
    }
    const line = accepted?.ok ? (accepted.payload.items as { unit_price: number; variant_label: string }[])[0] : null;
    check(`${withVariants.slug} / ${variant.label}: unit price ${variant.price} from the catalog`, line?.unit_price === variant.price && line?.variant_label === variant.label, JSON.stringify(line));
  } else {
    check("a product with variants exists", false);
  }

  console.log("\n── payment-screen quote = the order's own figures ──");
  if (!spoof.ok || !pickupOk.ok) throw new Error("setup: payload rejected");
  const dq = quoteFromPayload(spoof.payload, spoof.deliveryFeeState);
  check("delivery quote: products 540, fee 70, total 610", dq.subtotal === 540 && dq.deliveryFee === 70 && dq.discount === 0 && dq.total === 610 && dq.deliveryFeeState === "paid", JSON.stringify(dq));
  check("…equals the payload the order is written from", dq.subtotal === spoof.payload.subtotal && dq.deliveryFee === spoof.payload.delivery_fee && dq.total === spoof.payload.total);
  check("…lines priced by the server (12 × 45), branch İncek", dq.lines.length === 1 && dq.lines[0].quantity === 12 && dq.lines[0].unitPrice === 45 && dq.lines[0].lineTotal === 540 && dq.branchName === getBranch("incek")?.name);
  const pq = quoteFromPayload(pickupOk.payload, pickupOk.deliveryFeeState);
  check("pickup quote: fee 0, total = products", pq.deliveryType === "pickup" && pq.deliveryFee === 0 && pq.total === pq.subtotal && pq.total === 90);

  console.log("\n── placing (memory store): demo, idempotent, zone kept ──");
  const requestPayload = { ...spoof.payload, client_request_id: "verify-orders-req-1" };
  const first = await placeOrder(requestPayload);
  const again = await placeOrder(requestPayload);
  check("same client_request_id twice -> same order number", first.orderNumber === again.orderNumber);
  const stored = await memoryOrders.get(first.orderNumber);
  check("stored: branch incek, zone from the address, demo, pending", stored?.branchId === "incek" && stored?.deliveryZoneId === zone?.id && stored?.isDemo === true && stored?.paymentStatus === "pending");
  check("stored total = the quote's total (fee included)", stored?.total === dq.total && stored?.deliveryFee === dq.deliveryFee);
  check("demo order carries no Funda Puan (points_redeemed 0, no ledger in memory)", (requestPayload as Record<string, unknown>).points_redeemed === 0);
  const withPoints = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron()], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "16:00 – 17:00" }, pointsToRedeem: 50 }, { now: NOW, customerUserId: "11111111-1111-4111-8111-111111111111" });
  check("points requested while Funda Puan is off -> 409 POINTS_DISABLED", !withPoints.ok && withPoints.status === 409 && withPoints.code === "POINTS_DISABLED");
  let memoryRefused = false;
  try {
    await placeOrder({ ...requestPayload, client_request_id: "verify-orders-points", points_redeemed: 10 });
  } catch (err) {
    memoryRefused = (err as Error).message === "points_not_allowed_for_demo";
  }
  check("memory store refuses a demo order carrying points", memoryRefused);

  console.log("\n── delivery minimum (D14): products − discount, fee excluded, pickup exempt ──");
  check("rule: 499.99 is short by 0.01", deliveryMinimumShortfall("delivery", 499.99) === 0.01);
  check("rule: 500 meets it", deliveryMinimumShortfall("delivery", 500) === 0);
  check("rule: 520 − 30 discount = 490 -> short by 10", deliveryMinimumShortfall("delivery", 520, 30) === 10);
  check("rule: the fee does not count (products 490) -> short by 10", deliveryMinimumShortfall("delivery", 490) === 10);
  check("rule: pickup is exempt", deliveryMinimumShortfall("pickup", 45) === 0);
  check("rule: kuruş-safe sum (0.1 + 0.2 + 499.7 = 500)", deliveryMinimumShortfall("delivery", 0.1 + 0.2 + 499.7) === 0);
  const deliver = (items: Record<string, unknown>[], address: Record<string, string> = incekAddress, date = TODAY, timeSlot = "16:00 – 17:00") =>
    buildOrderPayload({ customer, paymentMethod: "online", items, delivery: { type: "delivery", date, timeSlot, address } }, { now: NOW });
  const d495 = deliver([macaron({ quantity: 11 })]);
  check("delivery 11 × 45 = 495 -> 409 BELOW_MINIMUM, says ₺5 is missing", !d495.ok && d495.status === 409 && d495.reason === "BELOW_MINIMUM" && d495.error.includes("₺5 daha"), reasonOf(d495));
  const pick45 = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron({ quantity: 1 })], delivery: { type: "pickup", branchSlug: "incek", date: TODAY, timeSlot: "16:00 – 17:00" } }, { now: NOW });
  check("pickup 1 × 45 = 45 -> accepted (no minimum)", pick45.ok, reasonOf(pick45));
  // exactly 500 from catalog prices, if the catalog allows it
  const priced = allCatalogProducts().filter((p) => p.priceValue > 0);
  let exact: Built | null = null;
  let exactLabel = "";
  outer: for (const a of priced) {
    for (let x = 1; x <= 20; x += 1) {
      const rest = 500 - a.priceValue * x;
      if (rest < 0) break;
      const candidates: Record<string, unknown>[][] = rest === 0 ? [[{ productSlug: a.slug, quantity: x }]] : [];
      for (const b of priced) {
        if (b.slug !== a.slug && rest > 0 && rest % b.priceValue === 0 && rest / b.priceValue <= 20) {
          candidates.push([{ productSlug: a.slug, quantity: x }, { productSlug: b.slug, quantity: rest / b.priceValue }]);
        }
      }
      for (const items of candidates) {
        const r = deliver(items, incekAddress, "2026-10-20", "14:00 – 15:00");
        if (r.ok) {
          exact = r;
          exactLabel = items.map((i) => `${i.quantity} × ${i.productSlug}`).join(" + ");
          break outer;
        }
      }
    }
  }
  check(`exactly 500 (${exactLabel || "no combination"}) -> accepted`, Boolean(exact?.ok && exact.payload.subtotal === 500), reasonOf(exact ?? d495));

  console.log("\n── delivery fees (D15): unset / paid / free, kuruş, unreadable ──");
  const cayyolu = { district: "Çankaya", neighborhood: "Çayyolu", addressLine: "Test sokak no 1 daire 2" };
  const unsetFee = deliver([macaron({ quantity: 12 })], cayyolu);
  check("zone without a fee -> 409 DELIVERY_FEE_NOT_SET (never 0 TL)", !unsetFee.ok && unsetFee.status === 409 && unsetFee.reason === "DELIVERY_FEE_NOT_SET", reasonOf(unsetFee));
  const pickupSameBranch = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron({ quantity: 12 })], delivery: { type: "pickup", branchSlug: "incek", date: TODAY, timeSlot: "16:00 – 17:00" } }, { now: NOW });
  check("…pickup from that branch still works", pickupSameBranch.ok, reasonOf(pickupSameBranch));
  await fees.set("zone-incek-cankaya-south", "free", 0);
  const freeFee = deliver([macaron({ quantity: 12 })], cayyolu);
  check("explicitly free -> fee 0, total 540, state free", freeFee.ok && freeFee.payload.delivery_fee === 0 && freeFee.payload.total === 540 && freeFee.deliveryFeeState === "free", reasonOf(freeFee));
  check("…quote says free", freeFee.ok && quoteFromPayload(freeFee.payload, freeFee.deliveryFeeState).deliveryFeeState === "free");
  await fees.set("zone-incek-cankaya-south", "unset", null);
  check("back to unset -> refused again", deliver([macaron({ quantity: 12 })], cayyolu).ok === false);
  await fees.set("zone-incek-golbasi", "paid", 59.9);
  const kurus = deliver([macaron({ quantity: 12 })]);
  check("kuruş fee 59.90 -> total 599.90 exactly", kurus.ok && kurus.payload.delivery_fee === 59.9 && kurus.payload.total === 599.9, reasonOf(kurus));
  check("…shown without rounding: ₺59,90 / ₺599,90 / ₺1.050", formatTL(59.9) === "₺59,90" && formatTL(599.9) === "₺599,90" && formatTL(1050) === "₺1.050" && formatTL(0.1 + 0.2) === "₺0,30");
  await fees.fail(true);
  const down = deliver([macaron({ quantity: 12 })]);
  check("fees unreadable -> 503 DELIVERY_INFO_UNAVAILABLE (no older value used)", !down.ok && down.status === 503 && down.reason === "DELIVERY_INFO_UNAVAILABLE", reasonOf(down));
  const pickupDown = buildOrderPayload({ customer, paymentMethod: "online", items: [macaron({ quantity: 1 })], delivery: { type: "pickup", branchSlug: "gop", date: TODAY, timeSlot: "16:00 – 17:00" } }, { now: NOW });
  check("…pickup keeps working", pickupDown.ok, reasonOf(pickupDown));
  await fees.fail(false);
  await fees.set("zone-incek-golbasi", "paid", 70);

  console.log("\n── fee changes don't touch placed orders; a retry returns the first order ──");
  const placed70 = deliver([macaron({ quantity: 12 })]);
  if (!placed70.ok) throw new Error("setup: delivery payload rejected");
  const firstFee = await placeOrder({ ...placed70.payload, client_request_id: "verify-orders-fee-change" });
  await fees.set("zone-incek-golbasi", "paid", 80);
  const placed80 = deliver([macaron({ quantity: 12 })]);
  check("after the change a new quote uses 80 (total 620)", placed80.ok && placed80.payload.total === 620);
  const retry = placed80.ok ? await placeOrder({ ...placed80.payload, client_request_id: "verify-orders-fee-change" }) : null;
  const kept = await memoryOrders.get(firstFee.orderNumber);
  check("retry with the same request id -> same order number", retry?.orderNumber === firstFee.orderNumber);
  check("the stored order keeps fee 70 and total 610", kept?.deliveryFee === 70 && kept?.total === 610, JSON.stringify({ fee: kept?.deliveryFee, total: kept?.total }));
  const found = await findOrderByRequestId("verify-orders-fee-change");
  check("lookup by request id (used before re-validation) -> that order, total 610", found?.orderNumber === firstFee.orderNumber && found?.total === 610);
  await fees.set("zone-incek-golbasi", "paid", 70);

  console.log("\n── list: branch scope, delivery-date filter, paging ──");
  const base = (branchId: string | null, deliveryDate: string, fulfillmentType: "pickup" | "delivery" = "pickup"): NewOrderInput => ({
    branchId,
    deliveryZoneId: null,
    fulfillmentType,
    salesChannel: "web",
    customer: { fullName: "Liste Test", phone: "0555 000 00 00", email: "l@test.example" },
    address: null,
    items: [],
    deliveryDate,
    deliverySlot: "12:00 – 13:00",
    subtotal: 10,
    deliveryFee: 0,
    discount: 0,
    total: 10,
  });
  for (let i = 0; i < 28; i += 1) memoryOrders.create(base("gop", i < 10 ? "2026-10-15" : "2026-10-16"));
  const panoraOrder = memoryOrders.create(base("panora", "2026-10-15"));
  const incekDelivery = memoryOrders.create(base("incek", "2026-10-15", "delivery"));
  // an order from before 0007 has no branch (an FND code); since 0021 a new order always gets its
  // branch's code, so the old row is put in this process's store as it exists in the database
  const legacySeed = memoryOrders.create(base("gop", "2026-10-15", "delivery"));
  const orderRows = (globalThis as unknown as { __fundaOrders: Map<string, StoredOrder> }).__fundaOrders;
  orderRows.delete(legacySeed.orderNumber);
  const legacy: StoredOrder = { ...legacySeed, branchId: null, orderNumber: "FND-20261012-LEGACY", id: "ord_FND-20261012-LEGACY" };
  orderRows.set(legacy.orderNumber, legacy);

  const gopPage1 = await memoryOrders.list({ branchIds: ["gop"], limit: 25, offset: 0 });
  const gopPage2 = await memoryOrders.list({ branchIds: ["gop"], limit: 25, offset: 25 });
  check("GOP sees only GOP orders", [...gopPage1.rows, ...gopPage2.rows].every((o) => o.branchId === "gop"));
  check("paging: 25 + 3 rows, total 28", gopPage1.rows.length === 25 && gopPage2.rows.length === 3 && gopPage1.total === 28, `${gopPage1.rows.length}+${gopPage2.rows.length}/${gopPage1.total}`);
  check("newest first", gopPage1.rows[0].createdAt >= gopPage1.rows[24].createdAt);
  const gopDay = await memoryOrders.list({ branchIds: ["gop"], from: "2026-10-15", to: "2026-10-15", limit: 100, offset: 0 });
  check("delivery-date filter: 10 GOP orders on 15 Oct", gopDay.total === 10 && gopDay.rows.every((o) => o.deliveryDate === "2026-10-15"));
  const all = await memoryOrders.list({ branchIds: null, from: "2026-10-15", to: "2026-10-15", limit: 100, offset: 0 });
  check("Merkez sees every branch on 15 Oct (incl. a legacy order without branch)", all.total === 13 && all.rows.some((o) => o.branchId === null));
  check("status counts over the filtered set", all.statusCounts.new === 13);

  console.log("\n── status changes (A12) ──");
  const gop = { account: "sube:gop", name: "GOP" };
  const merkez = { account: "merkez", name: "Merkez Yönetim" };
  const change = (r: Partial<StatusChangeRequest> & { orderNumber: string }) =>
    memoryOrders.changeStatus({ toStatus: "confirmed", reason: null, actor: gop, branchIds: ["gop"], ...r });
  const gopOrder = gopPage1.rows[0];

  const foreign = await change({ orderNumber: panoraOrder.orderNumber });
  check("GOP advancing a Panora order -> FORBIDDEN", !foreign.ok && foreign.error === "FORBIDDEN");
  check("…the Panora order is untouched", (await memoryOrders.get(panoraOrder.orderNumber))?.orderStatus === "new");
  const foreignCancel = await change({ orderNumber: incekDelivery.orderNumber, toStatus: "cancelled", reason: "deneme gerekçe" });
  check("GOP cancelling an İncek order -> FORBIDDEN", !foreignCancel.ok && foreignCancel.error === "FORBIDDEN");
  const legacyByBranch = await change({ orderNumber: legacy.orderNumber });
  check("branch account on an order without branch -> FORBIDDEN", !legacyByBranch.ok && legacyByBranch.error === "FORBIDDEN");
  check("unknown order -> NOT_FOUND", !(await change({ orderNumber: "FND-YOK" })).ok);

  const skip = await change({ orderNumber: gopOrder.orderNumber, toStatus: "preparing" });
  check("skipping a step (new -> preparing) -> INVALID_TRANSITION", !skip.ok && skip.error === "INVALID_TRANSITION");
  const step = await change({ orderNumber: gopOrder.orderNumber, toStatus: "confirmed" });
  check("GOP advances its own order new -> confirmed", step.ok && step.order.orderStatus === "confirmed");
  check("…the change records account and time", step.ok && step.order.statusHistory.at(-1)?.actorAccount === "sube:gop" && Boolean(step.order.statusHistory.at(-1)?.at));
  const stale = await change({ orderNumber: gopOrder.orderNumber, toStatus: "confirmed" });
  check("same step sent twice (double click) -> INVALID_TRANSITION", !stale.ok && stale.error === "INVALID_TRANSITION");

  const noReason = await change({ orderNumber: gopOrder.orderNumber, toStatus: "cancelled", reason: "  " });
  check("cancel without a reason -> REASON_REQUIRED", !noReason.ok && noReason.error === "REASON_REQUIRED");
  const cancel = await change({ orderNumber: gopOrder.orderNumber, toStatus: "cancelled", reason: "  Müşteri aradı, vazgeçti  " });
  check("cancel with a reason -> cancelled", cancel.ok && cancel.order.orderStatus === "cancelled");
  check("…reason, account and time recorded", cancel.ok && cancel.order.cancellation?.reason === "Müşteri aradı, vazgeçti" && cancel.order.cancellation?.by === "GOP" && Boolean(cancel.order.cancellation?.at) && cancel.order.statusHistory.at(-1)?.reason === "Müşteri aradı, vazgeçti");
  const reopen = await change({ orderNumber: gopOrder.orderNumber, toStatus: "confirmed" });
  check("a cancelled order is closed", !reopen.ok && reopen.error === "ORDER_CLOSED");

  // the short flow (2026-12): pickup new -> confirmed -> delivered, never "Yolda"
  const pickup = gopPage1.rows[1];
  const pConfirm = await change({ orderNumber: pickup.orderNumber, toStatus: "confirmed" });
  check("pickup: new -> confirmed", pConfirm.ok && pConfirm.order.orderStatus === "confirmed");
  const pPrep = await change({ orderNumber: pickup.orderNumber, toStatus: "preparing" });
  check("pickup: confirmed -> preparing (removed step) -> INVALID_TRANSITION", !pPrep.ok && pPrep.error === "INVALID_TRANSITION");
  const pOut = await change({ orderNumber: pickup.orderNumber, toStatus: "out_for_delivery" });
  check("pickup: confirmed -> 'Yolda' -> INVALID_TRANSITION (no Yolda for pickup)", !pOut.ok && pOut.error === "INVALID_TRANSITION");
  const pDone = await change({ orderNumber: pickup.orderNumber, toStatus: "delivered" });
  check("pickup: confirmed -> delivered in one click", pDone.ok && pDone.order.orderStatus === "delivered" && pDone.order.statusHistory.length === 2);
  const pTwice = await change({ orderNumber: pickup.orderNumber, toStatus: "delivered" });
  check("pickup: 'Teslim Edildi' sent twice -> ORDER_CLOSED, one record", !pTwice.ok && pTwice.error === "ORDER_CLOSED" && (await memoryOrders.get(pickup.orderNumber))?.statusHistory.length === 2);
  const cancelDelivered = await change({ orderNumber: pickup.orderNumber, toStatus: "cancelled", reason: "geç kaldı" });
  check("a delivered order can't be cancelled", !cancelDelivered.ok && cancelDelivered.error === "ORDER_CLOSED");

  // delivery: new -> confirmed -> Yolda -> delivered; Merkez works on any branch
  const m = (r: Partial<StatusChangeRequest> & { orderNumber: string }) => change({ actor: merkez, branchIds: null, ...r });
  const dNewToOut = await m({ orderNumber: incekDelivery.orderNumber, toStatus: "out_for_delivery" });
  check("delivery: new -> 'Yolda' skips 'Onaylandı' -> INVALID_TRANSITION", !dNewToOut.ok && dNewToOut.error === "INVALID_TRANSITION");
  await m({ orderNumber: incekDelivery.orderNumber, toStatus: "confirmed" });
  const confirmedToDelivered = await m({ orderNumber: incekDelivery.orderNumber, toStatus: "delivered" });
  check("delivery: confirmed -> delivered skips 'Yolda' -> INVALID_TRANSITION", !confirmedToDelivered.ok && confirmedToDelivered.error === "INVALID_TRANSITION");
  const outFor = await m({ orderNumber: incekDelivery.orderNumber, toStatus: "out_for_delivery" });
  check("Merkez moves an İncek delivery order to 'Yolda'", outFor.ok && outFor.order.orderStatus === "out_for_delivery" && outFor.order.statusHistory.length === 2);
  const outTwice = await m({ orderNumber: incekDelivery.orderNumber, toStatus: "out_for_delivery" });
  check("'Yolda' sent twice (double click) -> INVALID_TRANSITION, one record", !outTwice.ok && outTwice.error === "INVALID_TRANSITION" && (await memoryOrders.get(incekDelivery.orderNumber))?.statusHistory.length === 2);
  const cancelOnTheWay = await m({ orderNumber: incekDelivery.orderNumber, toStatus: "cancelled", reason: "x" });
  check("cancel on the way with a too-short reason -> REASON_REQUIRED", !cancelOnTheWay.ok && cancelOnTheWay.error === "REASON_REQUIRED");
  const dDone = await m({ orderNumber: incekDelivery.orderNumber, toStatus: "delivered" });
  check("delivery: 'Yolda' -> delivered", dDone.ok && dDone.order.orderStatus === "delivered" && dDone.order.statusHistory.length === 3);

  // an order left in a former in-between step moves on in one click; its history stays
  for (const [status, type, next] of [["preparing", "delivery", "out_for_delivery"], ["ready", "delivery", "out_for_delivery"], ["preparing", "pickup", "delivered"], ["ready", "pickup", "delivered"]] as const) {
    const seed = memoryOrders.create(base("gop", "2026-10-16", type));
    const stuck: StoredOrder = { ...seed, orderStatus: status, statusHistory: [{ fromStatus: "new", toStatus: status, actorAccount: "sube:gop", actorName: "GOP", reason: null, at: "2026-10-12T08:00:00.000Z" }] };
    orderRows.set(stuck.orderNumber, stuck);
    const back = await change({ orderNumber: stuck.orderNumber, toStatus: status === "ready" ? "preparing" : "confirmed" });
    check(`old '${status}' (${type}) -> backwards -> INVALID_TRANSITION`, !back.ok && back.error === "INVALID_TRANSITION");
    const moved = await change({ orderNumber: stuck.orderNumber, toStatus: next });
    check(`old '${status}' (${type}) -> ${next} in one click, history kept`, moved.ok && moved.order.orderStatus === next && moved.order.statusHistory.length === 2 && moved.order.statusHistory[0].toStatus === status);
  }

  // before migration 0026 the database walks the long flow: the panel locks the short steps it would refuse
  check("before 0026: Onayla allowed, confirmed -> Yolda / Teslim Edildi locked", stepAllowed("new", "confirmed", "delivery", "legacy") && !stepAllowed("confirmed", "out_for_delivery", "delivery", "legacy") && !stepAllowed("confirmed", "delivered", "pickup", "legacy") && !stepAllowed("preparing", "out_for_delivery", "delivery", "legacy"));
  check("before 0026: old ready -> Yolda / pickup -> Teslim Edildi still allowed; after 0026 every short step", stepAllowed("ready", "out_for_delivery", "delivery", "legacy") && stepAllowed("ready", "delivered", "pickup", "legacy") && stepAllowed("out_for_delivery", "delivered", "delivery", "legacy") && stepAllowed("confirmed", "out_for_delivery", "delivery", "short"));
  check("short flow: confirmed -> out_for_delivery / pickup -> delivered", nextOrderStatus("confirmed", "delivery") === "out_for_delivery" && nextOrderStatus("confirmed", "pickup") === "delivered");
  check("short flow: nothing after delivered / cancelled", nextOrderStatus("delivered", "delivery") === null && nextOrderStatus("cancelled", "pickup") === null);

  const legacyByMerkez = await m({ orderNumber: legacy.orderNumber, toStatus: "cancelled", reason: "eski kayıt" });
  check("Merkez may cancel an order without branch", legacyByMerkez.ok);

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
