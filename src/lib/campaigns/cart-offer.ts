/**
 * "4 Al 3 Öde" for the browser's cart (2026-12-23): the cart lines read through
 * the one rule (`four-for-three.ts`). A cart line carries its category's NAME
 * (`categoryName`, set when it was added) — the same reading the cart
 * suggestions use — so lines added before this campaign existed count too.
 * The server never reads this: it decides from its own product data.
 */

import type { CartItem } from "@/lib/cart";
import { subCategory } from "@/lib/catalog/taxonomy";
import { KASE_CATEGORY_SLUG, fourForThree, type FourForThree } from "./four-for-three";

const KASE_CATEGORY_NAME = subCategory(KASE_CATEGORY_SLUG)?.label ?? "Kase Tatlıları";

export const isKaseLine = (item: Pick<CartItem, "categoryName">): boolean => item.categoryName === KASE_CATEGORY_NAME;

export function cartFourForThree(items: readonly CartItem[]): FourForThree {
  return fourForThree(
    items.map((i) => ({
      categorySlug: isKaseLine(i) ? KASE_CATEGORY_SLUG : null,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
    })),
  );
}

/**
 * Did the kase line added last complete a group of four, just now? The mini
 * cart opens right after "Sepete Ekle", so it never sees the cart change — it
 * asks this once, when it opens, to play the finishing motion for that add.
 */
export function justCompletedByLatestAdd(items: readonly CartItem[], withinMs = 4000): boolean {
  const kase = items.filter(isKaseLine);
  if (kase.length === 0) return false;
  const latest = kase.reduce((a, b) => (b.addedAt > a.addedAt ? b : a));
  if (Date.now() - latest.addedAt > withinMs) return false;
  const without = cartFourForThree(items.filter((i) => i.id !== latest.id)).freeCount;
  return without < cartFourForThree(items).freeCount;
}
