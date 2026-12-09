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
 * (import-list.ts), categories published. The rules are the database
 * functions' (0017): versions, one name per category, a repeated create
 * returns the first row, positions renumbered 10, 20, 30, …
 */

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { readImportList } from "./import-list";
import type { QrMenuOption } from "./rules";
import { QrMenuRefusedError, type Actor, type AdminStateRow, type CategoryRow, type ItemRow, type PublicRow } from "./store";

if (typeof window !== "undefined") {
  throw new Error("qr-menu/local-store.ts must never be imported on the client");
}

export const LOCAL_FILE = path.join(".data", "qr-menu.json");

type LocalCategory = CategoryRow & { client_request_id: string; created_at: string; created_by: string };
type LocalItem = ItemRow & { client_request_id: string; created_at: string; created_by: string };
type LocalData = { schema: 1; categories: LocalCategory[]; items: LocalItem[] };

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

async function seed(): Promise<LocalData> {
  const list = await readImportList();
  const at = now();
  const by = "Menü aktarımı 2026-12";
  const data: LocalData = { schema: 1, categories: [], items: [] };
  list.forEach((c, ci) => {
    const id = randomUUID();
    data.categories.push({
      id, name: c.name, sort_order: (ci + 1) * 10, is_published: true, version: 1,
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

async function load(): Promise<LocalData> {
  try {
    const data = JSON.parse(await readFile(file(), "utf8")) as LocalData;
    if (data?.schema !== 1 || !Array.isArray(data.categories) || !Array.isArray(data.items)) {
      throw new Error(`${LOCAL_FILE} is not a QR menu file`);
    }
    return data;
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

  async publicRows(): Promise<PublicRow[]> {
    const data = await exclusive(load);
    const cats = data.categories.filter((c) => c.is_published).sort(byOrder);
    return cats.flatMap((c) =>
      data.items
        .filter((i) => i.category_id === c.id && i.is_published)
        .sort(byOrder)
        .map((i) => ({
          category_id: c.id, category_name: c.name, category_sort: c.sort_order, id: i.id, name: i.name,
          description: i.description, price: i.price, options: i.options, note: i.note, image_path: i.image_path, sort_order: i.sort_order,
        })),
    );
  },

  async saveCategory(input: {
    actor: Actor;
    clientRequestId: string | null;
    id: string | null;
    expectedVersion: number | null;
    name: string;
    isPublished: boolean;
  }): Promise<{ saved_id: string; duplicate: boolean; state: AdminStateRow }> {
    return exclusive(async () => {
      const data = await load();
      const taken = (exceptId: string | null) => data.categories.some((c) => low(c.name) === low(input.name) && c.id !== exceptId);
      if (!input.id) {
        if (!input.clientRequestId) throw new QrMenuRefusedError("invalid_request_id");
        const earlier = data.categories.find((c) => c.client_request_id === input.clientRequestId);
        if (earlier) return { saved_id: earlier.id, duplicate: true, state: state(data) };
        if (taken(null)) throw new QrMenuRefusedError("name_taken");
        const at = now();
        const row: LocalCategory = {
          id: randomUUID(), name: input.name, sort_order: Math.max(0, ...data.categories.map((c) => c.sort_order)) + 10,
          is_published: input.isPublished, version: 1, client_request_id: input.clientRequestId,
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
      Object.assign(row, { name: input.name, is_published: input.isPublished, version: row.version + 1, updated_at: now(), updated_by: input.actor.name });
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

  async reorder(input: { actor: Actor; kind: "categories" | "items"; categoryId: string | null; ids: string[] }): Promise<{ state: AdminStateRow }> {
    return exclusive(async () => {
      const data = await load();
      const same = (current: string[]) => current.length === input.ids.length && [...current].sort().join() === [...input.ids].sort().join();
      if (new Set(input.ids).size !== input.ids.length) throw new QrMenuRefusedError("invalid_fields");
      if (input.kind === "categories") {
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
