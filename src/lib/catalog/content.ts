/**
 * What Merkez can add to a product in the panel besides its catalog row
 * (migration 0029) — client-safe. Every field is optional: one that isn't
 * filled in means the site's own rule, exactly as before the field existed.
 */
import { CANDLE_OPTION, CARD_OPTION, CAKE_EXTRA_OPTIONS, cardMessageCategory } from "../birthday-card";
import type { DeliveryType } from "../data";

export type ProductPhoto = {
  url: string;
  alt?: string;
  /** shown when this option (size key) is chosen; none: one of the product's own photos */
  option?: string;
};

export type ProductContent = {
  longDescription?: string;
  storageInfo?: string;
  infoNote?: string;
  deliveryNote?: string;
  /** what one of a single-price product is: "Adet", "Kutu", "Tepsi" */
  salesUnit?: string;
  /** the option chosen when the product opens (size key; 500g / 750g too) */
  defaultOption?: string;
  /** alternative text of the main photo */
  imageAlt?: string;
  gallery?: ProductPhoto[];
  candle?: boolean;
  card?: boolean;
  orderNote?: boolean;
  /** the only way it is handed over; none: both */
  deliveryType?: DeliveryType;
  /** place in the listings: smaller first, products without one follow in their usual order */
  displayOrder?: number;
  seoTitle?: string;
  seoDescription?: string;
};

/** What a card needs of it — all a page hands to the browser for the products it lists. */
export function cardContent(c: ProductContent | undefined): ProductContent | undefined {
  if (!c) return undefined;
  const { salesUnit, defaultOption, imageAlt, displayOrder } = c;
  const out: ProductContent = {
    ...(salesUnit ? { salesUnit } : {}),
    ...(defaultOption ? { defaultOption } : {}),
    ...(imageAlt ? { imageAlt } : {}),
    ...(displayOrder ? { displayOrder } : {}),
  };
  return Object.keys(out).length > 0 ? out : undefined;
}

/** "Kutu" -> "1 Kutu" beside the price, like "1 kg"; a unit that starts with a number is left as it is */
export const unitText = (unit: string): string => (/^\d/.test(unit) ? unit : `1 ${unit}`);

/** The product page's "Ek Seçenekler": cakes offer both on their own; the panel can add or take away each. */
export function extraOptionsOf(input: { cake: boolean; candle?: boolean; card?: boolean }): string[] {
  return CAKE_EXTRA_OPTIONS.filter((o) => (o === CANDLE_OPTION ? input.candle : o === CARD_OPTION ? input.card : undefined) ?? input.cake);
}

/** Does the card come with a message of the customer's own? (Pastalar, and any product the panel gave the card to) */
export function cardMessageAllowed(categorySlug: string, content: Pick<ProductContent, "card"> | undefined): boolean {
  return content?.card ?? cardMessageCategory(categorySlug);
}

/** An extra the panel took off this product — an older cart may still carry it. */
export function withdrawnExtra(extras: readonly string[], content: Pick<ProductContent, "candle" | "card"> | undefined): string | null {
  return extras.find((x) => (x === CANDLE_OPTION && content?.candle === false) || (x === CARD_OPTION && content?.card === false)) ?? null;
}

/** "Teslimat Bilgileri" while the panel has no text of its own */
export const DELIVERY_INFO: Record<DeliveryType | "both", string> = {
  both: "Adrese teslim ve mağazadan teslim seçenekleri mevcuttur. Teslimat uygunluğu adres bilgisi sırasında kontrol edilir.",
  address: "Bu ürün yalnızca adrese teslim edilir. Teslimat uygunluğu adres bilgisi sırasında kontrol edilir.",
  pickup: "Bu ürün yalnızca mağazadan teslim alınır.",
};
