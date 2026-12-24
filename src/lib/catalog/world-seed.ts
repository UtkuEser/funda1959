/**
 * Dünya Lezzetleri — the 13 products the collection started with. Server-only.
 *
 * Only read while migration 0028 is missing (it moves these very lines into
 * the database); afterwards the panel's own record is the only source.
 */

import type { WorldCountry } from "./world-flavours";

if (typeof window !== "undefined") {
  throw new Error("catalog/world-seed.ts must never be imported on the client");
}

/** by permanent product id (catalog_products.id), in the collection's order; names for reading only */
export const WORLD_SEED: Record<string, { country: WorldCountry; note: string }> = {
  nddae69329b70: { country: "de", note: "Adını Fransızca \"Forêt Noire\"dan, yani Kara Orman'dan alan klasik: çikolatalı krema, pandispanya ve vişnenin buluşması." }, // Vişneli Franuar
  n90059c47ac6e: { country: "fr", note: "Fransız şarlot geleneğinin kestaneli yorumu; pastacı kreması, pandispanya ve kestane." }, // Şarlot Kestane
  ne09d0b12ac5f: { country: "fr", note: "Adını çilekten (fraise) alan Fransız klasiği; pandispanya, pastacı kreması ve çilek." }, // Çilekli Fraiser
  n34ddc9e3625e: { country: "at", note: "Viyana'nın en bilinen pastasından ilhamla; fındıklı çikolatalı kek, kayısı marmelatı ve parlak kaplama." }, // Sacher
  n9f908d9f7182: { country: "ch", note: "Fındıklı bezenin çıtırlığı, çikolatalı krema ve orman meyvelerinin ferahlığı." }, // Budapeşte
  n85dec5bf8639: { country: "id", note: "Endonezya'nın bayram sofralarının vazgeçilmezi; tereyağlı hamur ve ananas." }, // Nastar
  n2fe4f7912f03: { country: "ar", note: "İki yumuşak bisküvi arasında süt reçeli; portakal kabuğu ve fildişi kuvertürle." }, // Alfajor
  n273cf533a515: { country: "it", note: "İtalyanca \"hanımın öpücükleri\" anlamındaki adıyla; fındıklı iki küçük bisküvi, ortasında kuvertür." }, // Baci di Dama
  n54ede434a450: { country: "ch", note: "Basel'in geleneksel kurabiyesi; badem unu, kakao, bitter kuvertür, tarçın ve karanfil." }, // Basler Brunsli
  n841434a43070: { country: "ir", note: "Kakule ve cevizle hazırlanan, mayalı hamurdan yumuşak dokulu geleneksel kurabiye." }, // Kuliçe (the product is named "Kuliçe (Irak Kurabiyesi)")
  ne19c5d44d588: { country: "at", note: "Linz'in tarihi tarifinden ilhamla; bademli, tarçınlı, limon kabuklu hamur ve frambuaz dolgu." }, // Linzer
  n156ed1f737c3: { country: "fr", note: "Fransızca \"langue de chat\", yani \"kedi dili\"nden adını alan ince bisküvi; elma marmelatı ve kuvertürle." }, // Landoşe
  n1f24db29356a: { country: "de", note: "Nürnberg'in bayram kurabiyesinden ilhamla; bal, badem, fındık, tarçın, zencefil ve karanfil." }, // Elisenlebkuchen
};

const PLACE = new Map(Object.keys(WORLD_SEED).map((id, i) => [id, i + 1]));

/** where a product of the starting collection stands in it (1 = first) */
export const seedPosition = (productId: string): number | null => PLACE.get(productId) ?? null;
