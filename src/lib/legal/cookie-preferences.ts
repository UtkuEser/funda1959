"use client";

import { useSyncExternalStore } from "react";
import { LEGAL_CONSENT_ACTIVE, type CookieCategory } from "./consent";

/**
 * The visitor's cookie choice, kept in this browser only (localStorage) —
 * never sent to the server. While consents are in preview the stored choice
 * is marked "preview" and is ignored (asked again) once they become real.
 */
export type CookieChoice = Record<Exclude<CookieCategory, "necessary">, boolean>;

type Stored = CookieChoice & { v: 1; mode: "preview" | "active"; decidedAt: string };

const KEY = "funda-cookie-preferences";
const MODE: Stored["mode"] = LEGAL_CONSENT_ACTIVE ? "active" : "preview";
const listeners = new Set<() => void>();

export const NO_OPTIONAL_COOKIES: CookieChoice = { functional: false, analytics: false, marketing: false };
export const ALL_COOKIES: CookieChoice = { functional: true, analytics: true, marketing: true };

let cachedRaw: string | null | undefined;
let cachedChoice: CookieChoice | null = null;

function read(): CookieChoice | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return cachedChoice;
  }
  if (raw === cachedRaw) return cachedChoice;
  cachedRaw = raw;
  cachedChoice = null;
  try {
    const s = raw ? (JSON.parse(raw) as Partial<Stored>) : null;
    if (s && s.v === 1 && s.mode === MODE) {
      cachedChoice = { functional: s.functional === true, analytics: s.analytics === true, marketing: s.marketing === true };
    }
  } catch {
    // unreadable: asked again
  }
  return cachedChoice;
}

export function saveCookieChoice(choice: CookieChoice) {
  const stored: Stored = { v: 1, mode: MODE, decidedAt: new Date().toISOString(), ...choice };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    // private mode etc.: the choice lasts for this page only
    cachedRaw = JSON.stringify(stored);
    cachedChoice = { ...choice };
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * The stored choice; `undefined` on the server and before hydration (so the
 * banner is never rendered into the HTML), `null` when nothing is chosen yet.
 */
export function useCookieChoice(): CookieChoice | null | undefined {
  return useSyncExternalStore(subscribe, read, () => undefined);
}

/** Design preview only (/yasal-onizleme): forget the choice so the first-visit panel shows again. */
export function resetCookieChoice() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // nothing stored
  }
  cachedRaw = undefined;
  cachedChoice = null;
  listeners.forEach((l) => l());
}
