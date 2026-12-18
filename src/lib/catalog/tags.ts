/**
 * Premium product labels ("Ürün Etiketi") — editorial marks, independent of
 * categories (migration 0018: `product_tags`, `product_tag_assignments`).
 * Client-safe.
 *
 *   - optional: a product has no label unless Merkez gives it one;
 *   - at most one label per product (the assignment table's key is the product);
 *   - an inactive label stays assigned but is shown nowhere;
 *   - deleting a label removes its assignments, never a product;
 *   - only Merkez manages labels (the APIs check the session's role).
 */

export type ProductTag = {
  id: string;
  name: string;
  active: boolean;
  sortOrder: number;
  /** how many products carry it (the panel's list) */
  productCount: number;
};

/** The labels the migration creates (definitions only — no product gets one). */
export const INITIAL_TAG_NAMES = [
  "Şefin İmza Ürünü",
  "Dünya Lezzetleri",
  "Funda Klasiği",
  "Mevsime Özel",
  "Yeni Lezzet",
  "Sınırlı Üretim",
] as const;

export const TAG_LIMITS = { nameMin: 2, nameMax: 28 } as const;

/** The key two names compare by: "ŞEFİN imza" == "Şefin İmza". */
export function tagNameKey(name: string): string {
  return name.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
}

export function checkTagName(raw: unknown): { ok: true; name: string } | { ok: false; error: string } {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (name.length < TAG_LIMITS.nameMin || name.length > TAG_LIMITS.nameMax) {
    return { ok: false, error: `Etiket adı ${TAG_LIMITS.nameMin}–${TAG_LIMITS.nameMax} karakter olmalı.` };
  }
  if (/[\p{Extended_Pictographic}]/u.test(name)) return { ok: false, error: "Etiket adında emoji kullanılamaz." };
  return { ok: true, name };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isTagId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** A product id the details/labels tables accept: a code product (p1…) or a panel product (n + 12 hex). */
export const isDetailProductId = (v: unknown): v is string => typeof v === "string" && /^(p[0-9]{1,3}|n[0-9a-f]{12})$/.test(v);
