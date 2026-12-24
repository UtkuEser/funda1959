/**
 * Dünya Lezzetleri (2026-12-22) — the collection's eight countries and what
 * the shop knows about a product of it. Client-safe.
 *
 * Which products belong to the collection is the "Dünya Lezzetleri" badge
 * (product_tag_assignments, given by Merkez in the panel): the cards' ribbon,
 * the product page, the sales page and /kampanyalar/dunya-lezzetleri all read
 * that same badge. The country, the story line and the place in the collection
 * are stored with the badge (migration 0028) and come along with the product,
 * so a change in the panel needs no new deployment. A badge without a country
 * is still shown — without a flag, never with a guessed one.
 */

export type WorldCountry =
  | "de" // Almanya
  | "fr" // Fransa
  | "at" // Avusturya
  | "ch" // İsviçre
  | "id" // Endonezya
  | "ar" // Arjantin
  | "it" // İtalya
  | "ir"; // İran

export const WORLD_COUNTRIES: Record<WorldCountry, { name: string; text: string }> = {
  de: {
    name: "Almanya",
    text: "Kara Orman'dan Nürnberg'e uzanan pastane geleneği; meyve, krema ve baharatın sabırla dengelendiği tarifler.",
  },
  fr: {
    name: "Fransa",
    text: "Fransız pastaneciliğinin zarafeti: hafif kremalar, mevsim meyveleri ve ince dokulu bisküviler.",
  },
  at: {
    name: "Avusturya",
    text: "Viyana kahvehaneleri ve Linz'in tarihi pastaneleriyle özdeşleşen, çikolata ile meyvenin klasik uyumu.",
  },
  ch: {
    name: "İsviçre",
    text: "Basel'den Alp eteklerine; badem, çikolata ve hafif dokuların ustalıkla buluştuğu tarifler.",
  },
  id: {
    name: "Endonezya",
    text: "Takımadaların bayram sofralarından; tropik meyvelerle hazırlanan zarif ikramlar.",
  },
  ar: {
    name: "Arjantin",
    text: "Güney Amerika'nın tatlı kültürü; süt reçelinin yumuşak lezzetiyle tanınır.",
  },
  it: {
    name: "İtalya",
    text: "Piemonte'nin fındık bahçelerinden; sade malzemelerle zarafete ulaşan İtalyan pastaneciliği.",
  },
  ir: {
    name: "İran",
    text: "Kakule, ceviz ve mayalı hamurun buluştuğu köklü bir kurabiye kültürü.",
  },
};

/** the order the countries are introduced in */
export const WORLD_COUNTRY_ORDER: WorldCountry[] = ["de", "fr", "at", "ch", "it", "ar", "id", "ir"];

export function isWorldCountry(v: unknown): v is WorldCountry {
  return typeof v === "string" && Object.hasOwn(WORLD_COUNTRIES, v);
}

/** longest story line a badge can carry (the database checks the same) */
export const WORLD_NOTE_MAX = 300;

/** What is stored with a product's Dünya Lezzetleri badge. */
export type WorldInfo = {
  country: WorldCountry | null;
  /** the short story line on the product page and the collection's page */
  note: string | null;
  /** its place in the collection (null: after the ones that have one) */
  position: number | null;
};

type WorldProduct = { marks?: readonly string[]; world?: WorldInfo };

/** The product's Dünya Lezzetleri details — only while it carries the badge. */
export function worldInfoOf(p: WorldProduct): WorldInfo | null {
  return p.marks?.includes("world") ? (p.world ?? { country: null, note: null, position: null }) : null;
}

/** The country to show next to a product's Dünya Lezzetleri mark (only when it carries the mark). */
export function worldCountryFor(p: WorldProduct): WorldCountry | null {
  return worldInfoOf(p)?.country ?? null;
}

/** The products of the collection, in the collection's own order. */
export function inWorldOrder<T extends WorldProduct>(products: readonly T[]): T[] {
  const place = (p: T) => p.world?.position ?? Number.MAX_SAFE_INTEGER;
  return [...products].sort((a, b) => place(a) - place(b));
}

export const worldProducts = <T extends WorldProduct>(products: readonly T[]): T[] =>
  inWorldOrder(products.filter((p) => p.marks?.includes("world")));
