/**
 * Every product, as short as a "which products" list needs it: name, photo,
 * price, category. Used by the panel where Merkez chooses products for
 * something (a campaign). Server-only; reads, never writes.
 */

import { formatTL } from "../cart-utils";
import { priceKey, priceRowsForDisplay, type ProductPriceRecord } from "../pricing/prices";
import { refreshProductPrices } from "../pricing/prices-server";
import { productImageUrl } from "./storage";
import { productStore, type AdminRow } from "./store";
import { SUB_CATEGORIES, productCategoryId, subCategory } from "./taxonomy";
import type { PickerProduct } from "./types";
import { isWeightOnly, KG_KEY, withWeightOptions } from "./weight";

if (typeof window !== "undefined") {
  throw new Error("catalog/picker.ts must never be imported on the client");
}

/** The current price in words: one amount, "… / kg" for a product sold only by weight, else lowest – highest. */
function priceText(r: AdminRow, stored: Map<string, ProductPriceRecord>): string {
  const options = withWeightOptions(
    (r.sizes ?? []).flatMap((s) => {
      const price = stored.get(priceKey(r.id, s.key))?.price ?? (s.price === null ? null : Number(s.price));
      return price === null ? [] : [{ id: s.key, label: s.label ?? s.key, price }];
    }),
  );
  if (options.length === 0) return "—";
  if (isWeightOnly(options)) return `${formatTL(options.find((o) => o.id === KG_KEY)?.price ?? options[0].price)} / kg`;
  const prices = options.map((o) => o.price);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  return lo === hi ? formatTL(lo) : `${formatTL(lo)} – ${formatTL(hi)}`;
}

/** In the shop's category order, then by name. The caller checks that the session is Merkez. */
export async function listPickerProducts(): Promise<PickerProduct[]> {
  // prices are shown only: a failed read keeps the last ones known (or the form's)
  const [rows] = await Promise.all([productStore.listAll(), refreshProductPrices({ maxAgeMs: 5_000 })]);
  const stored = priceRowsForDisplay();
  const rank = new Map(SUB_CATEGORIES.map((s, i) => [s.id, i]));
  const rankOf = (p: PickerProduct) => (p.categoryId === null ? Number.MAX_SAFE_INTEGER : (rank.get(p.categoryId) ?? Number.MAX_SAFE_INTEGER));
  return rows
    .map((r): PickerProduct => {
      const categoryId = productCategoryId(r.category_slug);
      return {
        id: r.id,
        name: r.name,
        categoryId,
        category: categoryId ? (subCategory(categoryId)?.label ?? categoryId) : "Kategori seçilmedi",
        imageUrl: r.image_path ? productImageUrl(r.image_path) : null,
        price: priceText(r, stored),
        onSale: r.status === "published",
      };
    })
    .sort((a, b) => rankOf(a) - rankOf(b) || a.name.localeCompare(b.name, "tr"));
}
