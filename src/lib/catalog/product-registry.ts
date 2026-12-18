/**
 * The permanent product codes (2026-12-18): one entry per product of the
 * product Excel — its code, name, the Excel's own category text and its place
 * in the site's categories (lib/catalog/taxonomy). A product's code is the
 * basis of its id and address (scripts/local-product-preview.ts) and of import
 * matching (lib/catalog/import.ts), so it never changes with a category:
 *
 *  - a row whose code is listed takes the listed category and gift flag;
 *  - a row without a "Ürün Kodu" column gets a code from its category text and
 *    name (derivedCode). If the Excel's category text changed, that code is
 *    new: the row is then found by its name and keeps the listed code. A name
 *    two products share (a cake and its slice) is told apart by its category;
 *    when it can't be, the row is refused rather than added a second time.
 *
 * The list lives beside the code, not in the Excel: the source files are
 * never edited. A new product (not listed) is placed by its Excel category.
 */

import registry from "./product-registry.json";
import { normalizeName } from "./allergens";
import { productCategoryId, subCategory } from "./taxonomy";

export type RegistryEntry = {
  code: string;
  /** its address (/urunler/<slug>): kept whatever the Excel's category text becomes */
  slug: string;
  name: string;
  /** "Sıra" in the product Excel */
  order: number;
  /** the Excel's category text the code was made from */
  excelCategory: string;
  /** sub-category id (lib/catalog/taxonomy) */
  category: string;
  /** also in Hediyelikler (is_gift) */
  gift?: boolean;
};

export const PRODUCT_REGISTRY: readonly RegistryEntry[] = (registry.products as RegistryEntry[]).map((e) => {
  if (!subCategory(e.category) || productCategoryId(e.category) !== e.category) {
    throw new Error(`product-registry.json: ${e.code} has an unknown category “${e.category}”`);
  }
  return e;
});

const byCode = new Map(PRODUCT_REGISTRY.map((e) => [e.code, e]));
const byName = new Map<string, RegistryEntry[]>();
for (const e of PRODUCT_REGISTRY) {
  const k = normalizeName(e.name);
  byName.set(k, [...(byName.get(k) ?? []), e]);
}

export function registryEntry(code: string | null | undefined): RegistryEntry | null {
  return code ? (byCode.get(code) ?? null) : null;
}

export type RegistryMatch =
  | { kind: "code"; entry: RegistryEntry }
  /** found by name: the Excel's category text differs from the listed one */
  | { kind: "name"; entry: RegistryEntry }
  /** the name is several listed products' and the category doesn't tell which */
  | { kind: "ambiguous"; entries: RegistryEntry[] }
  | { kind: "none" };

/**
 * The listed product a row is: by its code, else (rows without a code column)
 * by its name — told apart by the Excel category text, or the category it
 * maps to, when several listed products share the name.
 */
export function matchRegistry(row: { code: string | null; name: string; excelCategory: string; category: string | null; codeGiven: boolean }): RegistryMatch {
  const exact = registryEntry(row.code);
  if (exact) return { kind: "code", entry: exact };
  if (row.codeGiven || !row.name) return { kind: "none" };
  const named = byName.get(normalizeName(row.name)) ?? [];
  if (named.length === 0) return { kind: "none" };
  if (named.length === 1) return { kind: "name", entry: named[0] };
  const text = normalizeName(row.excelCategory);
  const sameText = named.filter((e) => normalizeName(e.excelCategory) === text);
  if (sameText.length === 1) return { kind: "name", entry: sameText[0] };
  const sameCategory = named.filter((e) => row.category !== null && e.category === row.category);
  if (sameCategory.length === 1) return { kind: "name", entry: sameCategory[0] };
  return { kind: "ambiguous", entries: named };
}
