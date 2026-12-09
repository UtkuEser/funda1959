/**
 * QR menu on a developer machine without the QR menu tables — server-only.
 *
 * Like the branch stock store (inventory/server-init.ts), a JSON file under
 * `.data/` (gitignored) holds the menu when the database can't: Supabase is
 * not configured, or migration 0017 isn't applied to the connected project.
 * It is a real save — written to disk atomically (temp file + rename), kept
 * across restarts — but only on this machine: never used on Vercel
 * (source.ts), not visible in Supabase, and no photos (they live in Storage).
 *
 * The first use fills the file from the menu list in the import file
 * (import-list.ts): the main categories, then the categories under them, all
 * published. The rules are the database functions' (0017): versions, one name
 * per main category / category, a repeated create returns the first row,
 * positions renumbered 10, 20, 30, …
 *
 * A file from before main categories (schema 1, a `section` key per
 * category) is moved to schema 2 once, in place: the main categories are
 * added, every category keeps its id, items, prices and options and gets its
 * main category from the import list; "KAHVALTILAR" and "TATLILAR" take their
 * new names (KAHVALTI TABAKLARI, PASTALAR VE TATLILAR) — as the import does.
 */

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { readImportList } from "./import-list";
import type { QrMenuOption } from "./rules";
import {
  QrMenuRefusedError,
  type Actor,
  type AdminStateRow,
  type CategoryRow,
  type ItemRow,
  type PublicRow,
  type PublicSectionRow,
  type SectionRow,
} from "./store";

if (typeof window !== "undefined") {
  throw new Error("qr-menu/local-store.ts must never be imported on the client");
}

export const LOCAL_FILE = path.join(".data", "qr-menu.json");

type Audit = { client_request_id: string; created_at: string; created_by: string };
type LocalSection = SectionRow & Audit;
type LocalCategory = CategoryRow & Audit;
type LocalItem = ItemRow & Audit;
type LocalData = { schema: 2; sections: LocalSection[]; categories: LocalCategory[]; items: LocalItem[] };
/** the file before main categories */
type LocalDataV1 = { schema: 1; categories: (Omit<LocalCategory, "section_id"> & { section?: string | null })[]; items: LocalItem[] };

const SEED_BY = "Menü aktarımı 2026-12";
/** the two categories the hierarchy renamed (same as the import file) */
const RENAMED = new Map([
  ["kahvaltılar", "KAHVALTI TABAKLARI"],
  ["tatlılar", "PASTALAR VE TATLILAR"],
]); // keys: the old names in Turkish lower case

const file = () => path.join(process.cwd(), LOCAL_FILE);
const now = () => new Date().toISOString();
const low = (s: string) => s.toLocaleLowerCase("tr");
const byOrder = <T extends { sort_order: number; name: string; id: string }>(a: T, b: T) =>
  a.sort_order - b.sort_order || a.name.localeCompare(b.name, "tr") || a.id.localeCompare(b.id);

// one write at a time in this process (HMR keeps the chain on globalThis)
const shared = globalThis as unknown as { __fundaQrLocalChain?: Promise<unknown> };
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = (shared.__fundaQrLocalChain ?? Promise.resolve()).then(fn, fn);
  shared.__fundaQrLocalChain = run.catch(() => undefined);
  return run;
}

function seedSections(list: Awaited<ReturnType<typeof readImportList>>, at: string): LocalSection[] {
  return list.sections.map((s, n) => ({
    id: randomUUID(), slug: s.slug, name: s.name, sort_order: (n + 1) * 10, image_path: null, is_published: true, version: 1,
    client_request_id: `local-seed-s-${s.slug}`, created_at: at, created_by: SEED_BY, updated_at: at, updated_by: SEED_BY,
  }));
}

async function seed(): Promise<LocalData> {
  const list = await readImportList();
  const at = now();
  const by = SEED_BY;
  const data: LocalData = { schema: 2, sections: seedSections(list, at), categories: [], items: [] };
  const sectionId = new Map(data.sections.map((s) => [s.slug, s.id]));
  list.categories.forEach((c, ci) => {
    const id = randomUUID();
    data.categories.push({
      id, name: c.name, sort_order: (ci + 1) * 10, section_id: (c.section && sectionId.get(c.section)) || null, is_published: true, version: 1,
      client_request_id: `local-seed-c${ci + 1}`, created_at: at, created_by: by, updated_at: at, updated_by: by,
    });
    c.items.forEach((i, ii) =>
      data.items.push({
        id: randomUUID(), category_id: id, name: i.name, description: i.description, price: i.price,
        options: i.options, note: i.note, image_path: null, sort_order: (ii + 1) * 10, is_published: true, version: 1,
        client_request_id: `local-seed-c${ci + 1}-i${ii + 1}`, created_at: at, created_by: by, updated_at: at, updated_by: by,
      }),
    );
  });
  return data;
}

/** schema 1 -> 2 (see the top of the file): ids, items, prices, options untouched */
async function upgrade(old: LocalDataV1): Promise<LocalData> {
  const list = await readImportList();
  const at = now();
  const sections = seedSections(list, at);
  const sectionId = new Map(sections.map((s) => [s.slug, s.id]));
  const sectionOf = new Map(list.categories.map((c) => [low(c.name), c.section]));
  const names = new Set(old.categories.map((c) => low(c.name)));
  const categories: LocalCategory[] = old.categories.map(({ section, ...c }) => {
    void section;
    let name = c.name;
    const renamed = RENAMED.get(low(c.name));
    // only the original two, and only when the new name isn't already in use
    if (renamed && !names.has(low(renamed))) name = renamed;
    const slug = sectionOf.get(low(name)) ?? null;
    return { ...c, name, section_id: (slug && sectionId.get(slug)) || null };
  });
  return { schema: 2, sections, categories, items: old.items };
}

async function load(): Promise<LocalData> {
  try {
    const raw = JSON.parse(await readFile(file(), "utf8")) as LocalData | LocalDataV1;
    if (!raw || !Array.isArray(raw.categories) || !Array.isArray(raw.items)) throw new Error(`${LOCAL_FILE} is not a QR menu file`);
    if (raw.schema === 1) {
      const data = await upgrade(raw);
      await save(data);
      return data;
    }
    if (raw.schema !== 2 || !Array.isArray(raw.sections)) throw new Error(`${LOCAL_FILE} is not a QR menu file`);
    return raw;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    const data = await seed();
    await save(data);
    return data;
  }
}

async function save(data: LocalData): Promise<void> {
  await mkdir(path.dirname(file()), { recursive: true });
  const tmp = `${file()}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 1));
  await rename(tmp, file()); // atomic: the file is either the old or the new version
}

function state(data: LocalData): AdminStateRow {
  const strip = <T extends { client_request_id: string; created_at: string; created_by: string }>({ client_request_id, created_at, created_by, ...rest }: T) => {
    void client_request_id; void created_at; void created_by;
    return rest;
  };
  return {
    sections: [...data.sections].sort(byOrder).map(strip),
    categories: [...data.categories].sort(byOrder).map(strip),
    items: [...data.items].sort(byOrder).map(strip),
  };
}

/** one item at a 1-based position in its category (null = keep / last when it just moved); renumbers, versions unchanged */
function placeItem(data: LocalData, itemId: string, position: number | null, append: boolean) {
  const item = data.items.find((i) => i.id === itemId);
  if (!item) return;
  const inCategory = data.items.filter((i) => i.category_id === item.category_id).sort(byOrder);
  let ordered: LocalItem[];
  if (position === null && !append) {
    ordered = inCategory;
  } else {
    const others = inCategory.filter((i) => i.id !== itemId);
    const at = Math.min(Math.max(position ?? others.length + 1, 1), others.length + 1);
    ordered = [...others.slice(0, at - 1), item, ...others.slice(at - 1)];
  }
  ordered.forEach((i, n) => (i.sort_order = (n + 1) * 10));
}

function renumberCategory(data: LocalData, categoryId: string) {
  data.items
    .filter((i) => i.category_id === categoryId)
    .sort(byOrder)
    .forEach((i, n) => (i.sort_order = (n + 1) * 10));
}

/* -------------------------------------------------------------------------- */
/* The same operations as `qrMenuStore` (store.ts), with the same answers.    */
/* -------------------------------------------------------------------------- */

export const localQrMenuStore = {
  async adminState(): Promise<AdminStateRow> {
    return state(await exclusive(load));
  },

  async publicSections(): Promise<PublicSectionRow[]> {
    const data = await exclusive(load);
    return data.sections
      .filter((s) => s.is_published)
      .sort(byOrder)
      .map((s) => ({ id: s.id, slug: s.slug, name: s.name, sort_order: s.sort_order, image_path: s.image_path }));
  },

  async publicRows(): Promise<PublicRow[]> {
    const data = await exclusive(load);
    const shown = new Set(data.sections.filter((s) => s.is_published).map((s) => s.id));
    // the view's rule: a hidden main category hides its categories
    const cats = data.categories.filter((c) => c.is_published && (c.section_id === null || shown.has(c.section_id))).sort(byOrder);
    return cats.flatMap((c) =>
      data.items
        .filter((i) => i.category_id === c.id && i.is_published)
        .sort(byOrder)
        .map((i) => ({
          category_id: c.id, category_name: c.name, category_sort: c.sort_order, category_section_id: c.section_id, id: i.id, name: i.name,
          description: i.description, price: i.price, options: i.options, note: i.note, image_path: i.image_path, sort_order: i.sort_order,
        })),
    );
  },

  async saveSection(input: {
    actor: Actor;
    clientRequestId: string | null;
    id: string | null;
    expectedVersion: number | null;
    name: string;
    slug: string;
    isPublished: boolean;
    image: "keep" | "set" | "remove";
    imagePath: string | null;
  }): Promise<{ saved_id: string; duplicate: boolean; previous_image_path: string | null; state: AdminStateRow }> {
    return exclusive(async () => {
      // photos live in Storage: none on this machine-only store (admin.ts refuses them first)
      if (input.image === "set") throw new QrMenuRefusedError("invalid_fields");
      const data = await load();
      const taken = (exceptId: string | null) => data.sections.some((s) => low(s.name) === low(input.name) && s.id !== exceptId);
      if (!input.id) {
        if (!input.clientRequestId) throw new QrMenuRefusedError("invalid_request_id");
        const earlier = data.sections.find((s) => s.client_request_id === input.clientRequestId);
        if (earlier) return { saved_id: earlier.id, duplicate: true, previous_image_path: null, state: state(data) };
        if (!input.slug) throw new QrMenuRefusedError("invalid_fields");
        if (taken(null) || data.sections.some((s) => s.slug === input.slug)) throw new QrMenuRefusedError("name_taken");
        const at = now();
        const row: LocalSection = {
          id: randomUUID(), slug: input.slug, name: input.name, sort_order: Math.max(0, ...data.sections.map((s) => s.sort_order)) + 10,
          image_path: null, is_published: input.isPublished, version: 1, client_request_id: input.clientRequestId,
          created_at: at, created_by: input.actor.name, updated_at: at, updated_by: input.actor.name,
        };
        data.sections.push(row);
        await save(data);
        return { saved_id: row.id, duplicate: false, previous_image_path: null, state: state(data) };
      }
      const row = data.sections.find((s) => s.id === input.id);
      if (!row) throw new QrMenuRefusedError("not_found");
      if (row.version !== input.expectedVersion) throw new QrMenuRefusedError("version_conflict");
      if (taken(row.id)) throw new QrMenuRefusedError("name_taken");
      const previous = input.image === "remove" ? row.image_path : null;
      Object.assign(row, {
        name: input.name, is_published: input.isPublished, image_path: input.image === "remove" ? null : row.image_path,
        version: row.version + 1, updated_at: now(), updated_by: input.actor.name,
      });
      await save(data);
      return { saved_id: row.id, duplicate: false, previous_image_path: previous, state: state(data) };
    });
  },

  async saveCategory(input: {
    actor: Actor;
    clientRequestId: string | null;
    id: string | null;
    expectedVersion: number | null;
    name: string;
    isPublished: boolean;
    sectionId?: string | null;
  }): Promise<{ saved_id: string; duplicate: boolean; state: AdminStateRow }> {
    return exclusive(async () => {
      const data = await load();
      if (input.sectionId && !data.sections.some((s) => s.id === input.sectionId)) throw new QrMenuRefusedError("section_not_found");
      const taken = (exceptId: string | null) => data.categories.some((c) => low(c.name) === low(input.name) && c.id !== exceptId);
      if (!input.id) {
        if (!input.clientRequestId) throw new QrMenuRefusedError("invalid_request_id");
        const earlier = data.categories.find((c) => c.client_request_id === input.clientRequestId);
        if (earlier) return { saved_id: earlier.id, duplicate: true, state: state(data) };
        if (taken(null)) throw new QrMenuRefusedError("name_taken");
        const at = now();
        const row: LocalCategory = {
          id: randomUUID(), name: input.name, sort_order: Math.max(0, ...data.categories.map((c) => c.sort_order)) + 10,
          section_id: input.sectionId ?? null, is_published: input.isPublished, version: 1, client_request_id: input.clientRequestId,
          created_at: at, created_by: input.actor.name, updated_at: at, updated_by: input.actor.name,
        };
        data.categories.push(row);
        await save(data);
        return { saved_id: row.id, duplicate: false, state: state(data) };
      }
      const row = data.categories.find((c) => c.id === input.id);
      if (!row) throw new QrMenuRefusedError("not_found");
      if (row.version !== input.expectedVersion) throw new QrMenuRefusedError("version_conflict");
      if (taken(row.id)) throw new QrMenuRefusedError("name_taken");
      Object.assign(row, {
        name: input.name, is_published: input.isPublished,
        ...(input.sectionId !== undefined ? { section_id: input.sectionId } : {}),
        version: row.version + 1, updated_at: now(), updated_by: input.actor.name,
      });
      await save(data);
      return { saved_id: row.id, duplicate: false, state: state(data) };
    });
  },

  async saveItem(input: {
    actor: Actor;
    clientRequestId: string | null;
    id: string | null;
    expectedVersion: number | null;
    categoryId: string;
    name: string;
    description: string | null;
    price: number;
    isPublished: boolean;
    position: number | null;
    options?: QrMenuOption[];
    image: "keep" | "set" | "remove";
    imagePath: string | null;
  }): Promise<{ saved_id: string; duplicate: boolean; previous_image_path: string | null; state: AdminStateRow }> {
    return exclusive(async () => {
      // photos live in Storage: none on this machine-only store (admin.ts refuses them first)
      if (input.image === "set") throw new QrMenuRefusedError("invalid_fields");
      const data = await load();
      if (!data.categories.some((c) => c.id === input.categoryId)) throw new QrMenuRefusedError("category_not_found");
      const at = now();
      if (!input.id) {
        if (!input.clientRequestId) throw new QrMenuRefusedError("invalid_request_id");
        const earlier = data.items.find((i) => i.client_request_id === input.clientRequestId);
        if (earlier) return { saved_id: earlier.id, duplicate: true, previous_image_path: null, state: state(data) };
        const row: LocalItem = {
          id: randomUUID(), category_id: input.categoryId, name: input.name, description: input.description, price: input.price,
          options: input.options ?? [], note: null, image_path: null,
          sort_order: Math.max(0, ...data.items.filter((i) => i.category_id === input.categoryId).map((i) => i.sort_order)) + 10,
          is_published: input.isPublished, version: 1, client_request_id: input.clientRequestId,
          created_at: at, created_by: input.actor.name, updated_at: at, updated_by: input.actor.name,
        };
        data.items.push(row);
        placeItem(data, row.id, input.position, false);
        await save(data);
        return { saved_id: row.id, duplicate: false, previous_image_path: null, state: state(data) };
      }
      const row = data.items.find((i) => i.id === input.id);
      if (!row) throw new QrMenuRefusedError("not_found");
      if (row.version !== input.expectedVersion) throw new QrMenuRefusedError("version_conflict");
      const fromCategory = row.category_id;
      const previous = input.image === "remove" ? row.image_path : null;
      // options change only when sent (the database function's rule); the note is not edited in the panel
      Object.assign(row, {
        ...(input.options ? { options: input.options } : {}),
        category_id: input.categoryId, name: input.name, description: input.description, price: input.price,
        image_path: input.image === "remove" ? null : row.image_path, is_published: input.isPublished,
        version: row.version + 1, updated_at: at, updated_by: input.actor.name,
      });
      placeItem(data, row.id, input.position, fromCategory !== input.categoryId);
      if (fromCategory !== input.categoryId) renumberCategory(data, fromCategory);
      await save(data);
      return { saved_id: row.id, duplicate: false, previous_image_path: previous, state: state(data) };
    });
  },

  async reorder(input: { actor: Actor; kind: "sections" | "categories" | "items"; categoryId: string | null; ids: string[] }): Promise<{ state: AdminStateRow }> {
    return exclusive(async () => {
      const data = await load();
      const same = (current: string[]) => current.length === input.ids.length && [...current].sort().join() === [...input.ids].sort().join();
      if (new Set(input.ids).size !== input.ids.length) throw new QrMenuRefusedError("invalid_fields");
      if (input.kind === "sections") {
        if (!same(data.sections.map((s) => s.id))) throw new QrMenuRefusedError("order_conflict");
        input.ids.forEach((id, n) => {
          const s = data.sections.find((x) => x.id === id);
          if (s) s.sort_order = (n + 1) * 10;
        });
      } else if (input.kind === "categories") {
        if (!same(data.categories.map((c) => c.id))) throw new QrMenuRefusedError("order_conflict");
        input.ids.forEach((id, n) => {
          const c = data.categories.find((x) => x.id === id);
          if (c) c.sort_order = (n + 1) * 10;
        });
      } else {
        if (!input.categoryId || !data.categories.some((c) => c.id === input.categoryId)) throw new QrMenuRefusedError("category_not_found");
        if (!same(data.items.filter((i) => i.category_id === input.categoryId).map((i) => i.id))) throw new QrMenuRefusedError("order_conflict");
        input.ids.forEach((id, n) => {
          const i = data.items.find((x) => x.id === id);
          if (i) i.sort_order = (n + 1) * 10;
        });
      }
      await save(data);
      return { state: state(data) };
    });
  },
};
