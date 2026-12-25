import type { ProductContent } from "@/lib/catalog/content";
import { sizesOf } from "@/lib/catalog/editor-fields";
import { sortMarks } from "@/lib/catalog/tags";
import type { PublishedProduct, StorefrontExtras } from "@/lib/data";
import type { Editor } from "./context";

export const PREVIEW_PATH = "/admin-urun-onizleme";
/** the preview page says it is listening; the editor answers with the product */
export const PREVIEW_READY = "funda-onizleme-hazir";
export const PREVIEW_PRODUCT = "funda-onizleme-urun";

export type PreviewProduct = { product: PublishedProduct; extra: StorefrontExtras[string] };

/** The draft as the shop would get it from the database; null while a category or a price is missing. */
export function previewOf({ draft, meta, tags, photoUrl }: Pick<Editor, "draft" | "meta" | "tags" | "photoUrl">): PreviewProduct | null {
  const sizes = sizesOf(draft.options).flatMap((s) => (s.price === null ? [] : [{ ...s, price: s.price }]));
  if (!draft.categorySlug || sizes.length === 0) return null;
  const { badges } = draft;
  const off = new Set(tags.flatMap((t) => (t.mark && !t.active ? [t.mark] : [])));
  const { longDescription, storageInfo, infoNote, deliveryNote, salesUnit, defaultOption, imageAlt, candle, card, orderNote, deliveryType } = draft;
  const content = Object.fromEntries(
    Object.entries({ longDescription, storageInfo, infoNote, deliveryNote, salesUnit, defaultOption, imageAlt, candle, card, orderNote, deliveryType }).filter(([, v]) => v !== null),
  ) as ProductContent;
  const gallery = draft.gallery.flatMap((g) => {
    const url = photoUrl(g.image);
    return url ? [{ url, ...(g.alt ? { alt: g.alt } : {}), ...(g.option ? { option: g.option } : {}) }] : [];
  });
  return {
    product: {
      id: meta?.id ?? "n000000000000",
      slug: meta?.slug ?? "onizleme",
      name: draft.name.trim() || "Ürün adı",
      categorySlug: draft.categorySlug,
      shortDescription: draft.shortDescription.trim(),
      imageUrl: draft.imageId && photoUrl(draft.imageId),
      sizes,
      allergens: draft.allergenNote,
      cakeMessage: draft.cakeMessage,
      isNew: draft.isNew,
      isBestSeller: false,
      isGift: draft.isGift,
      branchStock: {},
      updatedAt: String(Date.now()),
    },
    extra: {
      label: tags.find((t) => !t.mark && t.active && draft.labelIds.includes(t.id))?.name ?? null,
      marks: sortMarks((["chef", "world", "bestseller"] as const).filter((m) => Boolean(badges[m]) && !off.has(m))),
      ...(badges.world ? { world: { ...badges.world, position: null } } : {}),
      ingredients: draft.ingredients,
      allergens: draft.allergens,
      content: { ...content, ...(gallery.length > 0 ? { gallery } : {}) },
    },
  };
}
