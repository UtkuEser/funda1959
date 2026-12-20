/**
 * Manual domain check for Aşama 4 (product prices, SUPABASE_PLAN.md D5, D16–D21) — run with:
 *   npx tsx scripts/verify-prices.ts
 * Not part of the build. No database: an in-memory price store with TEST
 * FIXTURE prices (not approved prices), the in-memory order store, fixed
 * Europe/Istanbul instants.
 *
 * 2026-12-21: the code catalogue (p1–p18) this script was written against is
 * empty since the products moved to the database (a5fd15e), so it crashed on
 * its first lookup. The same checks now run against test products registered
 * in this process only (scripts/test-catalog.ts + the price fixtures below):
 * a single price, sizes by servings, a pack (6/12/24), and weight products
 * priced per 1 kg with 500 g / 750 g worked out from it. Old prices (D18/D21)
 * exist only on code products, so their guards are checked on fixed objects.
 */
import { buildOrderPayload, quoteFromPayload, PRICES_UNAVAILABLE_ERROR } from "@/lib/order-server";
import { findOrderByRequestId, memoryOrders, placeOrder } from "@/lib/orders";
import {
  allCatalogProducts,
  canQuickAddToCart,
  getProductDetail,
  oldPriceShown,
  productSizes,
  setPublishedProducts,
  showsOldPrice,
  type CatalogProduct,
  type PublishedProduct,
} from "@/lib/data";
import { withWeightOptions } from "@/lib/catalog/weight";
import {
  applyPrice,
  applyPriceToDetail,
  catalogPriceSuffix,
  currentSizes,
  displayPriceMap,
  effectivePriceValue,
  effectiveUnitPrice,
  isPriceKeyOf,
  priceKey,
  priceLabel,
  pricedSizes,
  priceRowsForCalculation,
  priceRowsForDisplay,
  productPriceTableMissing,
} from "@/lib/pricing/prices";
import { requireTestEnvironmentForWrites } from "./test-environment-guard";
import { TEST_PRODUCTS } from "./test-catalog";
import { installMemoryFeeStore } from "./test-fee-store";
import { installMemoryPriceStore } from "./test-price-store";

let failures = 0;
function check(label: string, cond: boolean, detail = "") {
  console.log(`${cond ? "  ok  " : " FAIL "} ${label}${cond || !detail ? "" : `  -> ${detail}`}`);
  if (!cond) failures += 1;
}

const at = (iso: string) => new Date(`${iso}+03:00`);
const NOW = at("2026-10-12T11:00:00"); // Monday 11:00 Istanbul
const DAY = "2026-10-12";
const LATER = "2026-10-15"; // Thursday — every product can be ready at GOP
const customer = { fullName: "Test Kullanıcı", phone: "0555 123 45 67", email: "test@example.com" };
const incekAddress = { district: "Gölbaşı", neighborhood: "İncek", addressLine: "TONA Residence B blok 12" };
const incekPickup = { type: "pickup", branchSlug: "incek", date: DAY, timeSlot: "16:00 – 17:00" };

// price fixtures next to scripts/test-catalog.ts (this process only, never written anywhere)
const ALL = { gop: true, panora: true, incek: true };
const fixture = { shortDescription: "", imageUrl: null, allergens: null, isNew: false, isBestSeller: false, isGift: false, branchStock: ALL, updatedAt: "2026-10-01T09:00:00.000Z", cakeMessage: false };
const PRICE_PRODUCTS: PublishedProduct[] = [
  ...TEST_PRODUCTS,
  { ...fixture, id: "n7e570000b001", slug: "test-truf", name: "Test Trüf", categorySlug: "spesiyal-cikolatalar", sizes: [{ key: "6", price: 260 }, { key: "12", price: 520 }, { key: "24", price: 990 }] },
  { ...fixture, id: "n7e570000b002", slug: "test-baklava", name: "Test Baklava", categorySlug: "baklavalar", sizes: [{ key: "1kg", price: 1400 }] },
  { ...fixture, id: "n7e570000b003", slug: "test-profiterol", name: "Test Profiterol", categorySlug: "yas-pastalar", sizes: [{ key: "4-6", price: 720 }, { key: "8-10", price: 970 }, { key: "12-15", price: 1330 }, { key: "15-20", price: 1730 }] },
];
// short names for the checks
const ID = {
  macaron: TEST_PRODUCTS[0].id, // single 45
  pogaca: TEST_PRODUCTS[1].id, // single 50
  kurabiye: TEST_PRODUCTS[2].id, // 1 kg 900 (500 g / 750 g derived), passive at GOP
  pasta: TEST_PRODUCTS[3].id, // 4–6 1350, 8–10 1900
  truf: "n7e570000b001", // 6'lı 260, 12'li 520, 24'lü 990
  baklava: "n7e570000b002", // 1 kg 1400
  profiterol: "n7e570000b003", // 4–6 720 … 15–20 1730
};
let products: CatalogProduct[] = [];
const byId = (id: string) => products.find((p) => p.id === id) as CatalogProduct;
const slugOf = (id: string) => byId(id).slug;
type Built = ReturnType<typeof buildOrderPayload>;
type Line = { product_id: string; variant_id: string | null; variant_label: string | null; unit_price: number };
const reasonOf = (b: Built) => (b.ok ? "OK" : `${b.status} ${b.reason ?? ""} ${b.error}`);
const linesOf = (b: Built) => (b.ok ? (b.payload.items as Line[]) : []);
const unitOf = (b: Built, i: number) => linesOf(b)[i]?.unit_price;
const sizesText = (id: string, rows = priceRowsForCalculation()!) => currentSizes(byId(id), rows).map((v) => v.price).join("/");
const mapNow = () => displayPriceMap(products, priceRowsForDisplay());
// every order is paid online since 0022 / 2026-12 (the payment rule is checked in verify-orders)
const build = (input: Record<string, unknown>, opts: { now: Date }) => buildOrderPayload({ paymentMethod: "online", ...input }, opts);

async function main() {
  await requireTestEnvironmentForWrites("verify-prices");
  if (process.env.SUPABASE_URL) throw new Error("verify-prices: memory mode only (SUPABASE_URL is set)");
  setPublishedProducts(PRICE_PRODUCTS, [], {});
  const ids = new Set(Object.values(ID));
  products = allCatalogProducts().filter((p) => ids.has(p.id));
  check("test catalogue registered (7 products)", products.length === 7, String(products.length));
  const fees = installMemoryFeeStore();
  await fees.set("zone-incek-golbasi", "paid", 70); // test fixture
  const prices = installMemoryPriceStore();
  await prices.ready;

  console.log("\n── which prices Merkez can change: every single price and every size (D20) ──");
  const keys = products.flatMap((p) => {
    const sizes = productSizes(p);
    return sizes.length > 0 ? sizes.filter((s) => isPriceKeyOf(p, s.id)).map((s) => priceKey(p.id, s.id)) : [priceKey(p.id)];
  });
  const single = keys.filter((k) => k.endsWith("|")).map((k) => k.slice(0, -1));
  check("13 prices: 2 single prices + 11 sizes of 5 products (500 g / 750 g are not prices of their own)", keys.length === 13 && single.length === 2, `${keys.length}`);
  check("single prices: macaron, poğaça (key '')", single.sort().join(" ") === [ID.macaron, ID.pogaca].sort().join(" "), single.join(" "));
  check(
    "a size is a price of its own: pasta '8-10' yes; pasta '' / '7kg' no; macaron '' yes, macaron '6' no",
    isPriceKeyOf(byId(ID.pasta), "8-10") && !isPriceKeyOf(byId(ID.pasta), "") && !isPriceKeyOf(byId(ID.pasta), "7kg") && isPriceKeyOf(byId(ID.macaron), "") && !isPriceKeyOf(byId(ID.macaron), "6"),
  );
  check("weight: '1kg' is the price; '500g' / '750g' are worked out (not stored)", isPriceKeyOf(byId(ID.kurabiye), "1kg") && !isPriceKeyOf(byId(ID.kurabiye), "500g") && !isPriceKeyOf(byId(ID.kurabiye), "750g"));
  check("every size id fits 0009's variant_key check (^[0-9a-z.-]{0,20}$)", keys.every((k) => /^[0-9a-z.-]{0,20}$/.test(k.split("|")[1])));

  console.log("\n── starting values: the catalogue prices, unchanged (no multiplier, nothing new) ──");
  const START: Record<string, string> = {
    [ID.kurabiye]: "450/675/900",
    [ID.pasta]: "1350/1900",
    [ID.truf]: "260/520/990",
    [ID.baklava]: "700/1050/1400",
    [ID.profiterol]: "720/970/1330/1730",
  };
  const off = Object.keys(START).filter((id) => sizesText(id) !== START[id]);
  check("size prices as entered (5 products; 500 g = half, 750 g = three quarters of 1 kg)", off.length === 0 && products.filter((p) => productSizes(p).length > 0).length === 5, off.map((id) => `${id} ${sizesText(id)}`).join(" | "));
  check("single prices as entered: macaron 45, poğaça 50", byId(ID.macaron).priceValue === 45 && byId(ID.pogaca).priceValue === 50);
  check("product pages offer exactly these sizes", products.every((p) => JSON.stringify(getProductDetail(p.slug)!.variants) === JSON.stringify(productSizes(p))));
  const sized = products.filter((p) => productSizes(p).length > 0);
  check(
    "a product with sizes reaches the cart only with a size (size chooser on its page, no card quick-add)",
    sized.every((p) => getProductDetail(p.slug)!.variantKind !== "none" && !canQuickAddToCart(p)),
  );

  console.log("\n── cards show the smallest size's price, plainly (D16, D21) ──");
  const cardOf = (id: string, map?: Record<string, number>) => {
    const p = applyPrice(byId(id), map);
    return `${p.cardPrice} ${p.displayPrice}`;
  };
  check("weight: kurabiye 500 g ₺450, baklava 500 g ₺700", cardOf(ID.kurabiye) === "450 ₺450" && cardOf(ID.baklava) === "700 ₺700", [cardOf(ID.kurabiye), cardOf(ID.baklava)].join(" | "));
  check("pack: trüf 6'lı ₺260; serving: profiterol ₺720, pasta ₺1.350", cardOf(ID.truf) === "260 ₺260" && cardOf(ID.profiterol) === "720 ₺720" && cardOf(ID.pasta) === "1350 ₺1.350");
  check("no card says 'başlayan' / 'itibaren'", products.every((p) => !/başla|itibaren/i.test(p.displayPrice)));
  check("single-price cards: macaron '₺45', poğaça '₺50'", cardOf(ID.macaron) === "45 ₺45" && cardOf(ID.pogaca) === "50 ₺50");

  console.log("\n── struck-through old price: only with the size or product it belongs to (D18, D21) ──");
  check("database products carry no old price (none generated)", products.every((p) => !showsOldPrice(p) && productSizes(p).every((s) => !s.oldPrice)));
  // the guards themselves, on fixed objects (old prices exist on code products only)
  const oneOld = { oldPrice: "₺290", cardPrice: 240 };
  check("single price ₺240 with ₺290: shown; at 250 shown; at 290 or 300 hidden", showsOldPrice(oneOld) && showsOldPrice({ ...oneOld, cardPrice: 250 }) && !showsOldPrice({ ...oneOld, cardPrice: 290 }) && !showsOldPrice({ ...oneOld, cardPrice: 300 }));
  const packSizes = [
    { id: "6", label: "6'lı", price: 260 },
    { id: "12", label: "12'li", price: 520, oldPrice: "₺580" },
    { id: "24", label: "24'lü", price: 990 },
  ];
  const shownOld = (s: { oldPrice?: string; price: number }) => oldPriceShown(s.oldPrice, s.price);
  check("12'li ₺520 with ₺580 struck through; 6'lı / 24'lü without", shownOld(packSizes[1]) && !shownOld(packSizes[0]) && !shownOld(packSizes[2]));
  const at12 = (price: number) => shownOld(pricedSizes("x", packSizes, { "x|12": price })[1]);
  check("guard on a size: 12'li at 540 / 550 shown; at 580 or 600 hidden", at12(540) && at12(550) && !at12(580) && !at12(600));
  const kgWithOld = withWeightOptions([{ id: "1kg", label: "1 kg", price: 1000, oldPrice: "₺1.200" }]);
  check("a 1 kg old price is not carried to the worked-out 500 g / 750 g", kgWithOld.map((o) => `${o.id}:${"oldPrice" in o ? o.oldPrice : "-"}`).join(" ") === "500g:- 750g:- 1kg:₺1.200", JSON.stringify(kgWithOld));
  check(
    "no old price is generated when a price drops (macaron at 40, pasta 4–6 at 700)",
    !showsOldPrice(applyPrice(byId(ID.macaron), { [priceKey(ID.macaron)]: 40 })) && pricedSizes(ID.pasta, productSizes(byId(ID.pasta)), { [priceKey(ID.pasta, "4-6")]: 700 }).every((s) => !s.oldPrice),
  );

  console.log("\n── labels keep the catalogue unit; kuruş shown ──");
  check("database products have no unit after the amount", products.every((p) => catalogPriceSuffix(p) === ""));
  const withUnit = { price: "₺45 / adet" };
  check("a catalogue unit is kept: '₺45 / adet' at 49.90 -> '₺49,90 / adet'", catalogPriceSuffix(withUnit) === " / adet" && priceLabel(withUnit, 49.9) === "₺49,90 / adet");
  check("macaron at 49.90 -> '₺49,90'; poğaça at 100 -> '₺100'", priceLabel(byId(ID.macaron), 49.9) === "₺49,90" && priceLabel(byId(ID.pogaca), 100) === "₺100");

  console.log("\n── nothing stored: catalogue prices everywhere ──");
  const none = priceRowsForCalculation()!;
  check(
    "macaron 45, kurabiye 1 kg 900 / 500 g 450, trüf 12'li 520 (catalogue)",
    effectivePriceValue(byId(ID.macaron), none) === 45 && effectiveUnitPrice(byId(ID.kurabiye), "1kg", none) === 900 && effectiveUnitPrice(byId(ID.kurabiye), "500g", none) === 450 && effectiveUnitPrice(byId(ID.truf), "12", none) === 520,
  );
  check("a former 1 kg key ('kg') is read as '1kg'", effectiveUnitPrice(byId(ID.kurabiye), "kg", none) === 900);
  check("display map empty", Object.keys(mapNow()).length === 0);

  console.log("\n── Merkez sets macaron = 49,90 (fixture) ──");
  await prices.set(ID.macaron, 49.9);
  check("calculation and display: macaron 49.90, only its '' key in the map", effectivePriceValue(byId(ID.macaron), priceRowsForCalculation()!) === 49.9 && JSON.stringify(mapNow()) === JSON.stringify({ [priceKey(ID.macaron)]: 49.9 }));
  const card = applyPrice(byId(ID.macaron), mapNow());
  check("card: priceValue 49.9, label '₺49,90'; applying twice changes nothing", card.priceValue === 49.9 && card.displayPrice === "₺49,90" && applyPrice(card, mapNow()) === card);
  check("product without a stored price keeps its object", applyPrice(byId(ID.pogaca), mapNow()) === byId(ID.pogaca));
  const macaronPage = applyPriceToDetail(getProductDetail(slugOf(ID.macaron))!, mapNow());
  check("product page: basePrice 49.9, related products priced too", macaronPage.basePrice === 49.9 && macaronPage.priceValue === 49.9 && macaronPage.relatedProducts.every((p) => p.id !== ID.macaron || p.priceValue === 49.9));

  console.log("\n── every size is changed on its own (D20) ──");
  await prices.set(ID.pasta, 2100, "8-10");
  check("pasta 8–10 -> 2100: 4–6 stays 1350", sizesText(ID.pasta) === "1350/2100", sizesText(ID.pasta));
  check("card stays ₺1.350 (smallest size untouched)", cardOf(ID.pasta, mapNow()) === "1350 ₺1.350");
  const pastaPage = applyPriceToDetail(getProductDetail(slugOf(ID.pasta))!, mapNow());
  check("product page sizes 1350 / 2100, card price 1350", pastaPage.variants.map((v) => v.price).join("/") === "1350/2100" && pastaPage.cardPrice === 1350);
  await prices.set(ID.pasta, 1400, "4-6");
  check("pasta 4–6 -> 1400: card ₺1.400; 8–10 still 2100", cardOf(ID.pasta, mapNow()) === "1400 ₺1.400" && sizesText(ID.pasta) === "1400/2100");
  await prices.set(ID.truf, 540, "12");
  check("trüf 12'li -> 540: 6'lı 260, 24'lü 990; card stays ₺260", sizesText(ID.truf) === "260/540/990" && cardOf(ID.truf, mapNow()) === "260 ₺260");
  await prices.set(ID.baklava, 1500, "1kg");
  check("baklava 1 kg -> 1500: 500 g 750, 750 g 1125 worked out from it; card ₺750", sizesText(ID.baklava) === "750/1125/1500" && cardOf(ID.baklava, mapNow()) === "750 ₺750", `${sizesText(ID.baklava)} ${cardOf(ID.baklava, mapNow())}`);
  const baklavaPage = applyPriceToDetail(getProductDetail(slugOf(ID.baklava))!, mapNow());
  check("baklava page and quick order: 750 / 1125 / 1500", baklavaPage.variants.map((v) => v.price).join("/") === "750/1125/1500" && pricedSizes(ID.baklava, productSizes(byId(ID.baklava)), mapNow()).map((v) => v.price).join("/") === "750/1125/1500");
  check("other products untouched", [ID.kurabiye, ID.profiterol].every((id) => sizesText(id) === START[id]) && effectivePriceValue(byId(ID.pogaca), priceRowsForCalculation()!) === 50);

  console.log("\n── rows that are not a price of the product are ignored (never half-applied) ──");
  await prices.set(ID.kurabiye, 999); // '' row of a product with sizes
  await prices.set(ID.kurabiye, 1, "500g"); // a worked-out weight: never a price of its own
  await prices.set(ID.macaron, 1, "6"); // a size row on a single-price product
  await prices.set(ID.pasta, 5, "99"); // unknown size
  check(
    "kurabiye 450/675/900, card 450; macaron still 49.90; pasta 1400/2100",
    sizesText(ID.kurabiye) === "450/675/900" && cardOf(ID.kurabiye, mapNow()) === "450 ₺450" && effectivePriceValue(byId(ID.macaron), priceRowsForCalculation()!) === 49.9 && sizesText(ID.pasta) === "1400/2100",
    `${sizesText(ID.kurabiye)} ${cardOf(ID.kurabiye, mapNow())} ${sizesText(ID.pasta)}`,
  );
  const expectedKeys = [priceKey(ID.macaron), priceKey(ID.pasta, "4-6"), priceKey(ID.pasta, "8-10"), priceKey(ID.truf, "12"), priceKey(ID.baklava, "1kg")].sort();
  check("display map holds only real prices", Object.keys(mapNow()).sort().join(" ") === expectedKeys.join(" "), Object.keys(mapNow()).join(" "));

  console.log("\n── every price on the customer screens = the price the order is charged ──");
  const rows = priceRowsForCalculation()!;
  const map = mapNow();
  const mismatches: string[] = [];
  for (const p of products) {
    const cardP = applyPrice(p, map);
    const sizes = productSizes(p);
    if (sizes.length === 0) {
      const charged = effectiveUnitPrice(p, null, rows); // cart re-pricing, quote and order use this
      if (cardP.cardPrice !== charged || cardP.priceValue !== charged) mismatches.push(p.id);
      continue;
    }
    const page = applyPriceToDetail(getProductDetail(p.slug)!, map).variants; // product page
    const chips = pricedSizes(p.id, sizes, map); // quick order
    for (const s of sizes) {
      const charged = effectiveUnitPrice(p, s.id, rows);
      if (page.find((v) => v.id === s.id)?.price !== charged || chips.find((v) => v.id === s.id)?.price !== charged) mismatches.push(`${p.id}|${s.id}`);
    }
    if (cardP.cardPrice !== effectiveUnitPrice(p, sizes[0].id, rows)) mismatches.push(`${p.id} card`);
  }
  const shownPrices = products.reduce((n, p) => n + Math.max(1, productSizes(p).length), 0);
  check(`${shownPrices} prices (gram options included): card / product page / quick order = cart / quote / order`, mismatches.length === 0, mismatches.join(" "));

  console.log("\n── the order is priced from the price store (browser prices ignored) ──");
  const pickup = build(
    {
      customer,
      items: [
        { productSlug: slugOf(ID.macaron), quantity: 2, unitPrice: 1 },
        { productSlug: slugOf(ID.pogaca), quantity: 1, unitPrice: 1 },
        { productSlug: slugOf(ID.kurabiye), variantId: "1kg", quantity: 1, unitPrice: 1 },
        { productSlug: slugOf(ID.truf), variantId: "12", quantity: 1, unitPrice: 520 },
        { productSlug: slugOf(ID.truf), variantId: "6", quantity: 1, unitPrice: 1 },
        { productSlug: slugOf(ID.baklava), variantId: "750g", quantity: 1, unitPrice: 1 },
      ],
      delivery: incekPickup,
    },
    { now: NOW },
  );
  check("pickup İncek accepted", pickup.ok, reasonOf(pickup));
  check(
    "lines: macaron 49.90, poğaça 50 (catalogue), kurabiye 1 kg 900 (catalogue), trüf 12'li 540, 6'lı 260 (catalogue), baklava 750 g 1125 (from 1 kg 1500)",
    unitOf(pickup, 0) === 49.9 && unitOf(pickup, 1) === 50 && unitOf(pickup, 2) === 900 && unitOf(pickup, 3) === 540 && unitOf(pickup, 4) === 260 && unitOf(pickup, 5) === 1125,
    linesOf(pickup).map((l) => l.unit_price).join(" "),
  );
  check("size id and label kept on the line (12 / 12'li)", linesOf(pickup)[3]?.variant_id === "12" && linesOf(pickup)[3]?.variant_label === "12'li");
  check("subtotal = total = 99.80 + 50 + 900 + 540 + 260 + 1125 = 2974.80", pickup.ok && pickup.payload.subtotal === 2974.8 && pickup.payload.total === 2974.8, pickup.ok ? String(pickup.payload.total) : "");
  const q = pickup.ok ? quoteFromPayload(pickup.payload, pickup.deliveryFeeState) : null;
  check("payment-screen quote shows the same lines and total", q?.lines[0].unitPrice === 49.9 && q?.lines[0].lineTotal === 99.8 && q?.lines[3].unitPrice === 540 && q?.lines[3].variantLabel === "12'li" && q?.total === 2974.8);
  const cake = build({ customer, items: [{ productSlug: slugOf(ID.pasta), variantId: "8-10", quantity: 1, unitPrice: 1 }], delivery: { type: "pickup", branchSlug: "gop", date: LATER, timeSlot: "16:00 – 17:00" } }, { now: NOW });
  check("pasta 8–10 (stored 2100) for Thursday at GOP -> 2100", cake.ok && unitOf(cake, 0) === 2100, reasonOf(cake));
  const noSize = build({ customer, items: [{ productSlug: slugOf(ID.truf), quantity: 1 }], delivery: incekPickup }, { now: NOW });
  check("a product with sizes without a size -> 400 'Ürün için bir boyut seçin.'", !noSize.ok && noSize.status === 400 && noSize.error === "Ürün için bir boyut seçin.", reasonOf(noSize));
  const sizeOnSingle = build({ customer, items: [{ productSlug: slugOf(ID.macaron), variantId: "6", quantity: 1 }], delivery: incekPickup }, { now: NOW });
  const unknown = build({ customer, items: [{ productSlug: "yok-boyle-urun", quantity: 1 }], delivery: incekPickup }, { now: NOW });
  const badSize = build({ customer, items: [{ productSlug: slugOf(ID.kurabiye), variantId: "7kg", quantity: 1 }], delivery: incekPickup }, { now: NOW });
  check("size on a single-price product, unknown product, unknown size -> 400", [sizeOnSingle, unknown, badSize].every((b) => !b.ok && b.status === 400), [sizeOnSingle, unknown, badSize].map(reasonOf).join(" / "));

  console.log("\n── branch stock and delivery rules unchanged by prices ──");
  const passive = build({ customer, items: [{ productSlug: slugOf(ID.kurabiye), variantId: "500g", quantity: 1 }], delivery: { type: "pickup", branchSlug: "gop", date: DAY, timeSlot: "16:00 – 17:00" } }, { now: NOW });
  check("kurabiye passive at GOP today -> 409 NEXT_DAY_ONLY, whatever its price", !passive.ok && passive.status === 409 && passive.reason === "NEXT_DAY_ONLY", reasonOf(passive));

  console.log("\n── the delivery minimum uses current prices (D14) ──");
  const deliveryOf = (qty: number) =>
    build(
      { customer, items: [{ productSlug: slugOf(ID.macaron), quantity: qty }], delivery: { type: "delivery", branchSlug: "incek", date: DAY, timeSlot: "16:00 – 17:00", address: incekAddress } },
      { now: NOW },
    );
  const at499 = deliveryOf(10); // 10 × 49.90 = 499
  check("10 × 49.90 = 499 -> 409 BELOW_MINIMUM", !at499.ok && at499.reason === "BELOW_MINIMUM", reasonOf(at499));
  await prices.set(ID.macaron, 50);
  const at500 = deliveryOf(10);
  check("macaron = 50: 10 × 50 = 500 -> accepted, fee 70, total 570", at500.ok && at500.payload.subtotal === 500 && at500.payload.total === 570, reasonOf(at500));
  const trufDelivery = build(
    { customer, items: [{ productSlug: slugOf(ID.truf), variantId: "12", quantity: 1 }], delivery: { type: "delivery", branchSlug: "incek", date: DAY, timeSlot: "16:00 – 17:00", address: incekAddress } },
    { now: NOW },
  );
  check("12'li at 540 alone reaches the 500 minimum: 540 + 70 = 610", trufDelivery.ok && trufDelivery.payload.total === 610, reasonOf(trufDelivery));

  console.log("\n── placed orders keep their prices ──");
  const orderItems = [
    { productSlug: slugOf(ID.macaron), quantity: 10 },
    { productSlug: slugOf(ID.truf), variantId: "12", quantity: 2 },
  ];
  const incekDelivery = { type: "delivery", branchSlug: "incek", date: DAY, timeSlot: "16:00 – 17:00", address: incekAddress };
  const toPlace = build({ customer, items: orderItems, delivery: incekDelivery }, { now: NOW });
  check("order: 10 × 50 + 2 × 540 = 1580, fee 70, total 1650", toPlace.ok && toPlace.payload.subtotal === 1580 && toPlace.payload.total === 1650, reasonOf(toPlace));
  const placed = await placeOrder({ ...(toPlace.ok ? toPlace.payload : {}), client_request_id: "verify-prices-1" });
  await prices.set(ID.macaron, 52);
  await prices.set(ID.truf, 560, "12");
  const stored = await memoryOrders.get(placed.orderNumber);
  check(
    "after macaron -> 52 and 12'li -> 560 the order keeps 50 / 540 / 1580 / 1650",
    stored?.items[0].unitPrice === 50 && stored?.items[1].unitPrice === 540 && stored?.items[1].variantLabel === "12'li" && stored?.subtotal === 1580 && stored?.total === 1650,
    JSON.stringify(stored?.items.map((i) => [i.unitPrice, i.variantLabel])),
  );
  const retried = await findOrderByRequestId("verify-prices-1");
  check("same request id again -> the same order (still 1650)", retried?.orderNumber === placed.orderNumber && retried?.total === 1650);
  const later = build({ customer, items: orderItems, delivery: incekDelivery }, { now: NOW });
  check("a new order is priced 52 / 560: 520 + 1120 + 70 = 1710", later.ok && unitOf(later, 0) === 52 && unitOf(later, 1) === 560 && later.payload.total === 1710, reasonOf(later));

  console.log("\n── prices unreadable: no order or quote; display keeps the last good read ──");
  await prices.fail(true);
  const down = deliveryOf(10);
  check("buildOrderPayload -> 503, the prices message", !down.ok && down.status === 503 && down.error === PRICES_UNAVAILABLE_ERROR, reasonOf(down));
  check("calculation rows null; display rows still macaron = 52, 12'li = 560", priceRowsForCalculation() === null && mapNow()[priceKey(ID.macaron)] === 52 && mapNow()[priceKey(ID.truf, "12")] === 560);
  await prices.fail(false);
  check("readable again -> priced", deliveryOf(10).ok);

  console.log("\n── 0009 not applied: no stored price can exist -> catalogue prices, saving refused upstream ──");
  await prices.missingTable(true);
  const noTable = build(
    { customer, items: [{ productSlug: slugOf(ID.macaron), quantity: 12 }, { productSlug: slugOf(ID.truf), variantId: "12", quantity: 1 }, { productSlug: slugOf(ID.baklava), variantId: "500g", quantity: 1 }], delivery: incekPickup },
    { now: NOW },
  );
  check("table missing flagged; orders priced at the catalogue (macaron 45, 12'li 520, baklava 500 g 700)", productPriceTableMissing() && noTable.ok && unitOf(noTable, 0) === 45 && unitOf(noTable, 1) === 520 && unitOf(noTable, 2) === 700, reasonOf(noTable));
  await prices.missingTable(false);

  console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
