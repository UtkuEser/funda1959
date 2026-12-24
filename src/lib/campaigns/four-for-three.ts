/**
 * "4 Al 3 Öde" (2026-12-23). The ONE rule of this campaign, used by the
 * browser (mini cart, cart, quick order, payment summary) and by the server
 * (quote and order creation, `buildOrderPayload`). Pure: no imports, safe on
 * both sides.
 *
 *   - valid only for the products Merkez chose for the campaign in the panel
 *     (migration 0027; before it: the whole Kase Tatlıları category). Which
 *     line is one of them is decided by the caller (`eligible`), the customer
 *     chooses any mix of them;
 *   - every full group of four gives one free: 4 → 1, 8 → 2, 12 → 3 …
 *     (the customer chooses the products themselves; nothing is added for them);
 *   - which unit is free: kase desserts mostly share one price, so it makes no
 *     difference; where prices differ the free unit of a group is the
 *     cheapest of its four, the groups made from the dearest units down —
 *     adding a product can therefore never lower the discount;
 *   - the browser only mirrors the figure. The server decides it again from
 *     the lines it re-priced itself, and that figure is what the order stores
 *     (orders.discount — the database checks total = products − discount −
 *     points + fee and the delivery minimum on products − discount).
 *
 * Nothing else about other campaigns, points or prices is touched here.
 */

/** the sub-category (lib/catalog/taxonomy.ts) the campaign started with */
export const KASE_CATEGORY_SLUG = "kase-tatlilari";
/** its listing — where "Kase Tatlılarını İncele" leads while the campaign covers exactly that category */
export const KASE_LISTING_HREF = `/lezzetlerimiz/${KASE_CATEGORY_SLUG}`;
/** pieces in a group — the 4th of every four is free */
export const KASE_GROUP_SIZE = 4;

/** The words of the notices, as given — no amount is ever part of them. */
export const FOUR_FOR_THREE_TEXT = {
  /** 2 kase (and 2 into the next group) */
  oneMore: "1 kase daha alın, 4. kase bizden!",
  /** 3 kase (and 3 into the next group) */
  pickFree: "4. kaseniz bizden! Hemen seçin.",
  /** 4 kase, and while a completed group is in the cart */
  applied: "4 Al 3 Öde kampanyası uygulandı.",
  /** the button of the two reminders */
  browse: "Kase Tatlılarını İncele",
  /** the line of the totals */
  totalsLabel: "4 Al 3 Öde İndirimi",
} as const;

/** The same notices when the campaign also covers products that are not kase desserts. */
const FOUR_FOR_THREE_PRODUCT_TEXT = {
  oneMore: "1 ürün daha alın, 4. ürün bizden!",
  pickFree: "4. ürününüz bizden! Hemen seçin.",
  applied: FOUR_FOR_THREE_TEXT.applied,
  browse: "Kampanya Ürünlerini İncele",
} as const;

/** The words that fit what the campaign covers: "kase" while every product of it is a kase dessert. */
export const fourForThreeText = (kaseOnly: boolean) => (kaseOnly ? FOUR_FOR_THREE_TEXT : FOUR_FOR_THREE_PRODUCT_TEXT);

/** A cart or order line, as far as the campaign cares. `eligible` = its product is one of the campaign's. */
export type OfferLine = {
  eligible: boolean;
  unitPrice: number;
  quantity: number;
};

export type OfferNotice = {
  kind: "one-more" | "pick-free" | "applied";
  text: string;
  /** the button to the campaign's products — for the two reminders only */
  showBrowse: boolean;
};

export type FourForThree = {
  /** campaign products in the cart / order */
  count: number;
  /** free ones: one per full group of four */
  freeCount: number;
  /** what comes off the products (kuruş precision); 0 until a group is full */
  discount: number;
  /** null with 0–1 of them: nothing to say */
  notice: OfferNotice | null;
  /** segments of the bar filled, 0–4: how far the group being built is (a full group shows 4) */
  filled: number;
};

const MAX_LINE_QUANTITY = 1000; // far above any real line (the cart and the server stop at 20) — only keeps the loop bounded

export function fourForThree(lines: readonly OfferLine[], { kaseOnly = true }: { kaseOnly?: boolean } = {}): FourForThree {
  const words = fourForThreeText(kaseOnly);
  const unitsKurus: number[] = [];
  for (const line of lines) {
    if (!line.eligible) continue;
    const quantity = Math.min(MAX_LINE_QUANTITY, Math.floor(Number(line.quantity)));
    const kurus = Math.round(Number(line.unitPrice) * 100);
    if (!Number.isFinite(quantity) || quantity < 1 || !Number.isFinite(kurus) || kurus <= 0) continue;
    for (let i = 0; i < quantity; i += 1) unitsKurus.push(kurus);
  }

  const count = unitsKurus.length;
  const freeCount = Math.floor(count / KASE_GROUP_SIZE);

  // groups made from the dearest units down; the 4th of each group (its cheapest) is the free one
  unitsKurus.sort((a, b) => b - a);
  let discountKurus = 0;
  for (let g = 1; g <= freeCount; g += 1) discountKurus += unitsKurus[g * KASE_GROUP_SIZE - 1];

  const rest = count % KASE_GROUP_SIZE;
  let notice: OfferNotice | null = null;
  if (rest === 2) notice = { kind: "one-more", text: words.oneMore, showBrowse: true };
  else if (rest === 3) notice = { kind: "pick-free", text: words.pickFree, showBrowse: true };
  else if (freeCount > 0) notice = { kind: "applied", text: words.applied, showBrowse: false };

  return {
    count,
    freeCount,
    discount: discountKurus / 100,
    notice,
    filled: count === 0 ? 0 : rest === 0 ? KASE_GROUP_SIZE : rest,
  };
}
