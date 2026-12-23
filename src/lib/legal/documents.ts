/**
 * The site's legal documents — one central list (titles, addresses, footer
 * order). The texts themselves are NOT written here: each lives in its own
 * file, content/legal/<slug>.md, supplied by Funda (see content/legal/README.md).
 * A document whose file is still empty is shown as "being prepared", and no
 * consent is collected for it.
 *
 * Client-safe: no file access here (the texts are read in text.server.ts).
 */
export type LegalDocSlug =
  | "kvkk-aydinlatma-metni"
  | "gizlilik-politikasi"
  | "cerez-politikasi"
  | "uyelik-sozlesmesi"
  | "mesafeli-satis-sozlesmesi"
  | "on-bilgilendirme-formu"
  | "iptal-ve-iade-kosullari"
  | "teslimat-kosullari"
  | "ticari-elektronik-ileti-onay-metni"
  | "kvkk-basvuru-formu"
  | "acik-riza-metni";

export type LegalDoc = {
  slug: LegalDocSlug;
  title: string;
  /** what the page is, for its search-result description (no legal wording is made up here) */
  summary: string;
};

/**
 * Every document keeps its own page (/yasal/<slug>) and its own reading window.
 * The footer no longer lists them one by one: see FOOTER_LEGAL_LINKS and
 * LEGAL_BUNDLES below. Where each is reached from:
 *   Üyelik Sözleşmesi ........ the sign-up screens
 *   Mesafeli Satış, Ön Bilg. . the payment step, before the order is completed
 *   Ticari Elektronik İleti .. every campaign-permission area
 *   KVKK Başvuru Formu ....... the "KVKK ve Gizlilik" page
 */
export const LEGAL_DOCS: readonly LegalDoc[] = [
  { slug: "kvkk-aydinlatma-metni", title: "KVKK Aydınlatma Metni", summary: "Funda 1959 KVKK Aydınlatma Metni." },
  { slug: "gizlilik-politikasi", title: "Gizlilik Politikası", summary: "Funda 1959 internet sitesi Gizlilik Politikası." },
  { slug: "cerez-politikasi", title: "Çerez Politikası", summary: "Funda 1959 internet sitesinde kullanılan çerezlere ilişkin Çerez Politikası." },
  { slug: "uyelik-sozlesmesi", title: "Üyelik Sözleşmesi", summary: "Funda 1959 internet sitesi Üyelik Sözleşmesi." },
  { slug: "mesafeli-satis-sozlesmesi", title: "Mesafeli Satış Sözleşmesi", summary: "Funda 1959 online siparişleri için Mesafeli Satış Sözleşmesi." },
  { slug: "on-bilgilendirme-formu", title: "Ön Bilgilendirme Formu", summary: "Funda 1959 online siparişleri için Ön Bilgilendirme Formu." },
  { slug: "iptal-ve-iade-kosullari", title: "İptal ve İade Koşulları", summary: "Funda 1959 online siparişleri için İptal ve İade Koşulları." },
  { slug: "teslimat-kosullari", title: "Teslimat Koşulları", summary: "Funda 1959 online siparişleri için Teslimat Koşulları." },
  { slug: "ticari-elektronik-ileti-onay-metni", title: "Ticari Elektronik İleti Onay Metni", summary: "Funda 1959 Ticari Elektronik İleti Onay Metni." },
  { slug: "kvkk-basvuru-formu", title: "KVKK Başvuru Formu", summary: "Funda 1959 KVKK Başvuru Formu." },
  // the explicit consent (açık rıza) text: used by the consent box only, once its purpose is set
  { slug: "acik-riza-metni", title: "Açık Rıza Metni", summary: "Funda 1959 Açık Rıza Metni." },
];

/**
 * Two pages that show several documents under their own headings (2026-12-23).
 * The documents' own pages stay (links, reading windows, older addresses);
 * the texts are still written in content/legal/<slug>.md, one file each.
 */
export type LegalBundleSlug = "kvkk-ve-gizlilik" | "teslimat-iptal-iade";

export type LegalBundle = {
  slug: LegalBundleSlug;
  /** the page's heading and the footer's label */
  title: string;
  summary: string;
  /** shown on the page, in this order, each under its own heading */
  docs: readonly LegalDocSlug[];
  /** reached from the page by a link (they keep their own page) */
  linked: readonly LegalDocSlug[];
};

export const LEGAL_BUNDLES: readonly LegalBundle[] = [
  {
    slug: "kvkk-ve-gizlilik",
    title: "KVKK ve Gizlilik",
    summary: "Funda 1959 KVKK Aydınlatma Metni ve Gizlilik Politikası; KVKK Başvuru Formu'na bu sayfadan ulaşabilirsiniz.",
    docs: ["kvkk-aydinlatma-metni", "gizlilik-politikasi"],
    linked: ["kvkk-basvuru-formu"],
  },
  {
    slug: "teslimat-iptal-iade",
    title: "Teslimat, İptal ve İade",
    summary: "Funda 1959 online siparişleri için Teslimat Koşulları ile İptal ve İade Koşulları.",
    docs: ["teslimat-kosullari", "iptal-ve-iade-kosullari"],
    linked: [],
  },
];

export const legalBundle = (slug: string): LegalBundle | null => LEGAL_BUNDLES.find((b) => b.slug === slug) ?? null;

/** the bundle a document is shown in (its own page then stays out of the search index) */
export const bundleOfDoc = (slug: LegalDocSlug): LegalBundle | null => LEGAL_BUNDLES.find((b) => b.docs.includes(slug)) ?? null;

export const legalBundleHref = (slug: LegalBundleSlug) => `/yasal/${slug}`;

/**
 * "Yasal Bilgilendirmeler" in the footer, in this order. "Çerez Tercihleri" is
 * a button (it opens the preferences panel), not a page.
 */
export const FOOTER_LEGAL_LINKS: readonly (
  | { kind: "page"; label: string; href: string }
  | { kind: "cookie-preferences"; label: string }
)[] = [
  { kind: "page", label: "KVKK ve Gizlilik", href: legalBundleHref("kvkk-ve-gizlilik") },
  { kind: "page", label: "Çerez Politikası", href: "/yasal/cerez-politikasi" },
  { kind: "cookie-preferences", label: "Çerez Tercihleri" },
  { kind: "page", label: "Teslimat, İptal ve İade", href: legalBundleHref("teslimat-iptal-iade") },
  { kind: "page", label: "İşlem Rehberi", href: "/islem-rehberi" },
];

export function legalDoc(slug: string): LegalDoc | null {
  return LEGAL_DOCS.find((d) => d.slug === slug) ?? null;
}

export const legalDocHref = (slug: LegalDocSlug) => `/yasal/${slug}`;

/** A document's text as the pages and the reading window show it. */
export type LegalBlock =
  | { t: "h2" | "h3"; text: string }
  | { t: "p"; text: string }
  | { t: "ul" | "ol"; items: string[] };

export type LegalDocView = {
  slug: LegalDocSlug;
  title: string;
  /** false while the text file is empty */
  ready: boolean;
  blocks: LegalBlock[];
  /** from the file's header lines, when given */
  version: string | null;
  effectiveDate: string | null;
};
