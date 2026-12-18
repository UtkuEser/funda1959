"use client";

import { createContext, useContext } from "react";
import type { LegalDocSlug } from "@/lib/legal/documents";

export type LegalActions = {
  /** opens a legal text in the reading window, without leaving the page */
  openDoc: (slug: LegalDocSlug) => void;
  /** opens the cookie preferences panel */
  openCookiePreferences: () => void;
};

export const LegalContext = createContext<LegalActions | null>(null);

/** null outside the public site (e.g. admin): links then simply open the page */
export const useLegal = () => useContext(LegalContext);
