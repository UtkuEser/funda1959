/**
 * The storefront catalog on the server (D45): the code products plus the
 * PUBLISHED products added in the panel, registered in `lib/data.ts` after
 * each read. Server-only.
 *
 * Same reading rules as the prices (§3 "Önbellek"):
 *   display (pages, search, availability) — a read reused for a few seconds in
 *     this process; if it fails, the last successful list stays;
 *   calculation (quote, order, cart re-pricing, admin price save) — read fresh;
 *     if it fails the caller answers 503, no older list is used.
 * Drafts and unpublished products are never read here: the storefront view
 * returns published rows only. Code products Merkez took off the site (D48)
 * are read along and left out of every storefront list.
 */

import {
  allCatalogProducts,
  hiddenProductIds,
  publishedProducts,
  resolveCatalogListing,
  setPublishedProducts,
  storefrontExtras,
  type PublishedProduct,
  type StorefrontExtras,
} from "../data";
import { EMPTY_ALLERGENS } from "./allergens";
import { cardContent } from "./content";
import { readStorefrontExtras } from "./extras";
import { displayPriceMap, priceRowsForDisplay, type PriceMap } from "../pricing/prices";
import { refreshProductPrices } from "../pricing/prices-server";
import { productStore, type StorefrontRow } from "./store";
import { productImageUrl } from "./storage";
import { readHiddenProducts } from "./visibility";
import { listingsWithProducts } from "./taxonomy";

if (typeof window !== "undefined") {
  throw new Error("catalog/server.ts must never be imported on the client");
}

export const CATALOG_UNAVAILABLE_ERROR = "Ürün bilgileri şu an doğrulanamadı. Lütfen biraz sonra tekrar deneyin.";

/** The published list could not be read for a calculation — no older list is used. */
export class CatalogUnavailableError extends Error {
  constructor(detail: string) {
    super(`catalog unavailable — ${detail}`);
    this.name = "CatalogUnavailableError";
  }
}

/** How long a display read may be reused in this process (as for prices). */
export const CATALOG_DISPLAY_MAX_AGE_MS = 5_000;

const shared = globalThis as unknown as {
  __fundaCatalogReadAt?: number;
  __fundaCatalogInflight?: Promise<void>;
};

function toPublished(r: StorefrontRow): PublishedProduct {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    categorySlug: r.category_slug,
    shortDescription: r.short_description,
    imageUrl: r.image_path ? productImageUrl(r.image_path) : null,
    sizes: (r.sizes ?? []).map((s) => ({ key: s.key, price: Number(s.price), ...(s.label ? { label: s.label } : {}) })),
    allergens: r.allergens,
    cakeMessage: r.cake_message,
    isNew: r.is_new,
    isBestSeller: r.is_best_seller,
    isGift: r.is_gift,
    branchStock: r.branch_stock ?? {},
    updatedAt: r.updated_at,
  };
}

/** Details and labels (0018) are extra information: if they can't be read the catalog still loads, without them. */
async function loadExtras(): Promise<StorefrontExtras> {
  try {
    return (await readStorefrontExtras()).map;
  } catch (err) {
    console.error("[catalog] product details / labels could not be read", { error: (err as Error).message.slice(0, 200) });
    return storefrontExtras(); // the last successful read stays
  }
}

async function load(): Promise<void> {
  // the published panel products, the code products off the site (D48) and the details / labels (0018), read together
  const [{ rows }, { hidden }, extras] = await Promise.all([productStore.listPublished(), readHiddenProducts(), loadExtras()]);
  setPublishedProducts(rows.map(toPublished), hidden, extras);
  shared.__fundaCatalogReadAt = Date.now();
}

/**
 * Reads the published products and registers them.
 *   strict: a failed read throws `CatalogUnavailableError`.
 *   lenient (default): logged; the last registered list stays.
 * `maxAgeMs` lets display paths reuse a read that is a few seconds old;
 * concurrent display reads share one request.
 */
export async function refreshCatalog({ strict = false, maxAgeMs = 0 }: { strict?: boolean; maxAgeMs?: number } = {}): Promise<void> {
  const at = shared.__fundaCatalogReadAt;
  if (maxAgeMs > 0 && at !== undefined && Date.now() - at < maxAgeMs) return;
  let run: Promise<void> | undefined;
  try {
    if (maxAgeMs > 0 && shared.__fundaCatalogInflight) {
      await shared.__fundaCatalogInflight;
      return;
    }
    run = load();
    if (maxAgeMs > 0) shared.__fundaCatalogInflight = run;
    await run;
  } catch (err) {
    delete shared.__fundaCatalogReadAt;
    console.error("[catalog] published products could not be read", { error: (err as Error).message.slice(0, 200) });
    if (strict) throw new CatalogUnavailableError((err as Error).message.slice(0, 200));
  } finally {
    if (run && shared.__fundaCatalogInflight === run) delete shared.__fundaCatalogInflight;
  }
}

/**
 * Whether the published products were read successfully in this process
 * and nothing has failed since (a failed read clears it). SEO uses it so a
 * category only counts as empty when that is really known — never because
 * the database could not be reached, timed out or answered incompletely.
 */
export function catalogReadConfirmed(): boolean {
  return shared.__fundaCatalogReadAt !== undefined;
}

/**
 * The listings (main and sub-category slugs) that have products on the shop,
 * from the last read — call after a catalog read. Null when that read is not
 * confirmed (database error, time-out, incomplete answer): then every
 * category is shown, so a passing fault never hides one from customers.
 */
export function visibleListings(): string[] | null {
  if (!catalogReadConfirmed()) return null;
  return [...listingsWithProducts(allCatalogProducts())];
}

/** After a change in the panel: the next read in this process goes to the database. */
export function invalidateCatalog(): void {
  delete shared.__fundaCatalogReadAt;
}

/** The extras without the texts, photos and search fields only a product's own page shows (0029) — that page gets them with its product. */
function browserExtras(all: StorefrontExtras): StorefrontExtras {
  if (!Object.values(all).some((x) => x.content)) return all;
  const out: StorefrontExtras = {};
  for (const [id, { content, ...x }] of Object.entries(all)) {
    const card = cardContent(content);
    out[id] = card ? { ...x, content: card } : x;
  }
  return out;
}

/**
 * What a storefront page hands to the browser: current display prices and
 * the published products added in the panel — both read together, not one
 * after the other.
 */
export async function getStorefrontData(): Promise<{ prices: PriceMap; products: PublishedProduct[]; hidden: string[]; extras: StorefrontExtras }> {
  await Promise.all([
    refreshCatalog({ maxAgeMs: CATALOG_DISPLAY_MAX_AGE_MS }),
    refreshProductPrices({ maxAgeMs: CATALOG_DISPLAY_MAX_AGE_MS }),
  ]);
  return {
    prices: displayPriceMap(allCatalogProducts(), priceRowsForDisplay()),
    products: publishedProducts(),
    hidden: hiddenProductIds(),
    extras: browserExtras(storefrontExtras()),
  };
}

/**
 * What a product listing (/lezzetlerimiz, /lezzetlerimiz/[kategori],
 * /hediyelikler…) hands to the browser: only the products of that listing,
 * only the fields a card reads, only their prices, and of the details (0018)
 * only the labels and the card's own fields. Ingredients, allergens, descriptions and branch stock stay
 * on the server — the product page sends them for its one product.
 * `listingSlug` as `resolveCatalogListing` takes it; the order is the
 * catalog's own, unchanged.
 */
export async function getListingData(listingSlug: string): Promise<{ prices: PriceMap; products: PublishedProduct[]; hidden: string[]; extras: StorefrontExtras }> {
  await Promise.all([
    refreshCatalog({ maxAgeMs: CATALOG_DISPLAY_MAX_AGE_MS }),
    refreshProductPrices({ maxAgeMs: CATALOG_DISPLAY_MAX_AGE_MS }),
  ]);
  const listed = resolveCatalogListing(listingSlug)?.products ?? allCatalogProducts();
  const ids = new Set(listed.map((p) => p.id));
  const all = storefrontExtras();
  const extras: StorefrontExtras = {};
  for (const id of ids) {
    const x = all[id];
    const card = cardContent(x?.content);
    if (!x || (!x.label && !x.marks?.length && !card)) continue;
    extras[id] = {
      label: x.label,
      ...(x.marks?.length ? { marks: x.marks } : {}),
      // the card's flag and the collection's order; the story line stays on the product page
      ...(x.world ? { world: { ...x.world, note: null } } : {}),
      ingredients: null,
      allergens: EMPTY_ALLERGENS,
      ...(card ? { content: card } : {}),
    };
  }
  return {
    prices: displayPriceMap(listed, priceRowsForDisplay()),
    products: publishedProducts()
      .filter((p) => ids.has(p.id))
      .map((p) => ({ ...p, shortDescription: "", allergens: null, branchStock: {}, listingOnly: true as const })),
    hidden: hiddenProductIds(),
    extras,
  };
}
