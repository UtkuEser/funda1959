"use client";

/**
 * Does a new line fit the order's shipping time? (2026-12 brief, "teslimat
 * uyumluluk kontrolü"). One order ships once, at one day + window, from one
 * branch. Before a line goes in, the WHOLE cart plus that line is checked on
 * the server (POST /api/availability, kind "cart") — at the time chosen for
 * the new line and, when the cart already has another time, at the cart's
 * time. Nothing here changes the cart or a time: the caller shows the result
 * and the customer decides (see CartFlowProvider).
 */

import { getCart, type CartItem } from "./cart";
import { cartDeliveryPlan } from "./cart-fulfillment";
import type { DeliveryContext } from "./availability/types";
import { isDeliveryFeeReason, isDeliveryTypeReason, reasonMessage, type CartAvailabilityResult } from "./availability";
import { timeStillOpen } from "./delivery/context";

export type DeliveryTime = { date: string; slotLabel: string };

export type NewLine = { productId: string; productSlug: string; variantId: string | null; quantity: number };

export type TimeFit =
  /** the cart + the line go out together at `time` — no other line changes */
  | { kind: "fits"; time: DeliveryTime; branchId: string }
  | {
      kind: "conflict";
      /** the time asked for the new line */
      chosen: DeliveryTime;
      /** the cart's current shipping time (null: the cart is empty or its time has passed) */
      cartTime: DeliveryTime | null;
      /** the whole order (cart + line) can go out at `chosen` */
      chosenWorksForAll: boolean;
      /** the line can join the cart at `cartTime` */
      cartTimeWorks: boolean;
      /** the earliest time the whole order (cart + line) can go out together */
      earliest: DeliveryTime | null;
      branchId: string | null;
    }
  | { kind: "error"; message: string };

const slotStart = (label: string): string | undefined => label.match(/\d{2}:\d{2}/)?.[0];

export const sameTime = (a: DeliveryTime | null, b: DeliveryTime | null): boolean =>
  Boolean(a && b && a.date === b.date && slotStart(a.slotLabel) === slotStart(b.slotLabel));

/** The cart's shipping time while it is still bookable; null for an empty cart, a line without a time or a passed time. */
export function openCartTime(items: CartItem[] = getCart()): DeliveryTime | null {
  if (items.length === 0) return null;
  const plan = cartDeliveryPlan(items);
  if (!plan.date || !plan.slotLabel || plan.incomplete) return null;
  const t = { date: plan.date, slotLabel: plan.slotLabel };
  return timeStillOpen(t) ? t : null;
}

async function checkAt(context: DeliveryContext, items: CartItem[], line: NewLine, time: DeliveryTime | null) {
  return fetch("/api/availability", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: "cart",
      context,
      items: [
        ...items.map((i) => ({ productId: i.productId, productSlug: i.slug, variantId: i.selectedVariant, quantity: i.quantity })),
        line,
      ],
      date: time?.date,
      slotStart: time ? slotStart(time.slotLabel) : undefined,
    }),
  })
    .then((r) => (r.ok ? (r.json() as Promise<CartAvailabilityResult>) : null))
    .catch(() => null);
}

const worksAt = (res: CartAvailabilityResult | null, time: DeliveryTime) =>
  Boolean(res?.available && res.requestedDate === time.date && res.branchId);

export async function checkTimeFit(input: { line: NewLine; context: DeliveryContext; chosen: DeliveryTime; exceptId?: string }): Promise<TimeFit> {
  const { line, context, chosen } = input;
  // a line being edited is checked as its new self: the rest of the cart + the edited line
  const items = getCart().filter((i) => i.id !== input.exceptId);

  if (!timeStillOpen(chosen)) {
    return { kind: "error", message: "Seçtiğiniz teslimat saati geçti; lütfen yeni bir gün ve saat seçin." };
  }

  const cartTime = openCartTime(items);
  const differs = items.length > 0 && !sameTime(cartTime, chosen);
  const [atChosen, atCart] = await Promise.all([
    checkAt(context, items, line, chosen),
    differs && cartTime ? checkAt(context, items, line, cartTime) : Promise.resolve(null),
  ]);
  if (!atChosen) return { kind: "error", message: "Uygunluk kontrol edilemedi. Lütfen tekrar deneyin." };

  // one order = one branch: a cart prepared by another branch is completed (or emptied) first
  if (atChosen.branchId && items.some((i) => i.branch != null && i.branch !== atChosen.branchId)) {
    return { kind: "error", message: "Sepetinizde başka bir şubeden ürün var. Önce mevcut siparişi tamamlayın ya da sepeti boşaltın." };
  }
  // a product handed over one way only (panel): this one, or one already in the cart
  const wrongWay = atChosen.itemIssues.find((i) => isDeliveryTypeReason(i.reason));
  if (wrongWay) {
    const inCart = wrongWay.productId !== line.productId;
    return { kind: "error", message: `${inCart ? `Sepetinizdeki ${wrongWay.productName}: ` : ""}${reasonMessage(wrongWay.reason)}` };
  }
  // the whole delivery is refused (no fee for the zone), or the branch doesn't carry this product at all
  const blocking = atChosen.itemIssues.find(
    (i) => (i.productId === "*" && isDeliveryFeeReason(i.reason)) || (i.productId === line.productId && i.reason === "PRODUCT_DISABLED_AT_BRANCH"),
  );
  if (blocking) return { kind: "error", message: reasonMessage(blocking.reason) };

  const chosenWorksForAll = worksAt(atChosen, chosen);
  if (chosenWorksForAll && !differs) return { kind: "fits", time: chosen, branchId: atChosen.branchId! };

  const earliest = atChosen.earliestAvailableSlot
    ? { date: atChosen.earliestAvailableSlot.date, slotLabel: atChosen.earliestAvailableSlot.label }
    : null;
  if (!chosenWorksForAll && !earliest && !(cartTime && worksAt(atCart, cartTime))) {
    return { kind: "error", message: "Bu ürün sepetinizdeki ürünlerle birlikte önümüzdeki günlerde gönderilemiyor." };
  }
  return {
    kind: "conflict",
    chosen,
    cartTime: items.length > 0 ? cartTime : null,
    chosenWorksForAll,
    cartTimeWorks: Boolean(cartTime && worksAt(atCart, cartTime)),
    earliest,
    branchId: atChosen.branchId,
  };
}
