/**
 * Which products a campaign covers — the server side (migration 0027).
 *
 * The selection lives in `campaign_products` and is made by Merkez in the
 * panel (Kampanyalar > Kampanyayı Düzenle). "4 Al 3 Öde" is valid for exactly
 * those products, while its campaign record is active, inside its dates and
 * aimed at the order's branch: the order (`/api/orders`), its quote and the
 * cart's price check all read the record here and build the same offer.
 *
 * Before 0027 is applied there is no selection to read (`ready: false`): the
 * campaign covers the whole Kase Tatlıları category, as it did, and the panel
 * says the database update is missing. Server-only.
 */

import { allCatalogProducts, type CatalogProduct } from "../data";
import { isLocalProductPreview } from "../local-preview-mode";
import { isSupabaseConfigured, SupabaseRestError, supabaseRest, supabaseRestAll } from "../supabase-server";
import { KASE_CATEGORY_SLUG, KASE_GROUP_SIZE, KASE_LISTING_HREF } from "./four-for-three";
import { FOUR_FOR_THREE_CAMPAIGN, FOUR_FOR_THREE_PAGE, type FourForThreeOffer } from "./offer";
import type { CampaignBranchTarget, NewCampaignInput } from "./types";

if (typeof window !== "undefined") {
  throw new Error("campaigns/products-server.ts must never be imported on the client");
}

export type CampaignRecord = {
  id: string;
  active: boolean;
  startAt: string;
  endAt: string;
  branchIds: CampaignBranchTarget;
  /** the chosen products, on sale or not */
  productIds: string[];
};

/** `record: null` — the campaign was deleted. */
export type CampaignRead = { ready: false } | { ready: true; record: CampaignRecord | null };

const NOT_READY: CampaignRead = { ready: false };

/** The selection table isn't there: unknown relationship (PGRST200), table or function. */
const isMissing = (err: unknown) =>
  err instanceof SupabaseRestError &&
  (err.status === 404 || err.code === "PGRST200" || err.code === "PGRST202" || err.code === "PGRST205" || err.code === "42P01" || err.code === "42883");

// "0027 is missing" is remembered for a minute, so the cart doesn't ask in vain each time
const NOT_READY_MS = 60_000;
const shared = globalThis as unknown as {
  __fundaCampaignProductsMissingAt?: number;
  __fundaCampaignPageReads?: Map<string, { at: number; read: Promise<CampaignRead> }>;
};
const knownMissing = () => shared.__fundaCampaignProductsMissingAt !== undefined && Date.now() - shared.__fundaCampaignProductsMissingAt < NOT_READY_MS;

/** Is there a database to ask at all? (the local product preview has its own products, never the database's) */
const hasStore = () => isSupabaseConfigured() && !isLocalProductPreview();

type Row = {
  id: string;
  active: boolean;
  start_at: string;
  end_at: string;
  branch_ids: string[];
  campaign_products: { product_id: string }[];
};

/** One campaign with its products, by its permanent key — one request. Throws when the database can't be read. */
export async function readCampaignRecord(key: string): Promise<CampaignRead> {
  if (!hasStore() || knownMissing()) return NOT_READY;
  try {
    const rows = await supabaseRest<Row[]>(
      `/campaigns?select=id,active,start_at,end_at,branch_ids,campaign_products(product_id)&seed_key=eq.${encodeURIComponent(key)}&limit=1`,
    );
    delete shared.__fundaCampaignProductsMissingAt;
    const r = rows[0];
    if (!r) return { ready: true, record: null };
    return {
      ready: true,
      record: {
        id: r.id,
        active: r.active,
        startAt: r.start_at,
        endAt: r.end_at,
        branchIds: r.branch_ids.includes("all") ? "all" : r.branch_ids,
        productIds: r.campaign_products.map((p) => p.product_id),
      },
    };
  } catch (err) {
    if (!isMissing(err)) throw err;
    shared.__fundaCampaignProductsMissingAt = Date.now();
    return NOT_READY;
  }
}

export function campaignIsRunning(record: Pick<CampaignRecord, "active" | "startAt" | "endAt">, now: Date = new Date()): boolean {
  const t = now.getTime();
  return record.active && Date.parse(record.startAt) <= t && t < Date.parse(record.endAt);
}

/**
 * The running "4 Al 3 Öde" offer, or null when it doesn't run (passive, not
 * started, ended, deleted, or none of its products is on sale). Call after the
 * catalog was read: only products on sale count.
 */
export function fourForThreeOffer(read: CampaignRead, products: readonly CatalogProduct[] = allCatalogProducts(), now: Date = new Date()): FourForThreeOffer | null {
  const kase = products.filter((p) => p.categorySlug === KASE_CATEGORY_SLUG).map((p) => p.id);
  if (!read.ready) return { productIds: kase, branchIds: "all", endsAt: null, kaseOnly: true, browseHref: KASE_LISTING_HREF };
  const { record } = read;
  if (!record || !campaignIsRunning(record, now)) return null;
  const chosen = new Set(record.productIds);
  const onSale = products.filter((p) => chosen.has(p.id));
  if (onSale.length === 0) return null;
  const kaseOnly = onSale.every((p) => p.categorySlug === KASE_CATEGORY_SLUG);
  return {
    productIds: onSale.map((p) => p.id),
    branchIds: record.branchIds,
    endsAt: record.endAt,
    kaseOnly,
    // the category's listing while the campaign covers exactly it; otherwise the campaign's own page
    browseHref: kaseOnly && onSale.length === kase.length ? KASE_LISTING_HREF : FOUR_FOR_THREE_PAGE,
  };
}

/** Fresh, for a calculation (order, quote, cart prices). Throws when it can't be read. */
export const readFourForThree = () => readCampaignRecord(FOUR_FOR_THREE_CAMPAIGN);

/**
 * Can this order reach a group of four at all? With fewer pieces the campaign
 * doesn't matter, so a record that can't be read refuses nothing; with four or
 * more the order waits until it can — a discount is never guessed.
 */
export function fourForThreePossible(body: unknown): boolean {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return false;
  return items.reduce((n: number, i) => n + (Math.floor(Number((i as { quantity?: unknown } | null)?.quantity)) || 0), 0) >= KASE_GROUP_SIZE;
}

const PAGE_MAX_AGE_MS = 5_000;

/** For a campaign's page: a few seconds old at most (like the catalog); unreadable -> as if nothing were chosen. */
export async function readCampaignForPage(key: string): Promise<CampaignRead> {
  const reads = (shared.__fundaCampaignPageReads ??= new Map());
  const hit = reads.get(key);
  if (hit && Date.now() - hit.at < PAGE_MAX_AGE_MS) return hit.read;
  const read = readCampaignRecord(key).catch((err: unknown): CampaignRead => {
    console.error("[campaigns] campaign products could not be read", { key, error: (err as Error).message.slice(0, 200) });
    reads.delete(key);
    return NOT_READY;
  });
  reads.set(key, { at: Date.now(), read });
  return read;
}

/* -------------------------------------------------------------------------- */
/* panel                                                                       */
/* -------------------------------------------------------------------------- */

export type CampaignSelections = {
  /** false: migration 0027 isn't applied — nothing can be chosen yet */
  ready: boolean;
  /** campaign id -> its products */
  byCampaign: Record<string, string[]>;
};

/** Every campaign's products, for the panel. */
export async function listCampaignSelections(): Promise<CampaignSelections> {
  if (!hasStore()) return { ready: false, byCampaign: {} };
  try {
    const rows = await supabaseRestAll<{ campaign_id: string; product_id: string }>("/campaign_products?select=campaign_id,product_id", {
      order: "campaign_id.asc,product_id.asc",
      key: (r) => `${r.campaign_id}|${r.product_id}`,
    });
    delete shared.__fundaCampaignProductsMissingAt;
    const byCampaign: Record<string, string[]> = {};
    for (const r of rows) (byCampaign[r.campaign_id] ??= []).push(r.product_id);
    return { ready: true, byCampaign };
  } catch (err) {
    if (!isMissing(err)) throw err;
    shared.__fundaCampaignProductsMissingAt = Date.now();
    return { ready: false, byCampaign: {} };
  }
}

export type CampaignRefusal = "forbidden" | "not_found" | "version_conflict" | "invalid_fields" | "invalid_product";
const REFUSALS = new Set<string>(["forbidden", "not_found", "version_conflict", "invalid_fields", "invalid_product"]);

/** The database refused the save; nothing was written. */
export class CampaignRefusedError extends Error {
  constructor(readonly code: CampaignRefusal) {
    super(`campaign refused: ${code}`);
    this.name = "CampaignRefusedError";
  }
}

/**
 * A campaign and its products, saved whole or not at all (`save_campaign`).
 * `id` null = a new campaign; `expectedUpdatedAt` = the version the panel read;
 * `productIds` left out = the selection stays as it is. False: the database
 * doesn't have the function yet (0027) — nothing was written.
 */
export async function saveCampaign(
  actor: { name: string },
  input: { id: string | null; expectedUpdatedAt: string | null; fields: NewCampaignInput; productIds?: string[] },
): Promise<boolean> {
  if (!hasStore()) return false;
  const f = input.fields;
  try {
    await supabaseRest("/rpc/save_campaign", {
      method: "POST",
      body: JSON.stringify({
        p_payload: {
          actor_account: "merkez",
          actor: actor.name,
          ...(input.id ? { id: input.id, expected_updated_at: input.expectedUpdatedAt } : {}),
          fields: {
            title: f.title,
            description: f.description,
            image: f.image,
            ...(f.imageHasText !== undefined ? { image_has_text: f.imageHasText } : {}),
            start_at: f.startAt,
            end_at: f.endAt,
            cta_label: f.ctaLabel,
            cta_href: f.ctaHref,
            active: f.active,
            branch_ids: f.branchIds === "all" ? ["all"] : f.branchIds,
            priority: f.priority,
          },
          ...(input.productIds ? { product_ids: input.productIds } : {}),
        },
      }),
    });
    return true;
  } catch (err) {
    if (isMissing(err)) return false;
    if (err instanceof SupabaseRestError && err.dbMessage && REFUSALS.has(err.dbMessage)) throw new CampaignRefusedError(err.dbMessage as CampaignRefusal);
    throw err;
  }
}
