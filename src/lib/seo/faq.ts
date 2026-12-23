/**
 * The homepage "Sıkça Sorulan Sorular" (SEO). ONE source for what the page
 * shows and for its FAQPage structured data: both are built from the same
 * items, so the markup can never describe anything the visitor does not read.
 *
 * What an answer may say: only what the site really does today (the address
 * and "Mağazadan Teslim" choice, the "Bugün Teslim" filter, the order flow,
 * the 500 TL delivery minimum the cart enforces, the three branches). It does
 * NOT promise a lead time, a delivery area list, a delivery fee, a phone
 * number, a street address or opening hours: those live on their own pages
 * (or in the system) and change there. Keep it that way when editing.
 *
 * No imports from the app: the module is plain data, so it can be read by
 * the page, the structured data and the checks alike.
 */

/** plain text, or a link inside the sentence */
export type FaqSegment = string | { href: string; text: string };

export type FaqItem = {
  /** anchor of the single question (#sikca-sorulan-sorular is the section) */
  id: string;
  question: string;
  answer: readonly FaqSegment[];
};

/** the section's anchor — the footer link and the header point here */
export const FAQ_SECTION_ID = "sikca-sorulan-sorular";

/** what the visitor reads, without the link markup */
export function faqAnswerText(item: FaqItem): string {
  return item.answer.map((s) => (typeof s === "string" ? s : s.text)).join("");
}

export type HomeFaqOptions = {
  /**
   * the online cake-request form is open (`isContactFormOpen()`): when it is
   * closed the answer names the channels the closed form itself names.
   */
  requestFormOpen: boolean;
  /** the delivery minimum as the cart prints it, e.g. "₺500" */
  deliveryMinimum: string;
};

const lead = "Etkinlik tarihi yaklaştıkça yoğunluk olabileceğinden talebinizi mümkün olduğunca erken iletmenizi öneririz.";

export function buildHomeFaq({ requestFormOpen, deliveryMinimum }: HomeFaqOptions): FaqItem[] {
  return [
    {
      id: "online-pasta-siparisi",
      question: "Ankara'da online pasta siparişi nasıl verilir?",
      answer: [
        "Ana sayfada ilçe ve mahalle bilginizi girerek adresinize uygun ürünleri görebilir, isterseniz mağazadan teslim seçeneğini kullanabilirsiniz. Ardından ",
        { href: "/lezzetlerimiz/pastalar", text: "Pastalar" },
        ", ",
        { href: "/lezzetlerimiz/tatlilar", text: "Tatlılar" },
        " veya ",
        { href: "/lezzetlerimiz/kuru-pastalar", text: "Kuru Pastalar" },
        " gibi kategorilerden ürününüzü seçip gramaj ya da boyut tercihinizi belirleyerek sepete ekleyin. Ürün adını biliyorsanız ",
        { href: "/hizli-siparis", text: "Hızlı Sipariş" },
        " sayfasından da ilerleyebilirsiniz. Gönderim zamanı sipariş adımında gösterilir.",
      ],
    },
    {
      id: "ayni-gun-teslimat",
      question: "Ankara'da aynı gün pasta teslimatı yapılıyor mu?",
      answer: [
        "Aynı gün teslimat; seçtiğiniz adrese veya mağazaya, ürünün stok durumuna ve teslimat saatlerine göre değişir. Adresinizi ya da mağazanızı seçtiğinizde ürün listelerindeki Bugün Teslim seçeneği, bugün teslim edilebilen ürünleri gösterir. Seçilebilecek tarih ve saatler sipariş sırasında ekranda yer alır. Güncel bilgi için ",
        { href: "/subeler", text: "şubelerimizle" },
        " iletişime geçebilirsiniz.",
      ],
    },
    {
      id: "dogum-gunu-pastasi",
      question: "Ankara'da doğum günü pastası nereden sipariş edilir?",
      answer: [
        "Funda 1959 doğum günü pastalarını internet sitemizden sipariş edebilir ya da şubelerimizden temin edebilirsiniz. ",
        { href: "/lezzetlerimiz/yas-pastalar", text: "Yaş pastalar" },
        ", ",
        { href: "/lezzetlerimiz/adet-pastalar", text: "adet pastalar" },
        " ve ",
        { href: "/lezzetlerimiz/baton-pastalar", text: "baton pastalar" },
        " arasından seçim yapabilirsiniz. Hangisinin size uygun olduğuna karar veremiyorsanız ",
        { href: "/ozel-gun", text: "Kutlamalar" },
        " sayfasında birkaç kısa soruyla kutlamanıza uygun pastaları görebilirsiniz. Siparişinizi adrese teslim ya da mağazadan teslim olarak planlayabilir, seçilebilecek tarih ve saatleri sipariş sırasında görebilirsiniz.",
      ],
    },
    {
      id: "ozel-tasarim-pasta",
      question: "Ankara'da özel tasarım pasta siparişi nasıl verilir?",
      answer: requestFormOpen
        ? [
            "Özel tasarım pasta talepleri, ana sayfadaki ",
            { href: "/#ozel-pasta", text: "özel pasta formuyla" },
            " iletilir. Kutlama türünü, kişi sayısını ve etkinlik tarihini yazar, dilerseniz örnek bir görsel eklersiniz. Form bir sipariş oluşturmaz; ekibimiz detayları netleştirmek için sizinle iletişime geçer. " + lead,
          ]
        : [
            "Özel tasarım pasta talepleri için ",
            { href: "/iletisim", text: "şubelerimizi arayabilir" },
            " veya ",
            { href: "mailto:info@funda1959.com", text: "info@funda1959.com" },
            " adresine yazabilirsiniz. Kutlama türünü, kişi sayısını, etkinlik tarihini ve varsa örnek tasarımı paylaşmanız detayların netleştirilmesini kolaylaştırır. Hazır seçenekleri ",
            { href: "/ozel-gun", text: "Kutlamalar" },
            " sayfasında inceleyebilirsiniz. " + lead,
          ],
    },
    {
      id: "adrese-tatli-ve-kuru-pasta",
      question: "Ankara'da adrese tatlı ve kuru pasta siparişi verilebilir mi?",
      answer: [
        "Evet, ",
        { href: "/lezzetlerimiz/tatlilar", text: "tatlılar" },
        " ve ",
        { href: "/lezzetlerimiz/kuru-pastalar", text: "kuru pastalar" },
        " dahil ürünlerimizi adrese teslim sipariş edebilirsiniz. Adrese teslim, teslimat yapılan bölgelerle sınırlıdır; seçtiğiniz ilçe ve mahalleye göre teslimat durumu ve ücreti gösterilir. " +
          `Adrese teslim siparişlerinde minimum sipariş tutarı ${deliveryMinimum} olup teslimat ücreti bu tutara dahil değildir; mağazadan teslimde bu koşul aranmaz.`,
      ],
    },
    {
      id: "ankara-subeleri",
      question: "Funda 1959'un Ankara'da hangi şubeleri bulunuyor?",
      answer: [
        "Funda 1959'un Ankara'da üç şubesi bulunuyor: Gaziosmanpaşa (GOP), Panora AVM ve İncek (TONA). Üç şubemiz de Çankaya ilçesindedir. Adres, telefon ve çalışma saatleri için ",
        { href: "/subeler", text: "Şubelerimiz" },
        " sayfasına bakabilirsiniz. Online siparişlerinizde teslim almak istediğiniz şubeyi seçebilir ya da teslimat adresinizi girerek adrese teslim seçeneğini kullanabilirsiniz.",
      ],
    },
    {
      id: "nisan-ve-dugun-pastasi",
      question: "Ankara'da nişan ve düğün pastası siparişi nasıl verilir?",
      answer: [
        "Nişan, söz ve düğün pastaları için ",
        { href: "/ozel-gun", text: "Kutlamalar" },
        " sayfasında kutlama türünü seçerek size uygun pastaları görebilirsiniz. Kişi sayısı, tat tercihi ve teslim gününü paylaşmanız yeterlidir; ",
        ...(requestFormOpen
          ? ["talebinizi ana sayfadaki ", { href: "/#ozel-pasta", text: "özel pasta formuyla" }, " iletebilirsiniz. "]
          : ["talebinizi şubelerimizi arayarak ya da ", { href: "mailto:info@funda1959.com", text: "info@funda1959.com" }, " adresine yazarak iletebilirsiniz. "]),
        lead,
      ],
    },
  ];
}
