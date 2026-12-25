/**
 * "Kutlama Kartı" message (2026-12) — the text written on the card that
 * goes with a cake. Offered on the product pages of the Pastalar main
 * category (Yaş, Adet and Baton Pastalar) when the "Kutlama Kartı" extra
 * is ticked; it is NOT the writing on the cake (`cakeMessage`). Until
 * 2026-12-20 the extra was called "Doğum Günü Kartı": carts and orders that
 * still carry that name read as "Kutlama Kartı" (`currentExtras`).
 *
 * One line in the cart carries its own message, so two of the same cake
 * with different cards stay apart. The same rules run in the browser (product
 * page) and on the server (order-server): main category, the extra ticked,
 * at most CARD_MESSAGE_MAX characters. Stored on the order line's
 * `customization.card_message` (order_items.customization, 0001); read back
 * by the order lists from migration 0026.
 */
import { subCategoriesOf, subCategory } from "./catalog/taxonomy";

export const CARD_OPTION = "Kutlama Kartı";
export const CANDLE_OPTION = "Mum Ekle";
/** the extras every Pastalar product offers (product page "Ek Seçenekler"); the panel can change them per product (lib/catalog/content) */
export const CAKE_EXTRA_OPTIONS: readonly string[] = [CANDLE_OPTION, CARD_OPTION];
/** former names of the card extra, still found in older carts and orders */
const FORMER_CARD_OPTIONS: readonly string[] = ["Doğum Günü Kartı"];

/** a stored extra under its current name ("Doğum Günü Kartı" → "Kutlama Kartı") */
export const currentExtraName = (name: string): string => (FORMER_CARD_OPTIONS.includes(name) ? CARD_OPTION : name);

/** a line's extras under their current names, each once, in their order */
export function currentExtras(extras: readonly string[] | null | undefined): string[] {
  const out: string[] = [];
  for (const x of extras ?? []) {
    const name = currentExtraName(x);
    if (!out.includes(name)) out.push(name);
  }
  return out;
}
export const CARD_MESSAGE_MAX = 250;

/** the product's category is under Pastalar (Yaş / Adet / Baton Pastalar) */
export function cardMessageCategory(categorySlug: string | null | undefined): boolean {
  return Boolean(categorySlug && subCategory(categorySlug)?.mainId === "pastalar");
}

/** the same, from a cart line's category name (lines keep the name, not the id) */
export function cardMessageCategoryName(categoryName: string | null | undefined): boolean {
  return Boolean(categoryName && subCategoriesOf("pastalar").some((s) => s.label === categoryName));
}

/**
 * Typed text as it is kept: Unicode NFC (Turkish letters stay one
 * character), no control characters but line breaks, at most two line
 * breaks in a row, no spaces around it. Length is checked after this.
 */
export function normalizeCardMessage(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** characters as the customer sees them (an emoji counts as one) */
export const cardMessageLength = (s: string): number => [...s].length;

/** the card message kept on a stored order line (`order_items.customization.card_message`) */
export function storedCardMessage(customization: unknown): string | null {
  if (!customization || typeof customization !== "object") return null;
  const v = (customization as Record<string, unknown>).card_message;
  return typeof v === "string" && v.trim() ? v : null;
}

export type CardMessageCheck = { ok: true; message: string | null } | { ok: false; error: string };

/**
 * The server's check of one order line. No text, or the extra not ticked
 * with no text: fine, nothing kept. A text needs a product that takes one
 * (`allowed`: lib/catalog/content `cardMessageAllowed`) and the ticked extra,
 * and must fit the limit.
 */
export function checkCardMessage(input: { raw: unknown; allowed: boolean; extras: string[]; productName: string }): CardMessageCheck {
  if (input.raw == null || input.raw === "") return { ok: true, message: null };
  if (typeof input.raw !== "string") return { ok: false, error: "Kutlama kartı mesajı geçersiz." };
  const message = normalizeCardMessage(input.raw);
  if (!message) return { ok: true, message: null };
  if (!input.allowed) {
    return { ok: false, error: `${input.productName} için kutlama kartı mesajı eklenemez.` };
  }
  if (!currentExtras(input.extras).includes(CARD_OPTION)) {
    return { ok: false, error: `${input.productName}: kart mesajı için “${CARD_OPTION}” seçeneğini işaretleyin.` };
  }
  if (cardMessageLength(message) > CARD_MESSAGE_MAX) {
    return { ok: false, error: `Kutlama kartı mesajı en fazla ${CARD_MESSAGE_MAX} karakter olabilir.` };
  }
  return { ok: true, message };
}
