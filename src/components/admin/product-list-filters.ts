"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { TagMark } from "@/lib/catalog/tags";
import type { ProductPriceProduct } from "./ProductPricesTable";

/** What a product has no information for yet. */
export type MissingInfo = "photo" | "ingredients" | "allergens" | "description";

/** One of them at a time. */
export const BADGE_FILTERS = [
  { id: "all", label: "Tüm ürünler" },
  { id: "any", label: "Rozetli ürünler" },
  { id: "world", label: "Dünya Lezzetleri" },
  { id: "bestseller", label: "Çok Satanlar" },
  { id: "chef", label: "Şefin İmza Lezzeti" },
  { id: "none", label: "Rozetsiz ürünler" },
] as const satisfies readonly { id: TagMark | "all" | "any" | "none"; label: string }[];

/** Any number of them together; "Yayında" and "Yayında olmayan" replace each other. */
export const STATE_FILTERS = [
  { id: "on", label: "Yayında olanlar" },
  { id: "off", label: "Yayında olmayanlar" },
  { id: "photo", label: "Görseli eksik" },
  { id: "ingredients", label: "İçindekiler eksik" },
  { id: "allergens", label: "Alerjen girilmemiş" },
  { id: "description", label: "Açıklaması eksik" },
] as const satisfies readonly { id: MissingInfo | "on" | "off"; label: string }[];

export type BadgeFilter = (typeof BADGE_FILTERS)[number]["id"];
export type StateFilter = (typeof STATE_FILTERS)[number]["id"];
export type ListFilters = { badge: BadgeFilter; states: StateFilter[] };

const NONE: ListFilters = { badge: "all", states: [] };

type Listed = Pick<ProductPriceProduct, "marks" | "missing"> & { published: boolean };

export const hasBadge = (p: Listed, f: BadgeFilter): boolean => (f === "all" ? true : f === "any" ? p.marks.length > 0 : f === "none" ? p.marks.length === 0 : p.marks.includes(f));
export const hasState = (p: Listed, f: StateFilter): boolean => (f === "on" ? p.published : f === "off" ? !p.published : p.missing.includes(f));
export const passes = (p: Listed, f: ListFilters): boolean => hasBadge(p, f.badge) && f.states.every((s) => hasState(p, s));

export function toggleState(f: ListFilters, id: StateFilter): ListFilters {
  if (f.states.includes(id)) return { ...f, states: f.states.filter((s) => s !== id) };
  const other = id === "on" ? "off" : id === "off" ? "on" : null;
  return { ...f, states: [...f.states.filter((s) => s !== other), id] };
}

/* kept while the browser tab is open: coming back from "Düzenle" finds the same list */

const KEY = "funda-urun-filtresi";
const listeners = new Set<() => void>();
let last = "";

function read(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return last;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function parse(text: string): ListFilters {
  const [badge = "", ...states] = text.split(",");
  return {
    badge: BADGE_FILTERS.find((f) => f.id === badge)?.id ?? NONE.badge,
    states: STATE_FILTERS.filter((f) => states.includes(f.id)).map((f) => f.id),
  };
}

function store(f: ListFilters): void {
  last = f.badge === NONE.badge && f.states.length === 0 ? "" : [f.badge, ...f.states].join(",");
  try {
    if (last) sessionStorage.setItem(KEY, last);
    else sessionStorage.removeItem(KEY);
  } catch {
    // no storage (private window): the filters last as long as the page
  }
  for (const listener of listeners) listener();
}

export function useListFilters(): { filters: ListFilters; active: boolean; setFilters: (f: ListFilters) => void; clear: () => void } {
  const text = useSyncExternalStore(subscribe, read, () => "");
  const filters = useMemo(() => parse(text), [text]);
  return { filters, active: text !== "", setFilters: store, clear: () => store(NONE) };
}
