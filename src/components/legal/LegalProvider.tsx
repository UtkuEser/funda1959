"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { LegalDocSlug } from "@/lib/legal/documents";
import { ALL_COOKIES, NO_OPTIONAL_COOKIES, saveCookieChoice, useCookieChoice, type CookieChoice } from "@/lib/legal/cookie-preferences";
import { LegalContext, type LegalActions } from "./legal-context";
import { LegalDocumentDialog } from "./LegalDocumentDialog";
import { CookieBanner, CookiePreferencesDialog } from "./CookieConsent";

/**
 * The public site's legal windows: the reading window for legal texts, the
 * first-visit cookie panel and the cookie preferences. Wraps the public pages
 * (SiteChrome) — not the admin area, not the QR menu.
 */
export function LegalProvider({ children }: { children: ReactNode }) {
  const [doc, setDoc] = useState<LegalDocSlug | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const choice = useCookieChoice();

  const openDoc = useCallback((slug: LegalDocSlug) => setDoc(slug), []);
  const openCookiePreferences = useCallback(() => setPrefsOpen(true), []);
  const actions = useMemo<LegalActions>(() => ({ openDoc, openCookiePreferences }), [openDoc, openCookiePreferences]);

  const save = (next: CookieChoice) => {
    saveCookieChoice(next);
    setPrefsOpen(false);
  };

  return (
    <LegalContext.Provider value={actions}>
      {children}
      {/* undefined: not yet known in this browser (server render, before hydration) */}
      {choice === null && !prefsOpen && (
        <CookieBanner
          onAcceptAll={() => save(ALL_COOKIES)}
          onRejectAll={() => save(NO_OPTIONAL_COOKIES)}
          onManage={() => setPrefsOpen(true)}
        />
      )}
      {prefsOpen && (
        <CookiePreferencesDialog initial={choice ?? NO_OPTIONAL_COOKIES} onSave={save} onClose={() => setPrefsOpen(false)} />
      )}
      {doc && <LegalDocumentDialog slug={doc} onClose={() => setDoc(null)} />}
    </LegalContext.Provider>
  );
}
