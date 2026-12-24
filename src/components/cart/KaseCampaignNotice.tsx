"use client";

import Link from "next/link";
import { useState } from "react";
import type { CartItem } from "@/lib/cart";
import { justCompletedByLatestAdd, useCartOffer } from "@/lib/campaigns/cart-offer";
import { KASE_GROUP_SIZE } from "@/lib/campaigns/four-for-three";

/**
 * The "4 Al 3 Öde" notice of the mini cart and the cart page (2026-12-23):
 * one short line for where the customer stands in the group of four, a thin
 * bordo-on-krem bar of four segments and — for the two reminders — a way to
 * the campaign's products. Only the products chosen for the campaign count. It
 * follows the cart at once (add, remove, quantity) and never states an amount:
 * the discount is a line of the totals only. Nothing for 0–1 of them. Not a
 * pop-up; the customer chooses the free product by choosing the products
 * themselves.
 *
 * When a group of four is completed the check is drawn once, a soft light
 * crosses the bar and the card takes one slow breath of bordo (globals.css,
 * `kc-*`; none of it with reduced motion). It plays for a change seen here,
 * and — for the mini cart, which opens right after "Sepete Ekle" — once when
 * it opens for the add that completed the group.
 */
export function KaseCampaignNotice({
  items,
  onNavigate,
  className = "",
}: {
  items: CartItem[];
  /** the mini cart closes its panel when the customer leaves for the campaign's products */
  onNavigate?: () => void;
  className?: string;
}) {
  const offer = useCartOffer(items);

  // the finishing motion: derived while rendering (no effect, no timer) — the keyed
  // elements below play their CSS animation once when `plays` changes
  const [seenFree, setSeenFree] = useState<number | null>(null);
  const [plays, setPlays] = useState(0);
  if (seenFree !== offer.freeCount) {
    setSeenFree(offer.freeCount);
    const completed = seenFree === null ? offer.freeCount > 0 && justCompletedByLatestAdd(items, offer.covers) : offer.freeCount > seenFree;
    if (completed) setPlays(plays + 1);
  }

  const notice = offer.notice;
  if (!notice) return null;
  const applied = notice.kind === "applied";

  return (
    <section aria-label="4 Al 3 Öde kampanyası" data-kase-campaign={notice.kind} className={`relative rounded-lg bg-cream px-3.5 py-3 ${className}`}>
      {plays > 0 && <span key={`ring-${plays}`} aria-hidden className="kc-ring" />}

      <div className="flex items-start gap-2">
        {applied && (
          <svg aria-hidden viewBox="0 0 18 18" className="mt-px h-[18px] w-[18px] shrink-0">
            <circle cx="9" cy="9" r="9" className="fill-burgundy" />
            <path
              key={`check-${plays}`}
              className={`stroke-cream-light ${plays > 0 ? "kc-check" : ""}`}
              d="M5.2 9.3l2.5 2.5 5-5.4"
              fill="none"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
        <p role="status" className="font-sans text-[13px] font-semibold leading-snug text-burgundy">
          {notice.text}
        </p>
      </div>

      <div
        role="progressbar"
        aria-label="4 Al 3 Öde: sepetteki kampanyalı ürün"
        aria-valuemin={0}
        aria-valuemax={KASE_GROUP_SIZE}
        aria-valuenow={offer.filled}
        className="relative mt-2.5 flex gap-1 overflow-hidden"
      >
        {Array.from({ length: KASE_GROUP_SIZE }, (_, i) => (
          <span key={i} className={`kc-seg h-[3px] flex-1 rounded-full ${i < offer.filled ? "bg-burgundy" : "bg-sand"}`} />
        ))}
        {plays > 0 && <span key={`light-${plays}`} aria-hidden className="kc-bar-light" />}
      </div>

      {notice.showBrowse && (
        <Link
          href={offer.browse.href}
          onClick={onNavigate}
          className="mt-3 inline-flex h-9 items-center rounded-md border border-burgundy/35 px-3.5 font-sans text-[12.5px] font-semibold text-burgundy transition-colors hover:border-burgundy hover:bg-burgundy/[0.05]"
        >
          {offer.browse.label}
        </Link>
      )}
    </section>
  );
}
