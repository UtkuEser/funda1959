/**
 * What "4 Al 3 Öde" covers right now — the campaign's products, branches and
 * end, as Merkez set them in the panel (Kampanyalar). Client-safe types and
 * pure helpers; the server builds it (`products-server.ts`), the cart keeps the
 * last answer (`offer-store.ts`).
 */

import type { CampaignBranchTarget } from "./types";

/** campaigns.seed_key of the campaign the cart's discount belongs to */
export const FOUR_FOR_THREE_CAMPAIGN = "cmp_4_al_3_ode";
/** its own page: lists exactly the campaign's products */
export const FOUR_FOR_THREE_PAGE = "/kampanyalar/4-al-3-ode";

/** The running campaign. No campaign running (passive, not started, ended) = null, never an empty offer. */
export type FourForThreeOffer = {
  /** the products it is valid for */
  productIds: string[];
  branchIds: CampaignBranchTarget;
  /** ISO instant it ends; null: the campaign record is not tied to the discount yet (before migration 0027) */
  endsAt: string | null;
  /** every product of it on sale is a kase dessert: the notices say "kase", otherwise "ürün" */
  kaseOnly: boolean;
  /** where the reminders' button leads: the listing with exactly these products */
  browseHref: string;
};

/**
 * Is the campaign valid for an order of this branch? While the branch isn't
 * known yet (no address / store chosen) a campaign limited to some branches is
 * not promised.
 */
export function offerCoversBranch(offer: Pick<FourForThreeOffer, "branchIds">, branchId: string | null): boolean {
  return offer.branchIds === "all" || (branchId !== null && offer.branchIds.includes(branchId));
}

export function offerEnded(offer: Pick<FourForThreeOffer, "endsAt">, nowMs: number): boolean {
  return offer.endsAt !== null && nowMs >= Date.parse(offer.endsAt);
}

/** An offer as it arrives over the network or from storage -> a usable one, or null when it isn't one. */
export function parseOffer(raw: unknown): FourForThreeOffer | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
  if (!ids(o.productIds) || (o.branchIds !== "all" && !ids(o.branchIds))) return null;
  if (o.endsAt !== null && (typeof o.endsAt !== "string" || Number.isNaN(Date.parse(o.endsAt)))) return null;
  if (typeof o.browseHref !== "string" || !o.browseHref.startsWith("/") || o.browseHref.startsWith("//")) return null;
  return {
    productIds: o.productIds,
    branchIds: o.branchIds as CampaignBranchTarget,
    endsAt: o.endsAt as string | null,
    kaseOnly: o.kaseOnly !== false,
    browseHref: o.browseHref,
  };
}
