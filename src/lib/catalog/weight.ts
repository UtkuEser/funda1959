/**
 * Gramaj (2026-12-18): a product sold by the kilogram stores one price, its
 * 1 kg price (size key "1kg"); the customer chooses 500 g, 750 g or 1 kg, and
 * the 500 g and 750 g prices are always worked out from the 1 kg price, in
 * kuruş, never rounded to whole lira (750 TL/kg -> 750 g = 562,50 TL).
 *
 * A product with other options too (Porsiyon, Adet, a 250 g pack) keeps them,
 * with their own prices, before the gram options ("Seçenekler").
 *
 * 1.5 kg is no longer sold: a stored 1.5 kg price is not offered, and a cart
 * line with it asks the customer to choose again (it is never turned into
 * another weight). Orders keep the size they were placed with.
 *
 * Client-safe: pure data and functions.
 */

export const KG_KEY = "1kg";

export type WeightStep = { id: string; grams: number; label: string };

/** what the customer chooses from, smallest first */
export const WEIGHT_STEPS: readonly WeightStep[] = [
  { id: "500g", grams: 500, label: "500 g" },
  { id: "750g", grams: 750, label: "750 g" },
  { id: KG_KEY, grams: 1000, label: "1 kg" },
];

const STEP_BY_ID = new Map(WEIGHT_STEPS.map((s) => [s.id, s]));

/** worked out from the 1 kg price: never stored, never entered */
export const DERIVED_WEIGHT_KEYS: ReadonlySet<string> = new Set(WEIGHT_STEPS.filter((s) => s.id !== KG_KEY).map((s) => s.id));

/** sizes no longer sold — a cart line with one asks for a new choice */
export const RETIRED_SIZE_KEYS: ReadonlySet<string> = new Set(["1.5kg"]);

/**
 * Former keys of the 1 kg price (local Excel preview before 2026-12-18): read
 * as "1kg", so a cart line added with one keeps working.
 */
export const LEGACY_KG_KEYS: Readonly<Record<string, string>> = { kg: KG_KEY, "dokme-1-kg": KG_KEY };

/** A size key as it is now: a former 1 kg key -> "1kg"; anything else unchanged. */
export function currentSizeKey(key: string): string;
export function currentSizeKey(key: string | null): string | null;
export function currentSizeKey(key: string | null): string | null {
  return key === null ? null : (LEGACY_KG_KEYS[key] ?? key);
}

export function isRetiredSize(key: string | null | undefined): boolean {
  return Boolean(key && RETIRED_SIZE_KEYS.has(key));
}

/** grams of a weight option ("500g" -> 500), else null — for gram-based stock later */
export function gramsOf(key: string | null | undefined): number | null {
  return key ? (STEP_BY_ID.get(key)?.grams ?? null) : null;
}

/** price of `grams` from the 1 kg price, in kuruş (half a kuruş rounds up) */
export function weightPrice(kgPrice: number, grams: number): number {
  const kurus = Math.round(kgPrice * 100);
  return Math.round((kurus * grams) / 1000) / 100;
}

/** an option; a struck-through old price (D21) is not carried to the worked-out gram options */
type Option = { id: string; label: string; price: number; oldPrice?: unknown };

function step<T extends Option>(kg: T, s: WeightStep): T {
  const { oldPrice: _old, ...rest } = kg;
  void _old;
  return { ...(s.id === KG_KEY ? kg : (rest as T)), id: s.id, label: s.label, price: weightPrice(kg.price, s.grams) };
}

/**
 * A product's options as the customer sees them: when it has a 1 kg price,
 * its other options (not weights) first, then 500 g, 750 g and 1 kg priced
 * from the 1 kg price. A stored 500 g / 750 g / 1.5 kg price is not offered
 * then. Without a 1 kg price the list is returned as it is (1.5 kg left out).
 */
export function withWeightOptions<T extends Option>(options: T[]): T[] {
  const live = options.filter((o) => !RETIRED_SIZE_KEYS.has(o.id));
  const kg = live.find((o) => o.id === KG_KEY);
  if (!kg) return live;
  const others = live.filter((o) => !STEP_BY_ID.has(o.id));
  return [...others, ...WEIGHT_STEPS.map((s) => step(kg, s))];
}

/** Sold by weight: the options include the gram steps. */
export function sellsByWeight(options: { id: string }[]): boolean {
  return options.some((o) => o.id === KG_KEY);
}

/** Weights and other options together (Porsiyon, Adet, a pack): the chooser reads "Seçenekler". */
export function hasMixedOptions(options: { id: string }[]): boolean {
  return sellsByWeight(options) && options.some((o) => !STEP_BY_ID.has(o.id));
}

/** Only the gram steps. */
export function isWeightOnly(options: { id: string }[]): boolean {
  return options.length > 0 && options.every((o) => STEP_BY_ID.has(o.id));
}

/**
 * The option a product starts with — the one its card price is for, chosen
 * first on the product page, in Hızlı Sipariş and in the add-to-cart panels:
 * the one Merkez chose for the product (`preferred`, 0029); without a choice
 * 1 kg for a product sold only by weight (500 g and 750 g stay on offer) and
 * for any other product its first option (Porsiyon, Adet, Kişilik, a fixed
 * pack, or a mixed list that starts with one of them).
 */
export function defaultOption<T extends { id: string; preferred?: boolean }>(options: T[]): T | undefined {
  const chosen = options.find((o) => o.preferred);
  if (chosen) return chosen;
  if (isWeightOnly(options)) return options.find((o) => o.id === KG_KEY) ?? options[0];
  return options[0];
}

/** The option already chosen when a product opens (Merkez's choice, or 1 kg); null: the customer chooses one first. */
export function openingOption(options: { id: string; preferred?: boolean }[]): string | null {
  return isWeightOnly(options) || options.some((o) => o.preferred) ? (defaultOption(options)?.id ?? null) : null;
}

/**
 * Options whose prices were changed one by one (a stored price per key): the
 * 500 g and 750 g prices worked out again from the 1 kg price in the list.
 */
export function rederiveWeights<T extends Option>(options: T[]): T[] {
  const kg = options.find((o) => o.id === KG_KEY);
  if (!kg) return options;
  return options.map((o) => {
    const grams = DERIVED_WEIGHT_KEYS.has(o.id) ? STEP_BY_ID.get(o.id)!.grams : null;
    if (grams === null) return o;
    const price = weightPrice(kg.price, grams);
    return price === o.price ? o : { ...o, price };
  });
}

/**
 * Whether a key is priced on its own (a price may be stored for it): not a
 * gram option worked out from the 1 kg price of a product sold by weight.
 */
export function isStoredPriceKey(options: { id: string }[], key: string): boolean {
  return !(DERIVED_WEIGHT_KEYS.has(key) && sellsByWeight(options));
}
