/**
 * "Tekrar Sipariş Ver" — a past order's products as today's cart lines.
 * Server-only. Nothing is ordered or charged here: the browser adds the lines
 * through the normal cart flow (the customer's current place and a current
 * delivery time, never the old order's), and the customer completes checkout.
 *
 *   - each product is found by its id (0024 / the memory store), else its
 *     address, else — for an older order without either — its exact name when
 *     exactly one product has that name; otherwise it is reported as no longer
 *     sold;
 *   - the size is the one ordered (by id, else by its label); a size no longer
 *     sold is reported, never swapped for another;
 *   - the price is today's (the cart and checkout charge it); a change is
 *     reported with the price paid;
 *   - the extras still offered are carried over; personal texts (cake writing,
 *     product note) are not: they are returned apart as `previous`, and the
 *     customer adds them back only by choosing to (a card message is never
 *     carried — it belonged to that occasion).
 * Stock and the branch's day are checked when each line is added (the cart
 * flow's availability check), and again at checkout.
 */

import type { AccountOrder } from "./account-service";
import type { CartCustomization } from "./cart";
import { refreshCatalog } from "./catalog/server";
import { allCatalogProducts, getProductDetail, type CatalogProduct } from "./data";
import { currentSizeKey } from "./catalog/weight";
import { currentExtras } from "./birthday-card";
import { normalizeName } from "./catalog/allergens";
import { refreshProductPrices } from "./pricing/prices-server";
import { applyPriceToDetail, displayPriceMap, priceRowsForDisplay } from "./pricing/prices";
import { PRODUCT_PLACEHOLDER_IMAGE } from "./product-images";
import { sizeImage } from "./size-images";

if (typeof window !== "undefined") {
  throw new Error("reorder-server.ts must never be imported on the client");
}

export type ReorderLine = {
  productId: string;
  slug: string;
  productName: string;
  categoryName: string;
  image: string;
  selectedVariant: string | null;
  variantLabel: string | null;
  unitPrice: number;
  quantity: number;
  quantityEnabled: boolean;
  customization: CartCustomization;
  /** the old order's personal texts, offered — never added — again */
  previous: { message?: string; note?: string } | null;
  /** the unit price on the old order, when it differs from today's */
  previousUnitPrice: number | null;
};

export type ReorderNotice = {
  productName: string;
  variantLabel: string | null;
  kind: "removed" | "variant_missing";
  /** the product page, when the product is still sold (a size must be chosen there) */
  href: string | null;
};

/** One product per id, address and (unique) name — what the past order's line can be matched against. */
function catalogIndex(all: CatalogProduct[]) {
  const byId = new Map(all.map((p) => [p.id, p]));
  const bySlug = new Map(all.map((p) => [p.slug, p]));
  const byName = new Map<string, CatalogProduct | null>();
  for (const p of all) {
    const k = normalizeName(p.name);
    byName.set(k, byName.has(k) ? null : p); // null: two products share it — never guessed
  }
  return (i: { productId?: string | null; productSlug?: string | null; productName: string }) =>
    (i.productId ? byId.get(i.productId) : undefined) ??
    (i.productSlug ? bySlug.get(i.productSlug) : undefined) ??
    (!i.productId && !i.productSlug ? (byName.get(normalizeName(i.productName)) ?? undefined) : undefined);
}

/** Today's product photos for an order's lines (display only; a product no longer sold has none). */
export async function withCurrentImages(orders: AccountOrder[]): Promise<AccountOrder[]> {
  await refreshCatalog({ maxAgeMs: 5_000 }).catch(() => {});
  const find = catalogIndex(allCatalogProducts());
  return orders.map((o) => ({
    ...o,
    items: o.items.map((i) => {
      const img = find(i)?.image ?? null;
      return { ...i, image: img && img !== PRODUCT_PLACEHOLDER_IMAGE ? img : null };
    }),
  }));
}

export async function planReorder(order: AccountOrder): Promise<{ lines: ReorderLine[]; notices: ReorderNotice[] }> {
  await Promise.all([refreshCatalog({ maxAgeMs: 2_000 }), refreshProductPrices({ maxAgeMs: 2_000 })]);
  const all = allCatalogProducts();
  const find = catalogIndex(all);
  const prices = displayPriceMap(all, priceRowsForDisplay());
  const lines: ReorderLine[] = [];
  const notices: ReorderNotice[] = [];

  for (const item of order.items) {
    const product = find(item);
    const base = product ? getProductDetail(product.slug) : undefined;
    if (!product || !base) {
      notices.push({ productName: item.productName, variantLabel: item.variantLabel, kind: "removed", href: null });
      continue;
    }
    const detail = applyPriceToDetail(base, prices);
    let selectedVariant: string | null = null;
    let variantLabel: string | null = null;
    let unitPrice = detail.priceValue;
    if (detail.variants.length > 0) {
      const wantId = item.variantId ? currentSizeKey(item.variantId) : null;
      const v =
        (wantId ? detail.variants.find((x) => x.id === wantId) : undefined) ??
        (item.variantLabel ? detail.variants.find((x) => normalizeName(x.label) === normalizeName(item.variantLabel!)) : undefined);
      if (!v) {
        notices.push({ productName: item.productName, variantLabel: item.variantLabel, kind: "variant_missing", href: `/urunler/${detail.slug}` });
        continue;
      }
      selectedVariant = v.id;
      variantLabel = v.label;
      unitPrice = v.price;
    } else if (item.variantId || item.variantLabel) {
      // ordered with a size, sold today without one: not the same product choice
      notices.push({ productName: item.productName, variantLabel: item.variantLabel, kind: "variant_missing", href: `/urunler/${detail.slug}` });
      continue;
    }
    const paid = item.unitPrice ?? (item.quantity > 0 ? Math.round((item.lineTotal / item.quantity) * 100) / 100 : null);
    lines.push({
      productId: detail.id,
      slug: detail.slug,
      productName: detail.name,
      categoryName: detail.categoryName,
      image: (selectedVariant ? detail.optionPhotos[selectedVariant]?.[0]?.url : undefined) ?? sizeImage(detail.slug, selectedVariant) ?? detail.images[0] ?? detail.image ?? PRODUCT_PLACEHOLDER_IMAGE,
      selectedVariant,
      variantLabel,
      unitPrice,
      quantity: detail.quantityEnabled ? item.quantity : 1,
      quantityEnabled: detail.quantityEnabled,
      customization: {
        // under their current names, and only those the product still offers ("Hediye Notu" is gone)
        extras: currentExtras(item.extras).filter((x) => detail.extraOptions.includes(x)),
      },
      previous:
        (item.cakeMessage && detail.customizable) || item.note
          ? {
              ...(item.cakeMessage && detail.customizable ? { message: item.cakeMessage } : {}),
              ...(item.note ? { note: item.note } : {}),
            }
          : null,
      previousUnitPrice: paid !== null && Math.abs(paid - unitPrice) >= 0.01 ? paid : null,
    });
  }
  return { lines, notices };
}
