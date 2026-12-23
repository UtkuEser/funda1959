/**
 * <title> and meta description of the category pages (SEO). The page headings
 * and the subtitle a visitor reads stay exactly as the taxonomy has them;
 * only what a search result or a share card shows is worded here.
 *
 * Nothing here promises a lead time, a price or a delivery area: "adrese
 * teslim veya mağazadan teslim" is the choice every product page offers and
 * the checkout confirms for the address.
 *
 * No imports from the app: plain data and functions.
 */

export type ListingSeoCopy = { title: string; description: string };

const ORDER = "Ankara'da online sipariş verin; adrese teslim veya mağazadan teslim.";

/** what a search result shows of a description before it cuts it */
const MAX_DESCRIPTION = 160;

/** a sentence that already ends in a full stop */
const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/**
 * what the category holds, then the order sentence: with the brand when the
 * whole still fits in a search result, without it when it would be cut
 */
function describe(lead: string): string {
  const withBrand = `${sentence(lead)} Funda 1959 ile ${ORDER}`;
  return withBrand.length <= MAX_DESCRIPTION ? withBrand : `${sentence(lead)} ${ORDER}`;
}

/** the main categories and the sub-categories that carry a search intent of their own */
const CURATED: Record<string, ListingSeoCopy> = {
  pastalar: {
    title: "Pastalar – Ankara Online Pasta Siparişi",
    description: describe("Doğum günü ve özel günler için yaş pastalar, adet pastalar ve baton pastalar."),
  },
  "yas-pastalar": {
    title: "Yaş Pastalar – Doğum Günü Pastası Siparişi",
    description: describe("Doğum günlerinden özel kutlamalara yaş pastalar."),
  },
  tatlilar: {
    title: "Tatlılar – Ankara Tatlı Siparişi",
    description: describe("Sütlü tatlılar, kase tatlıları, cheesecake, ekler ve petifürler."),
  },
  "baklava-ve-serbetli-tatlilar": {
    title: "Baklava ve Şerbetli Tatlılar – Ankara Online Sipariş",
    description: describe("Baklavalar, kadayıflar ve şerbetli tatlılar."),
  },
  "kuru-pastalar": {
    title: "Kuru Pastalar – Ankara Kuru Pasta Siparişi",
    description: describe("Tatlı ve tuzlu kuru pastalar, dünya mutfaklarından kurabiyeler."),
  },
  "tatli-kuru-pastalar": {
    title: "Tatlı Kuru Pastalar – Ankara Kuru Pasta Siparişi",
    description: describe("Çayın yanına kurabiyeler, kukiler ve tatlı kuru pastalar."),
  },
  "tuzlu-kuru-pastalar": {
    title: "Tuzlu Kuru Pastalar – Ankara Kuru Pasta Siparişi",
    description: describe("Tuzlu kurabiyeler, galetalar, grissiniler ve tuzlu kuru pastalar."),
  },
  borekler: {
    title: "Börekler – Ankara Online Börek Siparişi",
    description: describe("Su börekleri ve ev börekleri."),
  },
  "mayalilar-ve-ekmekler": {
    title: "Mayalılar ve Ekmekler – Ankara Online Sipariş",
    description: describe("Poğaçalar, açmalar, simitler, çörekler, mini pizzalar, kruvasanlar ve ekmekler."),
  },
  kekler: {
    title: "Kekler – Dilim ve Bütün Kek Siparişi",
    description: describe("Dilim kekler ve bütün kekler."),
  },
  cikolatalar: {
    title: "Çikolata ve Şekerlemeler – Ankara Çikolata Siparişi",
    description: describe("Madlen, spesiyal çikolatalar, drajeler, lokum ve şekerlemeler."),
  },
  "spesiyal-cikolatalar": {
    title: "Spesiyal Çikolatalar – Ankara Çikolata Siparişi",
    description: describe("El yapımı ve spesiyal çikolatalar."),
  },
  "cikolata-kutulari": {
    title: "Çikolata Kutuları – Hediyelik Çikolata Siparişi",
    description: describe("Hediyelik çikolata kutuları."),
  },
  hediyelikler: {
    title: "Hediyelikler – Çikolata Kutuları ve Hediye Paketleri",
    description: describe("Sevdiklerinize Funda'dan: çikolata kutuları, kurabiye kutuları ve hediye paketleri."),
  },
};

/**
 * @param slug     the listing's address ("yas-pastalar")
 * @param name     the listing's heading as the page shows it (after `listingSeoTitle`)
 * @param shown    the subtitle the page shows (the taxonomy's description)
 */
export function listingSeoCopy(slug: string, name: string, shown: string): ListingSeoCopy {
  const own = CURATED[slug];
  if (own) return own;
  return {
    title: `${name} – Ankara'da Online Sipariş`,
    description: describe(shown),
  };
}
