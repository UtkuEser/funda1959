/**
 * "Siparişinize eşlik etsin" — products that go with what is in the cart
 * (/sepet, /checkout). The pairings live here, in one table: for each cart
 * category, what to offer next to it, first pick first. A pick is a catalog
 * category or words in a product's name (e.g. "mum"). Only real products of
 * the storefront catalog are offered (published and on the site); a pick the
 * catalog has nothing for is skipped — nothing is made up, no external
 * service. POST /api/cart-suggestions picks from these with the server's
 * own reads: published / on the site, current prices, the branch's stock and
 * the cart's shipping day. Client-safe, pure.
 */

import { catalogWithHidden, categories, type CatalogProduct } from "./data";
import { getQuickOrderMode } from "./quick-order-utils";
import { normalize } from "./search";
import type { TagMark } from "./catalog/tags";
import type { WorldCountry } from "./catalog/world-flavours";

/** One suggestion as POST /api/cart-suggestions answers it — current prices, the sizes to choose from. */
export type CartSuggestion = {
  id: string;
  slug: string;
  name: string;
  categoryName: string;
  /** premium label (0018), if the product has an active one */
  label?: string;
  /** icon labels (Şefin İmza Lezzeti, Dünya Lezzetleri, Çok Satanlar) */
  marks?: TagMark[];
  /** Dünya Lezzetleri: the country its ribbon shows */
  country?: WorldCountry;
  image: string | null;
  imageAlt?: string;
  gradient: string;
  /** the single price (a product without sizes) */
  price: number;
  /** what a card shows before a size is chosen (its starting option's, D16; sold only by weight: 1 kg) */
  displayPrice: string;
  /** "Kişi sayısı" / "Gramaj" / "Paket" when a size must be chosen; null = one price */
  sizeLabel: string | null;
  sizes: { id: string; label: string; price: number; preferred?: true }[];
};

/** `category`: sub-category ids of the shared taxonomy (lib/catalog/taxonomy.ts) */
export type SuggestionPick = { category: string[] } | { nameWords: string[] };

export type SuggestionRule = {
  /** cart lines in these categories ... */
  when: string[];
  /** ... are offered these; never a product of a `when` category (a complement, not more of the same) */
  offer: SuggestionPick[];
};

/** kinds of products, as sub-categories of the shared taxonomy */
const K = {
  cakes: ["yas-pastalar", "baton-pastalar", "cheesecake"],
  slices: ["adet-pastalar"],
  small: ["ekler-ve-petifur"],
  chocolate: ["madlen", "spesiyal-cikolatalar"],
  candy: ["draje", "lokum-ve-sekerlemeler"],
  cookies: ["tatli-kuru-pastalar"],
  syrup: ["baklavalar", "kadayiflar", "diger-serbetli-tatlilar"],
  milk: ["sutlu-tatlilar", "kase-tatlilari"],
  dry: ["tatli-kuru-pastalar", "tuzlu-kuru-pastalar"],
  loaf: ["dilim-kekler", "butun-kekler"],
  borek: ["su-borekleri", "ev-borekleri", "diger-borekler"],
  dough: ["pogacalar", "acmalar", "simitler", "corekler", "mini-pizzalar", "kruvasanlar", "ekmekler"],
};

/**
 * The pairings (2026-12 brief): yaş pasta -> çikolata, kurabiye, mum;
 * baklava -> lokum, draje; kuru pasta -> çikolata; börek -> tatlı;
 * hediyelik -> small complements. "Hediyelikler" is a collection, not a
 * product category — gift products sit in their own kind (çikolata,
 * şekerleme), whose rule offers the small complements.
 */
export const CART_SUGGESTION_RULES: SuggestionRule[] = [
  // pasta -> candles (by name: skipped while the catalog has none), chocolate, kurabiye
  {
    when: K.cakes,
    offer: [{ nameWords: ["mum", "maytap", "balon", "parti"] }, { category: K.chocolate }, { category: K.cookies }],
  },
  // baklava, kadayıf -> lokum, draje
  { when: K.syrup, offer: [{ category: ["lokum-ve-sekerlemeler"] }, { category: ["draje"] }] },
  // kuru pasta -> chocolate
  { when: K.dry, offer: [{ category: K.chocolate }, { category: K.candy }] },
  // börek -> a sweet
  { when: K.borek, offer: [{ category: K.syrup }, { category: K.milk }, { category: K.slices }] },
  { when: K.dough, offer: [{ category: K.syrup }, { category: K.milk }, { category: K.dry }] },
  { when: K.milk, offer: [{ category: K.dry }, { category: K.chocolate }] },
  { when: K.loaf, offer: [{ category: K.dry }, { category: K.chocolate }] },
  // chocolate / gift boxes -> small complements
  { when: K.chocolate, offer: [{ category: K.candy }, { category: K.small }] },
  { when: K.candy, offer: [{ category: K.chocolate }, { category: K.small }] },
  { when: [...K.small, ...K.slices], offer: [{ category: K.chocolate }, { category: K.cookies }] },
];

/** shown at most */
export const SUGGESTION_LIMIT = 8;

/**
 * Does some line's kind have pairings? — read from the lines' own category
 * names (a panel product in the cart included), so the cart can hold the
 * section's place while the server answers. Whether anything is offered is
 * still the server's answer.
 */
export function cartHasSuggestionRule(cart: { categoryName: string }[]): boolean {
  return cart.some((i) => {
    const slug = categories.find((c) => c.name === i.categoryName)?.slug;
    return Boolean(slug && CART_SUGGESTION_RULES.some((r) => r.when.includes(slug)));
  });
}

/** asked about on the server — enough left for four after the ones this order can't take */
const POOL_LIMIT = 16;

/** FNV-1a: a fixed order per cart — varied between carts, the same on every render */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function matchesPick(p: CatalogProduct, pick: SuggestionPick): boolean {
  if ("category" in pick) return pick.category.includes(p.categorySlug);
  const name = normalize(p.name).split(" ");
  return pick.nameWords.some((w) => {
    const t = normalize(w);
    return name.some((n) => n.startsWith(t));
  });
}

/**
 * The candidates for a cart, best first. Each cart category (in the order the
 * lines were added) brings its rule's picks; they are taken in turns — the
 * first of every pick, then the second ... — so the list mixes kinds. Left
 * out: products already in the cart (any size), the cart line's own kind, and
 * those that need the product page (a cake message, a bespoke design) —
 * everything offered can be added right here.
 */
export function suggestionCandidates(cart: { productId: string }[], catalog: CatalogProduct[]): CatalogProduct[] {
  const inCart = new Set(cart.map((i) => i.productId));
  // a line's product may be off the site by now; its kind still counts
  const known = new Map(catalogWithHidden().map((p) => [p.id, p]));
  const cartCategories = [...new Set(cart.map((i) => known.get(i.productId)?.categorySlug).filter((c): c is string => Boolean(c)))];
  const rules = [
    ...new Set(cartCategories.map((c) => CART_SUGGESTION_RULES.find((r) => r.when.includes(c))).filter((r): r is SuggestionRule => Boolean(r))),
  ];
  if (rules.length === 0) return [];

  const seed = [...inCart].sort().join(",");
  const addable = catalog.filter((p) => !inCart.has(p.id) && p.priceValue > 0 && getQuickOrderMode(p).kind !== "detailed");
  const groups: CatalogProduct[][] = [];
  const rounds = Math.max(...rules.map((r) => r.offer.length));
  for (let k = 0; k < rounds; k += 1) {
    for (const rule of rules) {
      const pick = rule.offer[k];
      if (!pick) continue;
      groups.push(
        addable
          .filter((p) => !rule.when.includes(p.categorySlug) && matchesPick(p, pick))
          .sort((a, b) => hash(`${seed}|${a.id}`) - hash(`${seed}|${b.id}`)),
      );
    }
  }

  const out: CatalogProduct[] = [];
  const seen = new Set<string>();
  for (let round = 0; out.length < POOL_LIMIT; round += 1) {
    let more = false;
    for (const g of groups) {
      const p = g[round];
      if (!p) continue;
      more = true;
      if (!seen.has(p.id)) {
        seen.add(p.id);
        out.push(p);
      }
    }
    if (!more) break;
  }
  return out.slice(0, POOL_LIMIT);
}
