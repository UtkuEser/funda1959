/**
 * The automatic search texts of a product — pure and client-safe: the product
 * page uses them through lib/seo/catalog.ts, the panel's "SEO Ayarları" tab
 * shows the same texts while nothing is written there.
 */
import type { ProductDetail } from "../data";
import { SITE_NAME } from "./site";

const nameKey = (s: string) => s.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();

/** Two names that read the same in a search result. */
export const sameSeoName = (a: string, b: string): boolean => nameKey(a) === nameKey(b);

/** The title as a search result shows it: the root layout's template adds the brand once. */
export const fullSeoTitle = (title: string): string => `${title} | ${SITE_NAME}`;

/** A product that shares its name with another shop product (`twin`) carries its category. */
export function productTitleText(product: { name: string; categoryName: string }, twin: boolean): string {
  return twin && product.categoryName ? `${product.name} – ${product.categoryName}` : product.name;
}

/** the page title with the order intent, unless that would make it too long to show whole */
export function productPageTitleText(product: { name: string; categoryName: string }, twin: boolean): string {
  const title = productTitleText(product, twin);
  // a title that already carries its category ("Budapeşte – Adet Pastalar") is left as it is
  if (title !== product.name) return title;
  const withIntent = `${title} – Ankara Online Sipariş`;
  return fullSeoTitle(withIntent).length <= 70 ? withIntent : title;
}

/** "500 g, 750 g ve 1 kg" */
function joinTr(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ve ${items[items.length - 1]}`;
}

/**
 * The product's meta description, from what the page itself shows: its name,
 * its category, the sizes it is sold in and the two ways to receive it. No
 * price (it changes and the structured data carries it), no ingredient, no
 * lead time and no claim the product does not make.
 */
export function productSeoDescription(product: Pick<ProductDetail, "name" | "categoryName" | "availableDeliveryTypes"> & { variants: { label: string }[] }): string {
  const labels = product.variants.map((v) => v.label).filter(Boolean).slice(0, 4);
  const sizes = labels.length > 1 ? `${joinTr(labels)} seçenekleriyle ` : "";
  const types = product.availableDeliveryTypes;
  const delivery =
    types.includes("address") && types.includes("pickup")
      ? "; adrese teslim veya mağazadan teslim"
      : types.includes("pickup")
        ? "; mağazadan teslim"
        : types.includes("address")
          ? "; adrese teslim"
          : "";
  const lead = product.categoryName ? `${product.name}, Funda 1959'un ${product.categoryName} kategorisinde.` : `${product.name}, Funda 1959'dan.`;
  const build = (withSizes: boolean) => `${lead} ${withSizes ? sizes : ""}Ankara'da online sipariş verin${delivery}.`.replace(/\s+/g, " ");
  // the sizes go first to make room: a search result cuts a description at about 160 characters
  const full = build(true);
  return full.length <= 160 || !sizes ? full : build(false);
}
