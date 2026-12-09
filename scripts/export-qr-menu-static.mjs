#!/usr/bin/env node
/**
 * Exports the local QR menu (.data/qr-menu.json, what the local admin saves)
 * to src/lib/qr-menu/static-menu.json — the menu a Vercel Preview shows in
 * static menu mode (src/lib/qr-menu/static-store.ts). Run again after editing
 * the menu in the local admin, then commit the JSON:
 *
 *   node scripts/export-qr-menu-static.mjs
 *
 * Everything is taken as saved locally: main categories, sub-categories and
 * items with their order, visibility, descriptions, prices, options and notes.
 * Photos: the local file can't hold any (photos need Supabase Storage); if
 * one ever appears the export stops instead of writing a link to this machine.
 */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SOURCE = path.join(root, ".data", "qr-menu.json");
const TARGET = path.join(root, "src", "lib", "qr-menu", "static-menu.json");

const raw = readFileSync(SOURCE, "utf8");
const local = JSON.parse(raw);
if (local?.schema !== 2 || !Array.isArray(local.sections) || !Array.isArray(local.categories) || !Array.isArray(local.items)) {
  throw new Error(`${SOURCE}: not a QR menu file (schema 2) — open /admin?section=qr-menu locally once, then try again`);
}

const pick = (row, keys) => Object.fromEntries(keys.map((k) => [k, row[k] ?? null]));
const AUDIT = ["version", "updated_at", "updated_by"];

const sections = local.sections.map((s) => pick(s, ["id", "slug", "name", "sort_order", "image_path", "is_published", ...AUDIT]));
const categories = local.categories.map((c) => pick(c, ["id", "name", "sort_order", "section_id", "is_published", ...AUDIT]));
const items = local.items.map((i) => ({
  ...pick(i, ["id", "category_id", "name", "description", "price", "note", "image_path", "sort_order", "is_published", ...AUDIT]),
  price: Number(i.price),
  options: (i.options ?? []).map((o) => ({ label: String(o.label), price: Number(o.price) })),
}));

const withPhoto = [...sections, ...items].filter((r) => r.image_path);
if (withPhoto.length > 0) {
  throw new Error(`${withPhoto.length} kayıtta görsel yolu var; yerel dosya görsel tutmamalı — dışa aktarım durduruldu`);
}

// every link must resolve inside the file
const sectionIds = new Set(sections.map((s) => s.id));
const categoryIds = new Set(categories.map((c) => c.id));
for (const c of categories) if (c.section_id && !sectionIds.has(c.section_id)) throw new Error(`category ${c.name}: unknown main category`);
for (const i of items) if (!categoryIds.has(i.category_id)) throw new Error(`item ${i.name}: unknown category`);
for (const i of items) if (!Number.isFinite(i.price) || i.options.some((o) => !Number.isFinite(o.price))) throw new Error(`item ${i.name}: bad price`);

const out = {
  exportedAt: new Date().toISOString(),
  source: ".data/qr-menu.json",
  sourceSha1: createHash("sha1").update(raw).digest("hex"),
  sections,
  categories,
  items,
};
writeFileSync(TARGET, `${JSON.stringify(out, null, 1)}\n`);
console.log(
  `${path.relative(root, TARGET)}: ${sections.length} ana kategori, ${categories.length} alt kategori, ${items.length} ürün ` +
    `(${items.filter((i) => i.options.length).length} seçenekli, görsel 0)`,
);
