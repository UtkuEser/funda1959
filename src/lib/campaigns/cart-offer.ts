"use client";

/**
 * "4 Al 3 Öde" for the browser's cart (2026-12-23): the cart lines read
 * through the one rule (`four-for-three.ts`) with the products, branches and
 * end Merkez set for the campaign (`offer-store.ts`, 2026-12-24). A line
 * counts by its product's id, so lines added before a change follow it too.
 * The server never reads any of this: it decides from its own data.
 */

import { useSyncExternalStore } from "react";
import type { CartItem } from "@/lib/cart";
import { useDelivery } from "@/lib/delivery/context";
import { fourForThree, fourForThreeText, KASE_LISTING_HREF, type FourForThree } from "./four-for-three";
import { offerCoversBranch, type FourForThreeOffer } from "./offer";
import { getOffer, getServerOffer, subscribeOffer } from "./offer-store";

export type CartOffer = FourForThree & {
  /** the reminders' button: the listing with the campaign's products */
  browse: { href: string; label: string };
  /** the products the campaign covers for this cart (none when it doesn't run here) */
  covers: ReadonlySet<string>;
};

const NONE: ReadonlySet<string> = new Set();

function cartFourForThree(items: readonly CartItem[], offer: FourForThreeOffer | null, branchId: string | null): CartOffer {
  const covers = offer && offerCoversBranch(offer, branchId) ? new Set(offer.productIds) : NONE;
  const kaseOnly = offer?.kaseOnly ?? true;
  return {
    ...fourForThree(
      items.map((i) => ({ eligible: covers.has(i.productId), unitPrice: i.unitPrice, quantity: i.quantity })),
      { kaseOnly },
    ),
    browse: { href: offer?.browseHref ?? KASE_LISTING_HREF, label: fourForThreeText(kaseOnly).browse },
    covers,
  };
}

/** The campaign as it applies to this cart — every place that shows an amount or a reminder reads it here. */
export function useCartOffer(items: readonly CartItem[]): CartOffer {
  const offer = useSyncExternalStore(subscribeOffer, getOffer, getServerOffer);
  const { branch } = useDelivery();
  return cartFourForThree(items, offer, branch?.id ?? null);
}

/**
 * Did the campaign line added last complete a group of four, just now? The
 * mini cart opens right after "Sepete Ekle", so it never sees the cart change —
 * it asks this once, when it opens, to play the finishing motion for that add.
 */
export function justCompletedByLatestAdd(items: readonly CartItem[], covers: ReadonlySet<string>, withinMs = 4000): boolean {
  const counted = items.filter((i) => covers.has(i.productId));
  if (counted.length === 0) return false;
  const latest = counted.reduce((a, b) => (b.addedAt > a.addedAt ? b : a));
  if (Date.now() - latest.addedAt > withinMs) return false;
  const freeOf = (lines: readonly CartItem[]) => fourForThree(lines.map((i) => ({ eligible: true, unitPrice: i.unitPrice, quantity: i.quantity }))).freeCount;
  return freeOf(counted.filter((i) => i.id !== latest.id)) < freeOf(counted);
}
