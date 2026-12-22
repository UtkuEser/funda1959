/**
 * Dünya Lezzetleri (2026-12-22) — the one source for the collection's
 * countries and words. Client-safe.
 *
 * Which products belong to the collection is the "Dünya Lezzetleri" label
 * (product_tag_assignments, managed by Merkez): the cards' icon, the product
 * page and /kampanyalar/dunya-lezzetleri all read that same label. This file
 * only adds, by the product's permanent id, the country (shown with its flag)
 * and a short line. A labelled product missing here is still shown — without
 * a country — and never invented.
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

export type WorldFlavourGroup = "pasta" | "kuru-pasta";

export const WORLD_GROUP_LABEL: Record<WorldFlavourGroup, string> = {
  pasta: "Pastalar",
  "kuru-pasta": "Kuru Pastalar",
};

/** By permanent product id (catalog_products.id). Names in comments are for reading only. */
const WORLD_FLAVOURS: Record<string, { country: WorldCountry; group: WorldFlavourGroup; note: string }> = {
  // Pastalar
  nddae69329b70: {
    // Vişneli Franuar
    country: "de",
    group: "pasta",
    note: "Adını Fransızca \"Forêt Noire\"dan, yani Kara Orman'dan alan klasik: çikolatalı krema, pandispanya ve vişnenin buluşması.",
  },
  n90059c47ac6e: {
    // Şarlot Kestane (Kestaneli Şarlot)
    country: "fr",
    group: "pasta",
    note: "Fransız şarlot geleneğinin kestaneli yorumu; pastacı kreması, pandispanya ve kestane.",
  },
  ne09d0b12ac5f: {
    // Çilekli Fraiser
    country: "fr",
    group: "pasta",
    note: "Adını çilekten (fraise) alan Fransız klasiği; pandispanya, pastacı kreması ve çilek.",
  },
  n34ddc9e3625e: {
    // Sacher
    country: "at",
    group: "pasta",
    note: "Viyana'nın en bilinen pastasından ilhamla; fındıklı çikolatalı kek, kayısı marmelatı ve parlak kaplama.",
  },
  n9f908d9f7182: {
    // Budapeşte (Orman Meyveli Budapeşte)
    country: "ch",
    group: "pasta",
    note: "Fındıklı bezenin çıtırlığı, çikolatalı krema ve orman meyvelerinin ferahlığı.",
  },
  // Kuru Pastalar
  n85dec5bf8639: {
    // Nastar
    country: "id",
    group: "kuru-pasta",
    note: "Endonezya'nın bayram sofralarının vazgeçilmezi; tereyağlı hamur ve ananas.",
  },
  n2fe4f7912f03: {
    // Alfajor
    country: "ar",
    group: "kuru-pasta",
    note: "İki yumuşak bisküvi arasında süt reçeli; portakal kabuğu ve fildişi kuvertürle.",
  },
  n273cf533a515: {
    // Baci di Dama
    country: "it",
    group: "kuru-pasta",
    note: "İtalyanca \"hanımın öpücükleri\" anlamındaki adıyla; fındıklı iki küçük bisküvi, ortasında kuvertür.",
  },
  n54ede434a450: {
    // Basler Brunsli
    country: "ch",
    group: "kuru-pasta",
    note: "Basel'in geleneksel kurabiyesi; badem unu, kakao, bitter kuvertür, tarçın ve karanfil.",
  },
  n841434a43070: {
    // Kuliçe (İran Kurabiyesi) — the product is named "Kuliçe (Irak Kurabiyesi)"; one product, never two
    country: "ir",
    group: "kuru-pasta",
    note: "Kakule ve cevizle hazırlanan, mayalı hamurdan yumuşak dokulu geleneksel kurabiye.",
  },
  ne19c5d44d588: {
    // Linzer
    country: "at",
    group: "kuru-pasta",
    note: "Linz'in tarihi tarifinden ilhamla; bademli, tarçınlı, limon kabuklu hamur ve frambuaz dolgu.",
  },
  n156ed1f737c3: {
    // Landoşe
    country: "fr",
    group: "kuru-pasta",
    note: "Fransızca \"langue de chat\", yani \"kedi dili\"nden adını alan ince bisküvi; elma marmelatı ve kuvertürle.",
  },
  n1f24db29356a: {
    // Elisenlebkuchen
    country: "de",
    group: "kuru-pasta",
    note: "Nürnberg'in bayram kurabiyesinden ilhamla; bal, badem, fındık, tarçın, zencefil ve karanfil.",
  },
};

/** the order the products are listed in (the brief's order) */
export const WORLD_FLAVOUR_ORDER: string[] = Object.keys(WORLD_FLAVOURS);

export type WorldFlavourInfo = { country: WorldCountry; countryName: string; group: WorldFlavourGroup; note: string };

/** The product's country and line, or null (not in the collection, or not described here). */
export function worldFlavourOf(productId: string): WorldFlavourInfo | null {
  const w = WORLD_FLAVOURS[productId];
  return w ? { ...w, countryName: WORLD_COUNTRIES[w.country].name } : null;
}

/** The country to show next to a product's Dünya Lezzetleri mark (only when it carries the mark). */
export function worldCountryFor(p: { id: string; marks?: readonly string[] }): WorldCountry | null {
  if (!p.marks?.includes("world")) return null;
  return WORLD_FLAVOURS[p.id]?.country ?? null;
}
