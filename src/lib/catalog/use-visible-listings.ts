"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

/**
 * The category listings that have products, for menus outside the product
 * pages (header, mobile menu, footer).
 *
 * The page arrives with the server's answer (root layout -> provider), so the
 * menus render without an empty category from the first paint. It is then
 * asked once per page load (shared) and kept current — a page built ahead of
 * time (Hikayemiz, İletişim …) has no answer of its own. Null until known, or
 * when the answer could not be read: then the menus show every category (a
 * passing fault never hides one).
 */
let cached: Set<string> | null = null;
let pending: Promise<Set<string> | null> | null = null;

const SeedContext = createContext<readonly string[] | null>(null);
export const VisibleListingsProvider = SeedContext.Provider;

function load(): Promise<Set<string> | null> {
  pending ??= fetch("/api/catalog-categories")
    .then((r) => (r.ok ? (r.json() as Promise<{ visible: string[] | null }>) : { visible: null }))
    .then((j) => {
      cached = j.visible ? new Set(j.visible) : null;
      if (!j.visible) pending = null; // not known: ask again next time
      return cached;
    })
    .catch(() => {
      pending = null;
      return null;
    });
  return pending;
}

export function useVisibleListings(initial?: ReadonlySet<string> | null): ReadonlySet<string> | null {
  const seed = useContext(SeedContext);
  const seeded = useMemo(() => (seed ? new Set(seed) : null), [seed]);
  const [visible, setVisible] = useState<ReadonlySet<string> | null>(initial ?? seeded ?? cached);
  useEffect(() => {
    if (initial) return;
    let live = true;
    void load().then((v) => {
      if (live && v) setVisible(v);
    });
    return () => {
      live = false;
    };
  }, [initial]);
  return initial ?? visible;
}
