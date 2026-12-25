/**
 * Product details (ingredients, allergens, product code) and premium labels —
 * the store (migration 0018). Server-only.
 *
 * Where it is kept:
 *   database — Supabase configured: tables `product_details`, `product_tags`,
 *              `product_tag_assignments`, written only through the Merkez RPCs
 *              (service role + environment marker, like every other module);
 *   local    — a developer machine without Supabase: `.data/product-extras.json`
 *              (a real, atomic file save — for local work and design checks;
 *              never used on Vercel);
 *   none     — Vercel without Supabase: nothing is read, every save refuses.
 * Before 0018 is applied the storefront simply has no details or labels
 * (`ready: false`) — never "allergen-free" — and the panel says the
 * migration is missing instead of pretending to save.
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { isLocalProductPreview, localPreviewExtrasFile } from "../local-preview-mode";
import { isSupabaseConfigured, SupabaseRestError, supabaseRest, supabaseRestAll } from "../supabase-server";
import { EMPTY_ALLERGENS, type AllergenInfo, type ProductDetailsFields } from "./allergens";
import type { ProductContent } from "./content";
import { productImageUrl } from "./storage";
import { INITIAL_TAG_NAMES, markOfTag, shownTagName, sortMarks, TAG_MARK_INFO, tagNameKey, type ProductTag, type TagMark } from "./tags";
import { isWorldCountry, type WorldInfo } from "./world-flavours";
import { seedPosition, WORLD_SEED } from "./world-seed";

if (typeof window !== "undefined") {
  throw new Error("catalog/extras.ts must never be imported on the client");
}

/** Who acts: always Merkez (from the session), never a request field. */
export type ExtrasActor = { account: "merkez"; name: string };

export type ExtrasRefusal =
  | "forbidden"
  | "invalid_product"
  | "version_conflict"
  | "code_taken"
  | "invalid_fields"
  | "tag_not_found"
  | "name_taken"
  | "invalid_name"
  /** several labels for one product before migration 0023 */
  | "multi_not_ready"
  /** Dünya Lezzetleri without a country (0028) */
  | "country_required"
  /** one of the three badges deleted or renamed as a label (0028) */
  | "badge_protected"
  /** a badge change only migration 0028 can store (a country, a story line) */
  | "badges_not_ready";

const REFUSALS = new Set<string>([
  "forbidden",
  "invalid_product",
  "version_conflict",
  "code_taken",
  "invalid_fields",
  "tag_not_found",
  "name_taken",
  "invalid_name",
  "country_required",
  "badge_protected",
]);

export class ExtrasRefusedError extends Error {
  constructor(readonly code: ExtrasRefusal) {
    super(`product extras refused: ${code}`);
    this.name = "ExtrasRefusedError";
  }
}

/** Migration 0018 isn't applied to the connected project. */
export class ExtrasNotReadyError extends Error {
  constructor(detail: string) {
    super(`product_details / product_tags missing (0018) — ${detail}`);
    this.name = "ExtrasNotReadyError";
  }
}

/** Nowhere to keep them on this deployment. */
export class ExtrasUnavailableError extends Error {
  constructor() {
    super("product extras: no database on this deployment");
    this.name = "ExtrasUnavailableError";
  }
}

/** What the storefront needs of one product. */
export type StorefrontExtra = {
  /** the product's first ACTIVE label that isn't an icon, if any (a small text mark) */
  label: string | null;
  /** its ACTIVE icon labels (Şefin İmza Lezzeti, Dünya Lezzetleri, Çok Satanlar) */
  marks?: TagMark[];
  /** with the Dünya Lezzetleri badge: its country, story line and place in the collection */
  world?: WorldInfo;
  ingredients: string | null;
  allergens: AllergenInfo;
  /** what the panel's other fields say (0029); left out while none is filled in */
  content?: ProductContent;
};

/** One product's stored extras, as the panel edits them. */
export type ProductExtras = ProductDetailsFields & {
  productId: string;
  /** 0 = no details row yet */
  version: number;
  /** the assigned labels, active or not ([] = etiketsiz) */
  tagIds: string[];
};

export type ExtrasMode = "database" | "local" | "none";

export function extrasMode(): ExtrasMode {
  if (isLocalProductPreview()) return "local"; // the preview's own file, never the database
  if (isSupabaseConfigured()) return "database";
  return process.env.VERCEL ? "none" : "local";
}

/* -------------------------------------------------------------------------- */
/* rows                                                                        */
/* -------------------------------------------------------------------------- */

type DetailsRow = {
  product_id: string;
  product_code: string | null;
  ingredients: string | null;
  allergen_status: "unknown" | "declared";
  allergens_contains: string[];
  allergens_may_contain: string[];
  nuts_contains: string[];
  nuts_may_contain: string[];
  lactose: "contains" | "free" | null;
  allergen_warning: string | null;
  version: number;
};

/** what 0028 stores with the Dünya Lezzetleri badge */
type StoredWorld = { country?: string | null; note?: string | null; position?: number | null };

/** one row per product; `tags` (0023) lists every active label, `tag_name` (0018) the first */
type StorefrontRow = DetailsRow & {
  tag_id: string | null;
  tag_name: string | null;
  tags?: ({ name: string; seed_key: string | null } & StoredWorld)[] | null;
  /** 0029: the panel's other fields that are filled in; photos as object paths */
  content?: StoredContent | null;
};

type StoredContent = Omit<ProductContent, "gallery"> & {
  customContains?: string[];
  customMayContain?: string[];
  gallery?: { path: string; alt?: string; option?: string }[];
};

/** The stored fields as the storefront uses them; the business's own allergens belong to the allergens. */
function contentOf(c: StoredContent | null | undefined): { content?: ProductContent; allergens?: Pick<AllergenInfo, "customContains" | "customMayContain"> } {
  if (!c) return {};
  const { customContains, customMayContain, gallery, ...rest } = c;
  const content: ProductContent = { ...rest, ...(gallery ? { gallery: gallery.map(({ path: p, ...g }) => ({ url: productImageUrl(p), ...g })) } : {}) };
  return {
    ...(Object.keys(content).length > 0 ? { content } : {}),
    ...(customContains || customMayContain ? { allergens: { ...(customContains ? { customContains } : {}), ...(customMayContain ? { customMayContain } : {}) } } : {}),
  };
}

/** a product's active labels -> its text label and its icon marks */
function labelsOf(tags: { name: string; seedKey?: string | null }[]): { label: string | null; marks: TagMark[] } {
  const marks: TagMark[] = [];
  let label: string | null = null;
  for (const t of tags) {
    const m = markOfTag(t);
    if (m) marks.push(m);
    else label ??= t.name;
  }
  return { label, marks: sortMarks(marks) };
}

/**
 * The details of a product's Dünya Lezzetleri badge: the stored ones — or,
 * while the database has no place for them (before 0028), the collection's
 * starting list in the code. Never a guess: an unknown country stays null.
 */
export function worldInfoFrom(productId: string, stored: StoredWorld | undefined): WorldInfo {
  if (stored && "country" in stored) {
    return { country: isWorldCountry(stored.country) ? stored.country : null, note: stored.note ?? null, position: stored.position ?? null };
  }
  const seed = WORLD_SEED[productId];
  return { country: seed?.country ?? null, note: seed?.note ?? null, position: seedPosition(productId) };
}

/** A product's active labels as the storefront reads them. */
function shownLabels(productId: string, tags: { name: string; seedKey?: string | null }[], stored: StoredWorld | undefined) {
  const labels = labelsOf(tags);
  return { ...labels, ...(labels.marks.includes("world") ? { world: worldInfoFrom(productId, stored) } : {}) };
}

const DETAIL_COLUMNS =
  "product_id,product_code,ingredients,allergen_status,allergens_contains,allergens_may_contain,nuts_contains,nuts_may_contain,lactose,allergen_warning,version";

function allergensOf(r: Partial<DetailsRow>): AllergenInfo {
  return {
    status: r.allergen_status === "declared" ? "declared" : "unknown",
    contains: r.allergens_contains ?? [],
    mayContain: r.allergens_may_contain ?? [],
    nutsContain: r.nuts_contains ?? [],
    nutsMayContain: r.nuts_may_contain ?? [],
    lactose: r.lactose ?? null,
    warning: r.allergen_warning ?? null,
  };
}

function detailsPayload(d: ProductDetailsFields) {
  return {
    product_code: d.productCode,
    ingredients: d.ingredients,
    allergen_status: d.allergens.status,
    contains: d.allergens.contains,
    may_contain: d.allergens.mayContain,
    nuts_contains: d.allergens.nutsContain,
    nuts_may_contain: d.allergens.nutsMayContain,
    lactose: d.allergens.lactose,
    warning: d.allergens.warning,
  };
}

export const isMissing = (err: unknown) =>
  err instanceof SupabaseRestError &&
  (err.status === 404 || err.code === "PGRST202" || err.code === "PGRST205" || err.code === "42P01" || err.code === "42883");

export async function db<T>(what: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (isMissing(err)) throw new ExtrasNotReadyError(`${what}: ${(err as Error).message.slice(0, 160)}`);
    if (err instanceof SupabaseRestError && err.dbMessage && REFUSALS.has(err.dbMessage)) throw new ExtrasRefusedError(err.dbMessage as ExtrasRefusal);
    throw err;
  }
}

/* -------------------------------------------------------------------------- */
/* local file (developer machine only)                                         */
/* -------------------------------------------------------------------------- */

type LocalFile = {
  schema: 1;
  details: Record<string, DetailsRow>;
  tags: { id: string; name: string; key: string; active: boolean; sortOrder: number }[];
  /** product -> its labels (an older file: one label id) */
  assignments: Record<string, string | string[]>;
  /** product -> country and story line of its Dünya Lezzetleri badge, once changed here */
  world?: Record<string, WorldInfo>;
};

const assignedIds = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

// a local-only file: never part of the build's file trace
const localPath = () =>
  isLocalProductPreview() ? localPreviewExtrasFile() : process.env.PRODUCT_EXTRAS_FILE || path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "product-extras.json");

/** the starting labels get fixed ids, so a label chosen before the file exists is still found */
const seedTagId = (key: string) => {
  const h = createHash("sha256").update(`product-tag:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};

export async function readLocal(): Promise<LocalFile> {
  try {
    const parsed = JSON.parse(await readFile(/*turbopackIgnore: true*/ localPath(), "utf8")) as LocalFile;
    if (parsed?.schema === 1) return parsed;
  } catch {
    /* no file yet */
  }
  return {
    schema: 1,
    details: {},
    tags: INITIAL_TAG_NAMES.map((name, i) => ({ id: seedTagId(tagNameKey(name)), name, key: tagNameKey(name), active: true, sortOrder: i + 1 })),
    assignments: {},
  };
}

export async function writeLocal(file: LocalFile): Promise<void> {
  const p = localPath();
  await mkdir(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(file, null, 2));
  await rename(tmp, p);
}

/* -------------------------------------------------------------------------- */
/* reading                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Every product's storefront extras (details + its active label). Lenient by
 * design: before 0018 / without a store -> an empty map and `ready: false`.
 */
export async function readStorefrontExtras(): Promise<{ map: Record<string, StorefrontExtra>; ready: boolean }> {
  const mode = extrasMode();
  if (mode === "none") return { map: {}, ready: false };
  const map: Record<string, StorefrontExtra> = {};
  if (mode === "local") {
    const f = await readLocal();
    const active = new Map(f.tags.filter((t) => t.active).map((t) => [t.id, t]));
    for (const id of new Set([...Object.keys(f.details), ...Object.keys(f.assignments)])) {
      const d = f.details[id];
      const tags = assignedIds(f.assignments[id])
        .map((t) => active.get(t))
        .filter((t) => t !== undefined)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      map[id] = { ...shownLabels(id, tags, f.world?.[id]), ingredients: d?.ingredients ?? null, allergens: d ? allergensOf(d) : EMPTY_ALLERGENS };
    }
    return { map, ready: true };
  }
  try {
    // one row per product, every row (paged past the row limit; an incomplete read throws).
    // `*`: the view has `tags` from 0023 on (with the badge's country from 0028 on), only `tag_name` before it; `content` from 0029 on
    const rows = await supabaseRestAll<StorefrontRow>("/product_storefront_extras?select=*", {
      order: "product_id.asc",
      key: (r) => r.product_id,
    });
    for (const r of rows ?? []) {
      const tags = Array.isArray(r.tags) ? r.tags.map((t) => ({ name: t.name, seedKey: t.seed_key })) : r.tag_name ? [{ name: r.tag_name }] : [];
      const world = Array.isArray(r.tags) ? r.tags.find((t) => t.seed_key === TAG_MARK_INFO.world.seedKey) : undefined;
      const more = contentOf(r.content);
      map[r.product_id] = {
        ...shownLabels(r.product_id, tags, world),
        ingredients: r.ingredients ?? null,
        allergens: { ...allergensOf(r), ...more.allergens },
        ...(more.content ? { content: more.content } : {}),
      };
    }
    return { map, ready: true };
  } catch (err) {
    if (isMissing(err)) return { map: {}, ready: false };
    throw err;
  }
}

/** One product's extras for the panel (its label even when inactive). */
export async function readProductExtras(productId: string): Promise<ProductExtras> {
  const mode = extrasMode();
  const empty: ProductExtras = { productId, productCode: null, ingredients: null, allergens: EMPTY_ALLERGENS, version: 0, tagIds: [] };
  if (mode === "none") throw new ExtrasUnavailableError();
  if (mode === "local") {
    const f = await readLocal();
    const d = f.details[productId];
    return { ...(d ? toExtras(d) : empty), tagIds: assignedIds(f.assignments[productId]) };
  }
  const id = encodeURIComponent(productId);
  const [details, assigned] = await db("product_details", () =>
    Promise.all([
      supabaseRest<DetailsRow[]>(`/product_details?select=${DETAIL_COLUMNS}&product_id=eq.${id}`),
      supabaseRest<{ tag_id: string }[]>(`/product_tag_assignments?select=tag_id&product_id=eq.${id}`),
    ]),
  );
  const d = details?.[0];
  return { ...(d ? toExtras(d) : empty), tagIds: (assigned ?? []).map((a) => a.tag_id) };
}

function toExtras(d: DetailsRow): ProductExtras {
  return {
    productId: d.product_id,
    productCode: d.product_code,
    ingredients: d.ingredients,
    allergens: allergensOf(d),
    version: d.version,
    tagIds: [],
  };
}

/** Every stored extras row (the Excel import matches codes and compares against them). */
export async function listAllExtras(): Promise<ProductExtras[]> {
  const mode = extrasMode();
  if (mode === "none") throw new ExtrasUnavailableError();
  if (mode === "local") {
    const f = await readLocal();
    const ids = new Set([...Object.keys(f.details), ...Object.keys(f.assignments)]);
    return [...ids].map((id) => {
      const d = f.details[id];
      const base = d ? toExtras(d) : { productId: id, productCode: null, ingredients: null, allergens: EMPTY_ALLERGENS, version: 0, tagIds: [] };
      return { ...base, tagIds: assignedIds(f.assignments[id]) };
    });
  }
  const [details, assigned] = await db("product_details", () =>
    Promise.all([
      supabaseRestAll<DetailsRow>(`/product_details?select=${DETAIL_COLUMNS}`, { order: "product_id.asc", key: (r) => r.product_id }),
      supabaseRestAll<{ product_id: string; tag_id: string }>("/product_tag_assignments?select=product_id,tag_id", {
        order: "product_id.asc,tag_id.asc",
        key: (r) => `${r.product_id}:${r.tag_id}`,
      }),
    ]),
  );
  const tagsOf = new Map<string, string[]>();
  for (const a of assigned ?? []) tagsOf.set(a.product_id, [...(tagsOf.get(a.product_id) ?? []), a.tag_id]);
  const out = new Map<string, ProductExtras>();
  for (const d of details ?? []) out.set(d.product_id, { ...toExtras(d), tagIds: tagsOf.get(d.product_id) ?? [] });
  for (const [id, tags] of tagsOf) if (!out.has(id)) out.set(id, { productId: id, productCode: null, ingredients: null, allergens: EMPTY_ALLERGENS, version: 0, tagIds: tags });
  return [...out.values()];
}

/* -------------------------------------------------------------------------- */
/* writing                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Saves a product's details and/or labels in one step. `details` left out =
 * details unchanged. Labels, at most one of:
 *   `labelIds` — the text labels only ([] = none); the three badges stay as
 *     they are (they are saved on their own, catalog/badges.ts);
 *   `tagIds`   — every label and badge of the product, [] = etiketsiz (Excel);
 *   neither    — labels unchanged.
 * `expectedVersion` is the details version the panel read (0 = none yet).
 * Before migration 0023 a product keeps one label at most (two or more ->
 * `multi_not_ready`, nothing saved).
 */
export async function saveProductExtras(
  actor: ExtrasActor,
  productId: string,
  input: { expectedVersion: number; details?: ProductDetailsFields; labelIds?: string[]; tagIds?: string[] },
): Promise<ProductExtras> {
  const mode = extrasMode();
  if (mode === "none") throw new ExtrasUnavailableError();
  let tagIds = input.tagIds === undefined ? undefined : [...new Set(input.tagIds)];
  let labelIds: string[] | undefined;
  if (input.labelIds !== undefined) {
    labelIds = [...new Set(input.labelIds)];
    const [all, current] = await Promise.all([listTags(), readProductExtras(productId)]);
    const badgeIds = new Set(all.filter((t) => t.mark).map((t) => t.id));
    if (labelIds.some((id) => badgeIds.has(id))) throw new ExtrasRefusedError("tag_not_found");
    // for a database that doesn't know `label_ids` (before 0028): the same list with the badges it carries now
    tagIds = [...current.tagIds.filter((id) => badgeIds.has(id)), ...labelIds];
  }
  if (mode === "local") return saveLocal(actor, productId, { ...input, tagIds });
  const multi = tagIds !== undefined && (await multiTagsSupported());
  if (tagIds && tagIds.length > 1 && !multi) throw new ExtrasRefusedError("multi_not_ready");
  const tag = tagIds === undefined ? undefined : multi ? { tag_ids: tagIds, ...(labelIds ? { label_ids: labelIds } : {}) } : { tag_id: tagIds[0] ?? null };
  await db("save_product_extras", () =>
    supabaseRest("/rpc/save_product_extras", {
      method: "POST",
      body: JSON.stringify({
        p_payload: {
          actor_account: actor.account,
          actor: actor.name,
          product_id: productId,
          expected_version: input.expectedVersion,
          ...(input.details ? { details: detailsPayload(input.details) } : {}),
          ...(tag ? { tag } : {}),
        },
      }),
    }),
  );
  return readProductExtras(productId);
}

const multiCache = globalThis as unknown as { __fundaTagsMulti?: { at: number; ok: boolean } };

/** Does the connected database keep several labels per product (migration 0023)? Asked once a minute. */
export async function multiTagsSupported(): Promise<boolean> {
  const mode = extrasMode();
  if (mode === "local") return true;
  if (mode === "none") return false;
  const c = multiCache.__fundaTagsMulti;
  if (c && Date.now() - c.at < 60_000) return c.ok;
  let ok = false;
  try {
    ok = (await supabaseRest<boolean>("/rpc/product_tags_multi_supported", { method: "POST", body: "{}" })) === true;
  } catch (err) {
    if (!isMissing(err)) throw err;
  }
  multiCache.__fundaTagsMulti = { at: Date.now(), ok };
  return ok;
}

async function saveLocal(
  actor: ExtrasActor,
  productId: string,
  input: { expectedVersion: number; details?: ProductDetailsFields; tagIds?: string[] },
): Promise<ProductExtras> {
  if (actor.account !== "merkez") throw new ExtrasRefusedError("forbidden");
  if (!/^(p[0-9]{1,3}|n[0-9a-f]{12})$/.test(productId)) throw new ExtrasRefusedError("invalid_product");
  const f = await readLocal();
  if (input.details) {
    const cur = f.details[productId];
    if ((cur?.version ?? 0) !== input.expectedVersion) throw new ExtrasRefusedError("version_conflict");
    const code = input.details.productCode;
    if (code && Object.values(f.details).some((d) => d.product_id !== productId && d.product_code === code)) throw new ExtrasRefusedError("code_taken");
    const p = detailsPayload(input.details);
    f.details[productId] = {
      product_id: productId,
      product_code: p.product_code,
      ingredients: p.ingredients,
      allergen_status: p.allergen_status,
      allergens_contains: p.contains,
      allergens_may_contain: p.may_contain,
      nuts_contains: p.nuts_contains,
      nuts_may_contain: p.nuts_may_contain,
      lactose: p.lactose,
      allergen_warning: p.warning,
      version: (cur?.version ?? 0) + 1,
    };
  }
  if (input.tagIds !== undefined) {
    if (input.tagIds.some((id) => !f.tags.some((t) => t.id === id))) throw new ExtrasRefusedError("tag_not_found");
    if (input.tagIds.length === 0) delete f.assignments[productId];
    else f.assignments[productId] = input.tagIds;
  }
  await writeLocal(f);
  return readProductExtras(productId);
}

/* -------------------------------------------------------------------------- */
/* labels                                                                      */
/* -------------------------------------------------------------------------- */

/** `seed_key` is in the admin view from 0023 on */
type TagRow = { id: string; name: string; is_active: boolean; sort_order: number; product_count: number; seed_key?: string | null };

const tagOfRow = (r: TagRow): ProductTag => {
  const mark = markOfTag({ name: r.name, seedKey: r.seed_key });
  return { id: r.id, name: shownTagName(r.name, mark), active: r.is_active, sortOrder: r.sort_order, productCount: r.product_count, mark };
};

const byOrder = (a: ProductTag, b: ProductTag) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "tr");

/** Every label (active or not) with how many products carry it. */
export async function listTags(): Promise<ProductTag[]> {
  const mode = extrasMode();
  if (mode === "none") throw new ExtrasUnavailableError();
  if (mode === "local") {
    const f = await readLocal();
    const counts = new Map<string, number>();
    for (const v of Object.values(f.assignments)) for (const t of assignedIds(v)) counts.set(t, (counts.get(t) ?? 0) + 1);
    return f.tags
      .map((t) => {
        const mark = markOfTag({ name: t.name });
        return { id: t.id, name: shownTagName(t.name, mark), active: t.active, sortOrder: t.sortOrder, productCount: counts.get(t.id) ?? 0, mark };
      })
      .sort(byOrder);
  }
  const rows = await db("product_tags_admin", () => supabaseRest<TagRow[]>("/product_tags_admin?select=*"));
  return (rows ?? []).map(tagOfRow).sort(byOrder);
}

/** The three badges are switched on or off, never renamed or deleted as a label (0028 refuses it in the database too). */
async function refuseBadge(id: string): Promise<void> {
  if ((await listTags()).some((t) => t.id === id && t.mark)) throw new ExtrasRefusedError("badge_protected");
}

/** Create (no id) or rename / (de)activate a label. */
export async function saveTag(actor: ExtrasActor, input: { id?: string; name?: string; active?: boolean }): Promise<ProductTag> {
  const mode = extrasMode();
  if (mode === "none") throw new ExtrasUnavailableError();
  if (input.name) {
    if (input.id) await refuseBadge(input.id);
    // a label named like a badge ("Çok Satan") would be shown as that badge
    if (markOfTag({ name: input.name })) throw new ExtrasRefusedError("name_taken");
  }
  if (mode === "local") {
    if (actor.account !== "merkez") throw new ExtrasRefusedError("forbidden");
    const f = await readLocal();
    const key = input.name ? tagNameKey(input.name) : null;
    if (key && f.tags.some((t) => t.key === key && t.id !== input.id)) throw new ExtrasRefusedError("name_taken");
    let tag = input.id ? f.tags.find((t) => t.id === input.id) : undefined;
    if (input.id && !tag) throw new ExtrasRefusedError("tag_not_found");
    if (!tag) {
      if (!input.name || !key) throw new ExtrasRefusedError("invalid_name");
      tag = { id: crypto.randomUUID(), name: input.name, key, active: input.active ?? true, sortOrder: Math.max(0, ...f.tags.map((t) => t.sortOrder)) + 1 };
      f.tags.push(tag);
    } else {
      if (input.name && key) Object.assign(tag, { name: input.name, key });
      if (input.active !== undefined) tag.active = input.active;
    }
    await writeLocal(f);
    const count = Object.values(f.assignments).filter((v) => assignedIds(v).includes(tag!.id)).length;
    return { id: tag.id, name: tag.name, active: tag.active, sortOrder: tag.sortOrder, productCount: count, mark: markOfTag({ name: tag.name }) };
  }
  const r = await db("save_product_tag", () =>
    supabaseRest<TagRow>("/rpc/save_product_tag", {
      method: "POST",
      body: JSON.stringify({
        p_payload: {
          actor_account: actor.account,
          actor: actor.name,
          ...(input.id ? { id: input.id } : {}),
          ...(input.name ? { name: input.name, name_key: tagNameKey(input.name) } : {}),
          ...(input.active !== undefined ? { active: input.active } : {}),
        },
      }),
    }),
  );
  return tagOfRow(r);
}

/** Deletes a label and its assignments; products are not touched. Returns how many products lost it. */
export async function deleteTag(actor: ExtrasActor, id: string): Promise<number> {
  const mode = extrasMode();
  if (mode === "none") throw new ExtrasUnavailableError();
  await refuseBadge(id);
  if (mode === "local") {
    if (actor.account !== "merkez") throw new ExtrasRefusedError("forbidden");
    const f = await readLocal();
    if (!f.tags.some((t) => t.id === id)) throw new ExtrasRefusedError("tag_not_found");
    f.tags = f.tags.filter((t) => t.id !== id);
    let n = 0;
    for (const [pid, v] of Object.entries(f.assignments)) {
      const ids = assignedIds(v);
      if (!ids.includes(id)) continue;
      const rest = ids.filter((t) => t !== id);
      if (rest.length > 0) f.assignments[pid] = rest;
      else delete f.assignments[pid];
      n++;
    }
    await writeLocal(f);
    return n;
  }
  const r = await db("delete_product_tag", () =>
    supabaseRest<{ removed_assignments: number }>("/rpc/delete_product_tag", {
      method: "POST",
      body: JSON.stringify({ p_payload: { actor_account: actor.account, actor: actor.name, id } }),
    }),
  );
  return r.removed_assignments;
}

/** Panel wording for a refusal. */
export function extrasRefusalMessage(code: ExtrasRefusal): string {
  switch (code) {
    case "forbidden":
      return "Bu işlem yalnızca Merkez yönetimine açık.";
    case "invalid_product":
      return "Ürün bulunamadı.";
    case "version_conflict":
      return "Bu ürünün bilgileri siz düzenlerken değişmiş. Sayfayı yenileyip tekrar deneyin.";
    case "code_taken":
      return "Bu ürün kodu başka bir üründe kullanılıyor.";
    case "invalid_fields":
      return "Alerjen bilgileri geçersiz; seçimleri kontrol edin.";
    case "tag_not_found":
      return "Etiket bulunamadı (silinmiş olabilir). Listeyi yenileyin.";
    case "name_taken":
      return "Bu adla bir etiket zaten var.";
    case "invalid_name":
      return "Etiket adı geçersiz.";
    case "multi_not_ready":
      return "Bir ürüne birden fazla etiket vermek için veritabanı güncellemesi (migration 0023) gerekiyor. Şimdilik tek etiket seçin.";
    case "country_required":
      return "Dünya Lezzetleri rozeti için ülke seçin.";
    case "badge_protected":
      return "Dünya Lezzetleri, Çok Satanlar ve Şefin İmza Lezzeti rozetleri silinemez ve adları değiştirilemez; yalnızca etkinleştirilip pasifleştirilebilir.";
    case "badges_not_ready":
      return "Bu değişiklik için veritabanı güncellemesi (migration 0028) gerekiyor; ülke ve hikâye bilgisi henüz saklanamıyor. Hiçbir şey kaydedilmedi.";
  }
}
