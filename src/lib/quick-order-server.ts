/**
 * Hızlı Sipariş on the server: the list is filtered, searched and cut into
 * pages here, so the page and the browser only ever hold the rows on screen
 * — never the whole catalog. Server-only.
 *
 * One list, one order: the storefront catalog (`catalogProductsForCategory`,
 * code products first, then the published panel products in publish order),
 * the same search matching and ranking as the site search (`rankProducts`),
 * then sliced by offset. Every answer carries the catalog `version` it was cut
 * from; the browser starts over when a later page comes from another version,
 * so no product is shown twice or skipped while the catalog changes.
 */

import { ALL_LISTING_SLUGS } from "./catalog/taxonomy";
import {
  catalogProductsForCategory,
  catalogVersion,
  type CatalogProduct,
} from "./data";
import { rankProducts } from "./search";
import { applyPrice, displayPriceMap, priceRowsForDisplay, pricedSizes, type PriceMap } from "./pricing/prices";
import { refreshProductPrices } from "./pricing/prices-server";
import { CATALOG_DISPLAY_MAX_AGE_MS, refreshCatalog } from "./catalog/server";
import { getQuickOrderMode, type QuickOrderMode } from "./quick-order-utils";
import { getProductAvailability, type CatalogAvailabilityVerdict, type DeliveryContext } from "./availability";
import { refreshInventory } from "./inventory/server-init";
import { refreshSlotStatus } from "./delivery/slot-status-server";
import { refreshDeliveryFees } from "./delivery/fees-server";
import { refreshDeliveryAreas } from "./delivery/areas-server";

if (typeof window !== "undefined") {
  throw new Error("quick-order-server.ts must never be imported on the client");
}

/** rows per answer: the first screenful and each further one */
export const QUICK_ORDER_PAGE_SIZE = 24;
const MAX_PAGE_SIZE = 48;
const MAX_QUERY_LENGTH = 80;

export type QuickOrderFilter = "all" | "bestseller";

export type QuickOrderQuery = {
  category: string;
  quick: QuickOrderFilter;
  query: string;
  /** "Bugün Teslim": only products the engine says can be delivered today (needs a resolved context) */
  availableToday: boolean;
  /** the customer's location; null = not chosen yet (no verdicts) */
  context: DeliveryContext | null;
  offset: number;
  limit: number;
};

/** A row's product: what the row shows and puts in the cart, at the current price — no description or detail fields. */
export type QuickOrderItem = {
  product: CatalogProduct;
  /** simple / variant (sizes at their current prices) / detailed */
  mode: QuickOrderMode;
  verdict: CatalogAvailabilityVerdict | null;
};

export type QuickOrderPageResult = {
  version: string;
  /** products matching the filters (all pages) */
  total: number;
  offset: number;
  items: QuickOrderItem[];
  /** offset of the next page, null after the last one */
  nextOffset: number | null;
};

/** "tumu", a main category or a sub-category of the shared taxonomy */
const CATEGORY_SLUGS = new Set(["tumu", ...ALL_LISTING_SLUGS]);

/** Request input -> a valid query (unknown values fall back to the page's defaults). */
export function toQuickOrderQuery(raw: Record<string, unknown>, context: DeliveryContext | null): QuickOrderQuery {
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : d);
  return {
    category: typeof raw.category === "string" && CATEGORY_SLUGS.has(raw.category) ? raw.category : "tumu",
    quick: raw.quick === "bestseller" ? "bestseller" : "all",
    query: typeof raw.query === "string" ? raw.query.slice(0, MAX_QUERY_LENGTH) : "",
    availableToday: raw.availableToday === true,
    context,
    offset: Math.max(0, num(raw.offset, 0)),
    limit: Math.min(MAX_PAGE_SIZE, Math.max(1, num(raw.limit, QUICK_ORDER_PAGE_SIZE))),
  };
}

/** A context the engine can answer for: a branch is known. */
export function isResolvedContext(c: DeliveryContext | null): c is DeliveryContext {
  return Boolean(c?.branchId);
}

function verdictOf(productId: string, context: DeliveryContext): CatalogAvailabilityVerdict {
  // the same engine call and the same fields as /api/availability (kind "catalog")
  const r = getProductAvailability({ productId, quantity: 1, context });
  return {
    available: r.available,
    reason: r.reason,
    earliestLabel: r.earliestAvailableSlot?.label ?? null,
    earliestDate: r.earliestAvailableDate,
    slotLabel: r.slots.find((s) => s.available)?.label ?? null,
  };
}

/** Only what a row reads (and the cart snapshot takes) — descriptions, tags and listing metadata stay on the server. */
function rowProduct(p: CatalogProduct): CatalogProduct {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    categorySlug: p.categorySlug,
    categoryName: p.categoryName,
    description: "",
    shortDescription: "",
    tags: [],
    gradient: p.gradient,
    image: p.image,
    priceValue: p.priceValue,
    cardPrice: p.cardPrice,
    displayPrice: p.displayPrice,
    ...(p.cardUnit ? { cardUnit: p.cardUnit } : {}),
    ...(p.imageAlt ? { imageAlt: p.imageAlt } : {}),
    ...(p.customizable ? { customizable: true } : {}),
    ...(p.marks?.length ? { marks: p.marks } : {}),
    ...(p.world ? { world: { ...p.world, note: null } } : {}),
  };
}

function toItem(p: CatalogProduct, prices: PriceMap, verdict: CatalogAvailabilityVerdict | null): QuickOrderItem {
  const priced = applyPrice(p, prices);
  const mode = getQuickOrderMode(priced);
  return {
    product: rowProduct(priced),
    mode: mode.kind === "variant" ? { ...mode, variants: pricedSizes(p.id, mode.variants, prices) } : mode,
    verdict,
  };
}

/**
 * One page of the quick-order list. Display reading (as the pages): the
 * catalog and prices may be a few seconds old; stock, fees and delivery areas
 * are refreshed only when verdicts are asked for (a resolved context).
 */
export async function getQuickOrderPage(q: QuickOrderQuery): Promise<QuickOrderPageResult> {
  const resolved = isResolvedContext(q.context);
  await Promise.all([
    refreshCatalog({ maxAgeMs: CATALOG_DISPLAY_MAX_AGE_MS }),
    refreshProductPrices({ maxAgeMs: CATALOG_DISPLAY_MAX_AGE_MS }),
    // the same reads (and reuse window) as /api/availability before it answers
    ...(resolved
      ? [refreshInventory({ maxAgeMs: 2000 }), refreshSlotStatus({ maxAgeMs: 2000 }), refreshDeliveryFees({ maxAgeMs: 2000 }), refreshDeliveryAreas({ maxAgeMs: 2000 })]
      : []),
  ]);
  const version = catalogVersion();

  let list = catalogProductsForCategory(q.category);
  if (q.quick === "bestseller") list = list.filter((p) => p.isBestSeller);
  list = rankProducts(list, q.query);

  const verdicts = new Map<string, CatalogAvailabilityVerdict>();
  if (resolved && q.availableToday) {
    // the filter needs every candidate's verdict; only the page's rows are sent back
    list = list.filter((p) => {
      const v = verdictOf(p.id, q.context!);
      verdicts.set(p.id, v);
      return v.available;
    });
  }

  const page = list.slice(q.offset, q.offset + q.limit);
  const prices = displayPriceMap(page, priceRowsForDisplay());
  const items = page.map((p) => toItem(p, prices, resolved ? (verdicts.get(p.id) ?? verdictOf(p.id, q.context!)) : null));
  const end = q.offset + page.length;
  return { version, total: list.length, offset: q.offset, items, nextOffset: end < list.length ? end : null };
}
