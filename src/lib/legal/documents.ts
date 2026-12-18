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
  /** listed under "Yasal Bilgilendirmeler" in the footer */
  footer: boolean;
};

/** in the footer's order ("Çerez Tercihleri" — a button, not a document — follows Çerez Politikası) */
export const LEGAL_DOCS: readonly LegalDoc[] = [
  { slug: "kvkk-aydinlatma-metni", title: "KVKK Aydınlatma Metni", footer: true },
  { slug: "gizlilik-politikasi", title: "Gizlilik Politikası", footer: true },
  { slug: "cerez-politikasi", title: "Çerez Politikası", footer: true },
  { slug: "uyelik-sozlesmesi", title: "Üyelik Sözleşmesi", footer: true },
  { slug: "mesafeli-satis-sozlesmesi", title: "Mesafeli Satış Sözleşmesi", footer: true },
  { slug: "on-bilgilendirme-formu", title: "Ön Bilgilendirme Formu", footer: true },
  { slug: "iptal-ve-iade-kosullari", title: "İptal ve İade Koşulları", footer: true },
  { slug: "teslimat-kosullari", title: "Teslimat Koşulları", footer: true },
  { slug: "ticari-elektronik-ileti-onay-metni", title: "Ticari Elektronik İleti Onay Metni", footer: true },
  { slug: "kvkk-basvuru-formu", title: "KVKK Başvuru Formu", footer: true },
  // the explicit consent (açık rıza) text: used by the consent box only, once its purpose is set
  { slug: "acik-riza-metni", title: "Açık Rıza Metni", footer: false },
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
