"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { setOffer } from "../campaigns/offer-store";
import { repriceItems, type CartItem } from "../cart";

/**
 * Keeps the cart's unit prices current (SUPABASE_PLAN.md, D5): the cart
 * stores the price a line was added at, so the cart, quick order and checkout
 * ask the server (POST /api/prices — the same pricing as quotes and orders)
 * and update the lines. The same answer carries the running "4 Al 3 Öde"
 * campaign (campaigns/offer-store), so a cart filled earlier follows a change
 * made in the panel. "failed": the prices could not be confirmed; the
 * payment step prices the order itself and takes none without a valid quote.
 */
export type CartPriceStatus = "checking" | "ok" | "failed";

// asked again on demand (`refreshCartPrices`): every mounted cart view shares the count
let asked = 0;
const askListeners = new Set<() => void>();
const subscribeAsked = (l: () => void) => {
  askListeners.add(l);
  return () => {
    askListeners.delete(l);
  };
};

/** Ask for current prices and campaign once more — after an order was refused because they changed. */
export function refreshCartPrices(): void {
  asked += 1;
  for (const l of askListeners) l();
}

export function useCartPriceSync(items: CartItem[]): CartPriceStatus {
  const round = useSyncExternalStore(subscribeAsked, () => asked, () => 0);
  // which lines to ask about — prices themselves are not part of the key
  const lineKey = JSON.stringify([...new Set(items.map((i) => `${i.productId}|${i.selectedVariant ?? ""}`))].sort());
  const key = `${round}#${lineKey}`;
  const [answer, setAnswer] = useState<{ key: string; status: CartPriceStatus } | null>(null);

  useEffect(() => {
    const lines = (JSON.parse(lineKey) as string[]).map((k) => {
      const [productId, variantId] = k.split("|");
      return { productId, variantId: variantId || null };
    });
    if (lines.length === 0) return;
    const ctrl = new AbortController();
    fetch("/api/prices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lines }),
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          lines?: { productId: string; variantId: string | null; unitPrice: number | null }[];
          offer?: unknown;
        } | null;
        if (!res.ok || !data?.ok || !data.lines) {
          setAnswer({ key, status: "failed" });
          return;
        }
        const current = new Map(data.lines.map((l) => [`${l.productId}|${l.variantId ?? ""}`, l.unitPrice]));
        const updates: Record<string, number> = {};
        for (const item of items) {
          const price = current.get(`${item.productId}|${item.selectedVariant ?? ""}`);
          if (typeof price === "number" && price > 0 && price !== item.unitPrice) updates[item.id] = price;
        }
        repriceItems(updates);
        if ("offer" in data) setOffer(data.offer);
        setAnswer({ key, status: "ok" });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setAnswer({ key, status: "failed" });
      });
    return () => ctrl.abort();
    // asks again only when the set of lines changes; `items` is read for its line ids
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return answer?.key === key ? answer.status : "checking";
}
