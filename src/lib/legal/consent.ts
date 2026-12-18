/**
 * Consent areas (KVKK, contracts, campaign permissions, cookies) — settings.
 *
 * PREVIEW ONLY (2026-12): the legal texts are not supplied yet, so every
 * consent area is shown but none collects a real consent:
 *   - required boxes do not block registration or the order,
 *   - nothing is sent to the server or stored in the database,
 *   - campaign permissions send nothing (no SMS / e-mail / İYS connection),
 *   - the cookie choice is kept in this browser only, marked "preview", and
 *     is asked again once consents become real.
 *
 * Switching to real consents needs (1) every text in content/legal, (2) a
 * server record of each consent (who, which text version, when, how), and
 * (3) a separate approval. Do not flip this alone.
 */
export const LEGAL_CONSENT_ACTIVE = false;

/** Shown under each consent group while LEGAL_CONSENT_ACTIVE is false. */
export const CONSENT_PREVIEW_NOTE =
  "Önizleme: Hukuki metinler eklenene kadar bu alandaki seçimler zorunlu tutulmaz ve kaydedilmez.";

/* -------------------------------------------------------------------------- */
/* Explicit consent (açık rıza) — separate from the KVKK notice               */
/* -------------------------------------------------------------------------- */

export type ExplicitConsentPurpose = "contact" | "customCake";

/**
 * Explicit consent per form. Off until its legal text and purpose are set
 * (by Funda's legal counsel): while `label` is null the box is never shown.
 */
export const EXPLICIT_CONSENT: Record<ExplicitConsentPurpose, { enabled: boolean; label: string | null }> = {
  contact: { enabled: false, label: null },
  customCake: { enabled: false, label: null },
};

/* -------------------------------------------------------------------------- */
/* Cookies                                                                    */
/* -------------------------------------------------------------------------- */

export type CookieCategory = "necessary" | "functional" | "analytics" | "marketing";

/**
 * The cookie categories of the preferences panel. Short interface copy only —
 * the binding explanation is the Çerez Politikası (to be supplied); review
 * these lines together with it. Today the site sets no functional, analytic
 * or advertising cookie at all: these switches have nothing to turn on yet.
 */
export const COOKIE_CATEGORIES: readonly { key: CookieCategory; title: string; description: string; locked?: boolean }[] = [
  {
    key: "necessary",
    title: "Zorunlu",
    description: "Sitenin çalışması için gereklidir; sepet, oturum ve güvenlik gibi temel işlevleri sağlar.",
    locked: true,
  },
  { key: "functional", title: "İşlevsel", description: "Tercihlerinizi hatırlayarak size daha kişisel bir deneyim sunar." },
  { key: "analytics", title: "Analitik", description: "Sitenin nasıl kullanıldığını anlamamıza ve geliştirmemize yardımcı olur." },
  { key: "marketing", title: "Reklam ve pazarlama", description: "Size ilgi alanlarınıza uygun kampanya ve içerikler göstermek için kullanılır." },
];

/** Banner copy (interface text, to be reviewed with the Çerez Politikası). */
export const COOKIE_BANNER_TEXT =
  "Sitemizde zorunlu çerezler kullanılır. İşlevsel, analitik ve reklam çerezleri yalnızca onay vermeniz hâlinde kullanılabilir.";
