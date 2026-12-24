/**
 * The campaign detail pages (2026-12-22) — /kampanyalar/<slug>. Client-safe.
 *
 * Words only: what each campaign is, as approved. Nothing here gives a
 * discount, earns points or changes a price. The one campaign the cart applies
 * is 4 Al 3 Öde (lib/campaigns/four-for-three.ts, 2026-12-23: one free per
 * four, decided again on the server); Funda Puan is off until online payment
 * (lib/funda-points/config). Where the rules are not decided yet the page says
 * so instead of inventing dates or branches.
 *
 * Which products a page lists: the ones Merkez chose for the campaign in the
 * panel (`campaignKey`, migration 0027). 4 Al 3 Öde lists exactly those; the
 * other two list `products` below — their automatic list — until something is
 * chosen for them.
 *
 * The homepage cards (the `campaigns` table) link here through their CTA.
 */
import { FUNDA_POINTS_EARN_RATE_PERCENT_DISPLAY, FUNDA_POINTS_RULES } from "@/lib/funda-points/config";
import { fourForThreeText } from "./four-for-three";
import { FOUR_FOR_THREE_CAMPAIGN } from "./offer";
import type { WorldInfo } from "@/lib/catalog/world-flavours";
import { worldCounts, worldKinds, worldTexts } from "@/lib/catalog/world-words";

export type CampaignPageSlug = "4-al-3-ode" | "funda-puan" | "dunya-lezzetleri";

/** which products the page lists while none are chosen in the panel */
export type CampaignProducts =
  | { kind: "category"; categorySlug: string }
  | { kind: "bestsellers"; limit: number }
  | { kind: "world" };

export type CampaignPage = {
  slug: CampaignPageSlug;
  /** campaigns.seed_key of the campaign this page belongs to */
  campaignKey: string;
  /** small kicker */
  eyebrow: string;
  title: string;
  /** browser / share title */
  seoTitle: string;
  seoDescription: string;
  /**
   * The page that stands for this one in search results, when another page
   * of the site already tells the same story (its canonical and share
   * address); this page stays reachable, it is just not offered twice.
   */
  canonicalPath?: string;
  lead: string;
  image: string;
  /** the words printed on the visual — its text alternative */
  imageAlt: string;
  details: string[];
  conditions: string[];
  products: CampaignProducts;
  productsTitle: string;
  productsSubtitle: string;
  cta: { label: string; href: string };
};

export const CAMPAIGN_PAGES: Record<CampaignPageSlug, CampaignPage> = {
  "4-al-3-ode": {
    slug: "4-al-3-ode",
    campaignKey: FOUR_FOR_THREE_CAMPAIGN,
    eyebrow: "Kampanya",
    title: "4 Al 3 Öde — Kase Tatlıları",
    seoTitle: "4 Al 3 Öde Kase Tatlıları Kampanyası",
    seoDescription:
      "Funda 1959 kase tatlılarında 4 al 3 öde: profiterolden tiramisuya, kasede sunulan tatlılarımızla paylaşmanın en tatlı yolu.",
    lead: "Profiterolden tiramisuya, kasede sunulan tatlılarımızda dört alın, üçünün ücretini ödeyin. Sevdiklerinizle paylaşmanın en tatlı yolu.",
    image: "/kampanya/4-al-3-ode.webp",
    imageAlt: "4 Al 3 Öde Kampanyası — kase tatlıları",
    details: [
      "Kampanya, Kase Tatlıları seçkimizdeki ürünlerde geçerlidir.",
      "Dört kase tatlısı alın, üçünün ücretini ödeyin.",
      "Tatlılarımız her gün taze hazırlanır; dilediğiniz tatlıları bir arada seçebilirsiniz.",
    ],
    conditions: [
      "Kampanyanın geçerlilik tarihleri ve geçerli olduğu şubeler netleştiğinde bu sayfada duyurulacaktır.",
      "Her dört kase tatlısı için biri ücretsizdir; indirim sepetinizde ve ödeme özetinizde otomatik olarak uygulanır.",
    ],
    products: { kind: "category", categorySlug: "kase-tatlilari" },
    productsTitle: "Kase Tatlıları",
    productsSubtitle: "Kampanyaya konu olan kasede sunulan tatlılarımız.",
    cta: { label: "Kase Tatlılarını İncele", href: "/lezzetlerimiz/kase-tatlilari" },
  },
  "funda-puan": {
    slug: "funda-puan",
    campaignKey: "cmp_funda_puan_10",
    eyebrow: "Funda Puan",
    title: "Online Alışverişte %10 Funda Puan",
    seoTitle: "Funda Puan — Online Alışverişte %10 Puan",
    seoDescription:
      "Funda 1959 online siparişlerinizde ürün tutarının %10'u kadar Funda Puan kazanın, puanlarınızı sonraki online alışverişlerinizde kullanın.",
    lead: `Online siparişlerinizde ürün tutarının %${FUNDA_POINTS_EARN_RATE_PERCENT_DISPLAY}'u kadar Funda Puan kazanın; biriken puanlarınızı sonraki online alışverişlerinizde kullanın.`,
    image: "/kampanya/funda-puan.webp",
    imageAlt: "Online siparişlere özel %10 Funda Puan",
    details: [
      `Online siparişlerde ürün tutarının %${FUNDA_POINTS_EARN_RATE_PERCENT_DISPLAY}'u kadar puan kazanılır.`,
      `${FUNDA_POINTS_RULES.pointValueTL} Funda Puan, ${FUNDA_POINTS_RULES.pointValueTL} TL değerindedir.`,
      "Puanlar online alışverişlerde, ürün tutarında kullanılabilir.",
      `Her kazanım, kazanıldığı tarihten itibaren ${FUNDA_POINTS_RULES.lotValidityLabel} geçerlidir; süresi en yakın puanlar önce kullanılır.`,
    ],
    conditions: [
      "Funda Puan kazanmak ve kullanmak için üye girişi yapılması gerekir.",
      "Puanlar, ödemesi onaylanan online siparişlerden kazanılır.",
      "Funda Puan, online ödeme altyapısı devreye alındığında etkinleşecektir. Şu an puan kazanılmaz ve kullanılamaz.",
    ],
    products: { kind: "bestsellers", limit: 8 },
    productsTitle: "Çok Sevilenler",
    productsSubtitle: "Online siparişinize eklenebilecek, en çok tercih edilen lezzetlerimiz.",
    cta: { label: "Alışverişe Başla", href: "/lezzetlerimiz" },
  },
  "dunya-lezzetleri": {
    slug: "dunya-lezzetleri",
    campaignKey: "cmp_dunya_lezzetleri",
    eyebrow: "Koleksiyon",
    title: "Dünya Lezzetleri",
    seoTitle: "Dünya Lezzetleri — 8 Ülkeden 13 Lezzet",
    seoDescription:
      "Almanya'dan Arjantin'e, sekiz ülkenin pastane geleneğinden ilham alan on üç lezzet; Funda 1959 ustalığıyla, her gün taze.",
    // the same collection has its own sales page (/dunya-lezzetleri), with the same title and description
    canonicalPath: "/dunya-lezzetleri",
    lead: "Sekiz ülkenin pastane geleneğinden ilham alan on üç lezzet. Her biri, kendi memleketinin hikâyesini Funda ustalığıyla sofranıza taşır.",
    image: "/kampanya/dunya-lezzetleri.webp",
    imageAlt: "Dünya Lezzetlerini Keşfedin",
    details: [
      "Koleksiyonda beş pasta ve sekiz kuru pasta yer alır.",
      "Her ürün, ilham aldığı ülkenin bayrağıyla işaretlidir.",
      "Ürünlerimiz Funda mutfağında, her gün taze hazırlanır.",
    ],
    conditions: [
      "Dünya Lezzetleri bir indirim kampanyası değil, bir lezzet seçkisidir; ürünler güncel fiyatlarıyla satışa sunulur.",
      "Ürünlerin şubelerdeki ve online siparişteki bulunabilirliği güncel stok ve teslimat durumuna göre değişebilir.",
    ],
    products: { kind: "world" },
    productsTitle: "Koleksiyondaki Lezzetler",
    productsSubtitle: "Ülkesini, hikâyesini ve tadını keşfetmek için ürüne dokunun.",
    cta: { label: "13 Lezzeti Keşfet", href: "/dunya-lezzetleri" },
  },
};

export const CAMPAIGN_PAGE_SLUGS = Object.keys(CAMPAIGN_PAGES) as CampaignPageSlug[];

export function campaignPage(slug: string): CampaignPage | null {
  return (CAMPAIGN_PAGES as Record<string, CampaignPage>)[slug] ?? null;
}

/** The page a campaign record has, by its permanent key (the panel says what a selection changes). */
export function campaignPageByKey(key: string | null | undefined): CampaignPage | null {
  return key ? (Object.values(CAMPAIGN_PAGES).find((p) => p.campaignKey === key) ?? null) : null;
}

/** where the page's own button leads when the campaign is not simply one category */
export const CAMPAIGN_PRODUCTS_ANCHOR = "#kampanya-urunleri";

/**
 * The 4 Al 3 Öde page in words that fit what Merkez chose: as approved while
 * the campaign covers the whole Kase Tatlıları category; with some of them
 * left out it points to the products listed on the page; with other products
 * in it, it speaks of "ürün" instead of "kase".
 */
export function fourForThreePage(page: CampaignPage, { wholeCategory, kaseOnly }: { wholeCategory: boolean; kaseOnly: boolean }): CampaignPage {
  if (wholeCategory) return page;
  const cta = { label: fourForThreeText(kaseOnly).browse, href: CAMPAIGN_PRODUCTS_ANCHOR };
  if (kaseOnly) {
    return { ...page, details: ["Kampanya, bu sayfada listelenen kase tatlılarında geçerlidir.", ...page.details.slice(1)], cta };
  }
  return {
    ...page,
    title: "4 Al 3 Öde Kampanyası",
    lead: "Kampanyaya dahil lezzetlerimizde dört alın, üçünün ücretini ödeyin. Sevdiklerinizle paylaşmanın en tatlı yolu.",
    details: [
      "Kampanya, bu sayfada listelenen ürünlerde geçerlidir.",
      "Bu ürünlerden dört tane alın, üçünün ücretini ödeyin.",
      "Ürünlerimiz her gün taze hazırlanır; dilediğiniz ürünleri bir arada seçebilirsiniz.",
    ],
    conditions: [
      page.conditions[0],
      "Kampanyalı her dört ürün için biri ücretsizdir; indirim sepetinizde ve ödeme özetinizde otomatik olarak uygulanır.",
    ],
    productsTitle: "Kampanyaya Dahil Ürünler",
    productsSubtitle: "Dört alıp üçünün ücretini ödeyebileceğiniz lezzetlerimiz.",
    cta,
  };
}

/**
 * The Dünya Lezzetleri page in words that count the products it lists: as
 * approved for the 13 products it started with, right for any other number.
 */
export function worldPage(page: CampaignPage, products: readonly { categorySlug: string; world?: WorldInfo }[]): CampaignPage {
  const { lead, browse } = worldTexts(worldCounts(products));
  const kinds = worldKinds(products);
  return {
    ...page,
    lead,
    details: [...(kinds ? [`Koleksiyonda ${kinds} yer alır.`] : []), ...page.details.slice(1)],
    cta: { ...page.cta, label: browse },
  };
}
