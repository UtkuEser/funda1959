/**
 * The product groups of the admin panel's Şube Stokları screen: the main
 * categories of the shared taxonomy (lib/catalog/taxonomy.ts), each with its
 * icon and the sub-categories it covers. Hediyelikler is a collection: it
 * holds every product flagged as a gift, whatever its category.
 */

import { MAIN_CATEGORIES, subCategoriesOf, type CategoryIcon } from "./catalog/taxonomy";

export type NavIconName = CategoryIcon;

export type ProductGroup = {
  id: string;
  label: string;
  icon: NavIconName;
  collection: boolean;
  /** sub-category ids in display order; empty for a collection */
  categories: string[];
};

export const PRODUCT_GROUPS: ProductGroup[] = MAIN_CATEGORIES.map((m) => ({
  id: m.id,
  label: m.label,
  icon: m.icon,
  collection: Boolean(m.collection),
  categories: m.collection ? [] : subCategoriesOf(m.id).map((s) => s.id),
}));

export function productGroup(id: string): ProductGroup | undefined {
  return PRODUCT_GROUPS.find((g) => g.id === id);
}

/** Does a product (by category slug + gift flag) belong in a group? */
export function inProductGroup(group: ProductGroup, categorySlug: string, isGift: boolean): boolean {
  return group.collection ? isGift : group.categories.includes(categorySlug);
}
