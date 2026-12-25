import { sizesOf, type EditorFields } from "@/lib/catalog/editor-fields";
import { categories, listedSizesOf, variantKindOf, type ProductVariant, type VariantKind } from "@/lib/data";

/* The draft as the shop's own rules read it. */

/** its options as the product page lists them (one without a price yet counts as 0) */
export function shownOptions(d: Pick<EditorFields, "categorySlug" | "options">): ProductVariant[] {
  return d.categorySlug ? listedSizesOf({ categorySlug: d.categorySlug, sizes: sizesOf(d.options).map((s) => ({ ...s, price: s.price ?? 0 })) }) : [];
}

export const shownKind = (d: Pick<EditorFields, "categorySlug" | "options">): VariantKind => (d.categorySlug ? variantKindOf(shownOptions(d), d.categorySlug) : "none");

export const categoryNameOf = (slug: string | null): string => categories.find((c) => c.slug === slug)?.name ?? "";
