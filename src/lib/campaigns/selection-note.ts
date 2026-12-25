import { FOUR_FOR_THREE_CAMPAIGN } from "./offer";
import { campaignPageByKey } from "./pages";

/** What choosing products does for a campaign — the panel says it next to the choice, so nothing is promised that isn't so. */
export function selectionNote(seedKey: string | null | undefined): string {
  if (seedKey === FOUR_FOR_THREE_CAMPAIGN) {
    return "İndirim, sepet hatırlatmaları ve kampanya sayfası yalnızca burada seçili ürünler için geçerlidir. Hiç ürün seçili değilse indirim uygulanmaz.";
  }
  if (campaignPageByKey(seedKey)) {
    return "Seçtiğiniz ürünler kampanyanın sayfasında listelenir. Hiç ürün seçilmezse sayfa kendi listesini gösterir. Bu kampanya sepette indirim oluşturmaz.";
  }
  return "Seçim kampanyayla birlikte kaydedilir. Bu kampanyanın ayrı bir ürün sayfası yoktur ve sepette indirim oluşturmaz.";
}

/** The same for one product in the product editor. */
export function membershipNote(seedKey: string | null | undefined): string {
  if (seedKey === FOUR_FOR_THREE_CAMPAIGN) return "Seçilirse ürün 4 Al 3 Öde indirimine girer ve kampanya sayfasında listelenir.";
  if (campaignPageByKey(seedKey)) return "Seçilirse ürün kampanyanın sayfasında listelenir; sepette indirim oluşturmaz.";
  return "Seçim kampanyayla birlikte kaydedilir; ayrı bir ürün sayfası yoktur ve sepette indirim oluşturmaz.";
}
