/**
 * Minimal, extensible cart state. localStorage-backed, no global provider.
 * A `funda-cart-change` event (same tab) plus the native `storage` event
 * (other tabs) let `useCart()` stay in sync. Client-only — every read/write
 * is guarded against SSR.
 */

import { currentSizeKey } from "./catalog/weight";
import { currentExtraName, currentExtras } from "./birthday-card";

export type CartCustomization = {
  message?: string;
  note?: string;
  extras: string[];
  /** "Kutlama Kartı" message — only with that extra ticked; "" = the product takes one, none written yet (lib/birthday-card.ts) */
  cardMessage?: string;
};

export type CartDeliveryType = "address" | "pickup";

export type CartItem = {
  id: string; // stable line id
  productId: string;
  slug: string;
  productName: string;
  categoryName: string;
  image: string; // gradient fragment placeholder
  selectedVariant: string | null;
  variantLabel: string | null;
  unitPrice: number;
  quantity: number;
  quantityEnabled: boolean;
  customization: CartCustomization;
  deliveryType: CartDeliveryType | null;
  deliveryDate: string | null;
  deliveryTime: string | null;
  branch: string | null;
  addedAt: number;
};

const KEY = "funda-cart";
export const CART_EVENT = "funda-cart-change";

const EMPTY: CartItem[] = [];
let cache: CartItem[] = EMPTY;
let cacheRaw: string | null | undefined;

function read(): CartItem[] {
  if (typeof window === "undefined") return EMPTY;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    try {
      const parsed = raw ? (JSON.parse(raw) as CartItem[]) : [];
      cache = Array.isArray(parsed) ? parsed.map(currentLine) : [];
    } catch {
      cache = [];
    }
  }
  return cache;
}

/**
 * A line added before 2026-12-18 with a former key of the 1 kg price ("kg",
 * "Dökme · 1 kg") reads as the 1 kg option, so the cart keeps it. A size no
 * longer sold (1.5 kg) is left as it is: the cart asks for a new choice
 * (`isRetiredSize`), it is never turned into another weight.
 */
function currentLine(item: CartItem): CartItem {
  const key = item?.selectedVariant ?? null;
  const now = currentSizeKey(key);
  const sized = now === key ? item : { ...item, selectedVariant: now, variantLabel: "1 kg" };
  // an extra under its former name ("Doğum Günü Kartı") reads as "Kutlama Kartı", its card message kept
  const extras = sized?.customization?.extras;
  if (!Array.isArray(extras) || extras.every((x) => currentExtraName(x) === x)) return sized;
  return { ...sized, customization: { ...sized.customization, extras: currentExtras(extras) } };
}

function write(items: CartItem[]): void {
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(items);
    window.localStorage.setItem(KEY, raw);
    cacheRaw = raw;
    cache = items;
    window.dispatchEvent(new CustomEvent(CART_EVENT));
  } catch {
    /* storage unavailable — ignore */
  }
}

export function getCart(): CartItem[] {
  return read();
}

export function subscribeCart(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CART_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CART_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function makeId(input: {
  productId: string;
  selectedVariant: string | null;
  addedAt: number;
}): string {
  return `${input.productId}-${input.selectedVariant ?? "base"}-${input.addedAt}`;
}

export function addToCart(input: Omit<CartItem, "id">): void {
  const item: CartItem = { ...input, id: makeId(input) };
  write([...read(), item]);
}

/**
 * Sepette "Düzenle" (2026-12-20): the edited line keeps its id and its place
 * in the cart — no second line is made. Lines that only look alike (same
 * product, another size, card message or writing) are never merged.
 */
export function replaceItem(id: string, next: Omit<CartItem, "id">): boolean {
  const items = read();
  if (!items.some((i) => i.id === id)) return false;
  write(items.map((i) => (i.id === id ? { ...next, id } : i)));
  return true;
}

export function updateQuantity(id: string, quantity: number): void {
  const q = Math.max(1, Math.min(20, Math.round(quantity)));
  write(read().map((i) => (i.id === id ? { ...i, quantity: q } : i)));
}

export function removeItem(id: string): void {
  write(read().filter((i) => i.id !== id));
}

export function removeItems(ids: string[]): void {
  const drop = new Set(ids);
  write(read().filter((i) => !drop.has(i.id)));
}

/**
 * Apply the same field patch to every line — used by the fulfillment layer to
 * stamp the resolved branch + delivery date/slot onto the whole cart (one
 * order = one branch).
 */
export function patchAllItems(patch: Partial<Omit<CartItem, "id">>): void {
  write(read().map((i) => ({ ...i, ...patch })));
}

/** A per-line patch — lines that keep their own delivery date/slot. */
export function patchEachItem(patch: (item: CartItem) => Partial<Omit<CartItem, "id">>): void {
  write(read().map((i) => ({ ...i, ...patch(i) })));
}

/**
 * The "Kutlama Kartı" message of ONE line (cart edit). Empty text removes
 * it; the extra stays ticked. Other lines — the same cake too — keep theirs.
 */
export function setCardMessage(id: string, message: string): void {
  write(
    read().map((i) =>
      i.id === id ? { ...i, customization: { ...i.customization, cardMessage: message } } : i,
    ),
  );
}

/**
 * New unit prices for some lines (by line id) — the cart shows the price an
 * order would be placed at now (SUPABASE_PLAN.md, D5). Writes only if
 * something changed.
 */
export function repriceItems(prices: Record<string, number>): void {
  const items = read();
  if (!items.some((i) => prices[i.id] !== undefined && prices[i.id] !== i.unitPrice)) return;
  write(items.map((i) => (prices[i.id] !== undefined ? { ...i, unitPrice: prices[i.id] } : i)));
}

export function clearCart(): void {
  write([]);
}

export function cartCount(): number {
  return read().reduce((n, i) => n + i.quantity, 0);
}
