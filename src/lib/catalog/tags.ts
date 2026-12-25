/**
 * Premium product labels ("Ürün Etiketi") — editorial marks, independent of
 * categories (migration 0018: `product_tags`, `product_tag_assignments`).
 * Client-safe.
 *
 *   - optional: a product has no label unless Merkez gives it one;
 *   - several labels per product once migration 0023 is applied (before it the
 *     assignment table's key is the product: one label at most);
 *   - three labels are icons on the product photo (TagMark): Şefin İmza
 *     Lezzeti, Dünya Lezzetleri, Çok Satanlar; any other label is a small text mark;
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
  /** shown as this icon on the product photo; null: a text label */
  mark: TagMark | null;
};

/** The labels the migrations create (definitions only — no product gets one). */
export const INITIAL_TAG_NAMES = [
  "Şefin İmza Lezzeti",
  "Dünya Lezzetleri",
  "Funda Klasiği",
  "Mevsime Özel",
  "Yeni Lezzet",
  "Sınırlı Üretim",
  "Çok Satanlar",
] as const;

/** The labels shown as an icon on the product photo (components/catalog/ProductMarks). */
export type TagMark = "chef" | "world" | "bestseller";

export const TAG_MARKS: readonly TagMark[] = ["chef", "world", "bestseller"];

export const TAG_MARK_INFO: Record<TagMark, { name: string; seedKey: string }> = {
  chef: { name: "Şefin İmza Lezzeti", seedKey: "chef-signature" },
  world: { name: "Dünya Lezzetleri", seedKey: "world-flavours" },
  bestseller: { name: "Çok Satanlar", seedKey: "best-seller" },
};

// by seed key (0018/0023) or by name (an older Excel file, the local file);
// Şefin İmza Lezzeti was "Şefin İmza Ürünü" (0018), then "Şefin Seçimi" (0023, until 2026-12-25)
const MARK_BY_SEED = new Map<string, TagMark>(TAG_MARKS.map((m) => [TAG_MARK_INFO[m].seedKey, m]));
const MARK_BY_NAME = new Map<string, TagMark>([
  ...TAG_MARKS.map((m) => [tagNameKey(TAG_MARK_INFO[m].name), m] as const),
  [tagNameKey("Şefin İmza Ürünü"), "chef"],
  [tagNameKey("Şefin Seçimi"), "chef"],
  [tagNameKey("Çok Satan"), "bestseller"],
]);

/** Which icon a label is, if any. */
export function markOfTag(t: { name: string; seedKey?: string | null }): TagMark | null {
  return (t.seedKey ? MARK_BY_SEED.get(t.seedKey) : undefined) ?? MARK_BY_NAME.get(tagNameKey(t.name)) ?? null;
}

/** What a label is called: a badge has one name everywhere, whatever name its row still carries. */
export const shownTagName = (name: string, mark: TagMark | null): string => (mark ? TAG_MARK_INFO[mark].name : name);

/** Marks in their fixed order, each once. */
export const sortMarks = (marks: Iterable<TagMark>): TagMark[] => {
  const set = new Set(marks);
  return TAG_MARKS.filter((m) => set.has(m));
};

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

/**
 * The former "Dünya Lezzetleri" sub-category (removed 2026-12): a product still
 * stored with it lists in Tatlı Kuru Pastalar (taxonomy LEGACY_PRODUCT_CATEGORY)
 * and shows the Dünya Lezzetleri mark until its label is assigned.
 */
export const LEGACY_WORLD_CATEGORY = "dunya-lezzetleri";
