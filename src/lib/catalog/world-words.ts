/**
 * The words that count the Dünya Lezzetleri collection ("8 Ülkeden 13 Lezzet",
 * "sekiz ülkenin … on üç lezzet"): the approved sentences (2026-12-22) with
 * the numbers of the products that carry the badge now, so they stay true
 * when Merkez adds or removes one. Client-safe.
 */

import { subCategory } from "./taxonomy";
import type { WorldInfo } from "./world-flavours";

const ONES = ["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
const TENS = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"];

/** 13 -> "on üç" (1–99; anything else in digits) */
export function numberWord(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 99) return String(n);
  return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
}

const sentenceStart = (s: string) => s.charAt(0).toLocaleUpperCase("tr") + s.slice(1);

export type WorldCounts = {
  flavours: number;
  countries: number;
  /** the collection reaches from Germany to Argentina, as its description says */
  fromGermanyToArgentina: boolean;
};

/** the collection as it was approved — for page titles while the products can't be read */
export const APPROVED_WORLD_COUNTS: WorldCounts = { flavours: 13, countries: 8, fromGermanyToArgentina: true };

export function worldCounts(products: readonly { world?: WorldInfo }[]): WorldCounts {
  const countries = new Set(products.flatMap((p) => (p.world?.country ? [p.world.country] : [])));
  return { flavours: products.length, countries: countries.size, fromGermanyToArgentina: countries.has("de") && countries.has("ar") };
}

export function worldTexts({ flavours, countries, fromGermanyToArgentina }: WorldCounts) {
  const from = countries > 0 ? `${numberWord(countries)} ülkenin pastane geleneğinden` : "dünyanın pastane geleneklerinden";
  const what = `${from} ilham alan ${flavours > 0 ? `${numberWord(flavours)} lezzet` : "lezzetler"}`;
  return {
    seoTitle: flavours > 0 && countries > 0 ? `Dünya Lezzetleri — ${countries} Ülkeden ${flavours} Lezzet` : "Dünya Lezzetleri",
    seoDescription: `${fromGermanyToArgentina ? `Almanya'dan Arjantin'e, ${what}` : sentenceStart(what)}; Funda 1959 ustalığıyla, her gün taze.`,
    listing: `${sentenceStart(what)}; Funda ustalığıyla, her gün taze.`,
    lead: `${sentenceStart(what)}. Her biri, kendi memleketinin hikâyesini Funda ustalığıyla sofranıza taşır.`,
    browse: flavours > 0 ? `${flavours} Lezzeti Keşfet` : "Dünya Lezzetlerini Keşfet",
  };
}

/** What the collection is made of: "beş pasta ve sekiz kuru pasta" ("" for none). */
export function worldKinds(products: readonly { categorySlug: string }[]): string {
  const of = (mainId: string) => products.filter((p) => subCategory(p.categorySlug)?.mainId === mainId).length;
  const cakes = of("pastalar");
  const dry = of("kuru-pastalar");
  const rest = products.length - cakes - dry;
  const parts = [cakes && `${numberWord(cakes)} pasta`, dry && `${numberWord(dry)} kuru pasta`, rest && `${numberWord(rest)} başka lezzet`].filter((t) => typeof t === "string");
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} ve ${parts.at(-1)}` : (parts[0] ?? "");
}
