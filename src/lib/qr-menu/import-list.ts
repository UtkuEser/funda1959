/**
 * The menu list Merkez sent, as stored in the import file
 * `supabase/seed/qr_menu_import_2026_12.sql` (the JSON between $json$ … $json$).
 * Server-only, developer machine only. Read once to fill the local QR menu
 * file (local-store.ts) the first time it is used — the same data the
 * database import writes, from that one file (no second copy in code).
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { QrMenuOption } from "./rules";

if (typeof window !== "undefined") {
  throw new Error("qr-menu/import-list.ts must never be imported on the client");
}

export const IMPORT_SOURCE = "supabase/seed/qr_menu_import_2026_12.sql";

export type ImportItem = { name: string; description: string | null; price: number; options: QrMenuOption[]; note: string | null };
/** `section` = the main category's slug (ImportSection.slug), null = none */
export type ImportCategory = { name: string; section: string | null; items: ImportItem[] };
export type ImportSection = { slug: string; name: string };
export type ImportList = { sections: ImportSection[]; categories: ImportCategory[] };

/** The import file's menu list; throws when it can't be read (nothing is invented instead). */
export async function readImportList(): Promise<ImportList> {
  const sql = await readFile(path.join(process.cwd(), IMPORT_SOURCE), "utf8");
  const json = /\$json\$([\s\S]*?)\$json\$/.exec(sql)?.[1];
  if (!json) throw new Error(`${IMPORT_SOURCE}: menu list not found`);
  const parsed = JSON.parse(json) as { sections?: ImportSection[]; categories?: ImportCategory[] };
  if (!Array.isArray(parsed.categories)) throw new Error(`${IMPORT_SOURCE}: categories missing`);
  if (!Array.isArray(parsed.sections)) throw new Error(`${IMPORT_SOURCE}: sections missing`);
  const sections = parsed.sections.map((s) => ({ slug: String(s.slug), name: String(s.name) }));
  const categories = parsed.categories.map((c) => ({
    name: String(c.name),
    section: typeof c.section === "string" && c.section ? c.section : null,
    items: (c.items ?? []).map((i) => ({
      name: String(i.name),
      description: i.description ?? null,
      price: Number(i.price),
      options: (i.options ?? []).map((o) => ({ label: String(o.label), price: Number(o.price) })),
      note: i.note ?? null,
    })),
  }));
  return { sections, categories };
}
