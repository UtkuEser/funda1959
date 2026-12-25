/**
 * The product editor — the server side ("Ürün Ekle", "Düzenle", migration
 * 0029). Server-only; every function checks the session itself (Merkez, and a
 * deployment that manages products), whoever calls it.
 *
 * A save carries only the fields that were changed, each with the value the
 * screen showed (`from`): a field somebody else changed in between is refused
 * by name and nothing is stored, so no edit is lost without being seen. All
 * fields of one save are stored together or not at all.
 *
 * Before 0029 the same screen works with what the database already has: the
 * fields of that time go through their own functions one after the other
 * (`saveInSteps`), and a field that has no place yet is refused up front.
 */

import type { AdminScope } from "../admin/access";
import { listCampaignSelections } from "../campaigns/products-server";
import { supabaseRest } from "../supabase-server";
import { actorOf, getProduct, ProductValidationError, saveProduct, setProductPublished } from "./admin";
import { readProductBadges, saveProductBadges, type BadgeChanges, type ProductBadges } from "./badges";
import {
  checkEditorChanges,
  NEW_PRODUCT,
  needsUpdate,
  sameValue,
  sizesOf,
  type EditorBadges,
  type EditorField,
  type EditorFields,
  type EditorState,
  type EditorSupport,
} from "./editor-fields";
import { changeLine, optionName, type ChangeLine, type EditorNames } from "./editor-words";
import { listTags, readProductExtras, saveProductExtras, type ProductExtras } from "./extras";
import { productSlug } from "./rules";
import { invalidateCatalog } from "./server";
import { productImageUrl } from "./storage";
import { ProductNotReadyError, ProductRefusedError, productStore, type Actor, type EditorRow } from "./store";
import type { AdminProduct } from "./types";

if (typeof window !== "undefined") {
  throw new Error("catalog/editor.ts must never be imported on the client");
}

const FULL: EditorSupport = { full: true, campaigns: true, country: true };

export const NEEDS_UPDATE =
  "Değiştirdiğiniz alanlardan bazıları için veritabanı güncellemesi (migration 0029) gerekiyor. Hiçbir şey kaydedilmedi.";

/** The save stopped: why, and the product as it is stored now (the screen keeps what was typed on top of it). */
export class EditorSaveError extends Error {
  constructor(
    readonly reason: unknown,
    readonly state: EditorState | null,
  ) {
    super(`product editor: ${(reason as Error)?.message ?? reason}`);
    this.name = "EditorSaveError";
  }
}

const isProductId = (v: unknown): v is string => typeof v === "string" && /^n[0-9a-f]{12}$/.test(v);

const toState = (r: EditorRow): EditorState => ({
  fields: r.fields,
  meta: { ...r.meta, images: Object.fromEntries(Object.entries(r.meta.images).map(([id, path]) => [id, productImageUrl(path)])) },
});

/* -------------------------------------------------------------------------- */
/* before 0029                                                                 */
/* -------------------------------------------------------------------------- */

/** what a save in steps was made from */
type Parts = { product: AdminProduct; extras: ProductExtras; badges: ProductBadges };
type Read = { state: EditorState; support: EditorSupport; parts?: Parts };

/** The same state put together from the product, its details, labels and badges. */
async function assemble(scope: AdminScope, id: string): Promise<Read | null> {
  const product = await getProduct(scope, id);
  if (!product) return null;
  const [extras, { badges, full: country }, tags, campaigns] = await Promise.all([readProductExtras(id), readProductBadges(id), listTags(), listCampaignSelections()]);
  const isBadge = new Set(tags.filter((t) => t.mark).map((t) => t.id));
  const fields: EditorFields = {
    ...NEW_PRODUCT,
    name: product.name,
    categorySlug: product.categorySlug,
    shortDescription: product.shortDescription,
    published: product.status === "published",
    isNew: product.isNew,
    isGift: product.isGift,
    productCode: extras.productCode,
    ingredients: extras.ingredients,
    allergens: { ...extras.allergens, customContains: [], customMayContain: [] },
    allergenNote: product.allergens,
    options: product.sizes.map((s) => ({ key: s.key, label: s.label ?? null, price: s.price, on: true })),
    imageId: product.imageId,
    labelIds: extras.tagIds.filter((t) => !isBadge.has(t)).sort(),
    badges: { chef: badges.chef, bestseller: badges.bestseller, world: badges.world },
    campaignIds: Object.keys(campaigns.byCampaign).filter((c) => campaigns.byCampaign[c].includes(id)).sort(),
    cakeMessage: product.cakeMessage,
    branchStock: product.branchStock,
  };
  const { slug, slugLocked, status, createdAt, createdBy, updatedAt, updatedBy, publishedAt, imageId, imageUrl } = product;
  return {
    state: { fields, meta: { id, slug, slugLocked, status, createdAt, createdBy, updatedAt, updatedBy, publishedAt, images: imageId && imageUrl ? { [imageId]: imageUrl } : {} } },
    support: { full: false, campaigns: campaigns.ready, country },
    parts: { product, extras, badges },
  };
}

/** Only the badges that change; the story line only when it does (before 0028 it can't be stored). */
function badgeChanges(from: EditorBadges, to: EditorBadges): BadgeChanges {
  const { world } = to;
  return {
    ...(to.chef !== from.chef ? { chef: to.chef } : {}),
    ...(to.bestseller !== from.bestseller ? { bestseller: to.bestseller } : {}),
    ...(sameValue(world, from.world) ? {} : { world: world?.country ? { country: world.country, ...(world.note !== (from.world?.note ?? null) ? { note: world.note } : {}) } : null }),
  };
}

async function saveInSteps(scope: AdminScope, actor: Actor, current: Read | null, clientRequestId: string, to: Partial<EditorFields>): Promise<{ id: string; duplicate: boolean }> {
  const next = { ...(current?.state.fields ?? NEW_PRODUCT), ...to };
  const has = (...keys: EditorField[]) => keys.some((k) => k in to);
  let id = current?.state.meta.id ?? null;
  try {
    if (!id || has("name", "categorySlug", "shortDescription", "imageId", "options", "branchStock", "allergenNote", "cakeMessage", "isNew", "isGift")) {
      const saved = await saveProduct(scope, {
        ...(current?.parts ? { id, expectedVersion: current.parts.product.version } : { clientRequestId }),
        fields: { ...next, sizes: sizesOf(next.options), allergens: next.allergenNote, isBestSeller: current?.parts?.product.isBestSeller ?? false },
      });
      id = saved.product.id;
      if (saved.duplicate) return { id, duplicate: true };
    }
    const details = has("productCode", "ingredients", "allergens");
    if (details || has("labelIds")) {
      await saveProductExtras(actor, id, {
        expectedVersion: current?.parts?.extras.version ?? 0,
        ...(details ? { details: { productCode: next.productCode, ingredients: next.ingredients, allergens: next.allergens } } : {}),
        ...(to.labelIds ? { labelIds: to.labelIds } : {}),
      });
    }
    if (to.badges) {
      const before = current?.parts?.badges ?? (await readProductBadges(id)).badges;
      await saveProductBadges(actor, id, before.stamp, badgeChanges(before, to.badges));
    }
    if (to.published !== undefined) await setProductPublished(scope, { productId: id, published: to.published });
    return { id, duplicate: false };
  } catch (reason) {
    // the steps before this one are stored: the screen goes on from what is there now
    throw id ? new EditorSaveError(reason, (await readEditor(scope, id).catch(() => null))?.state ?? null) : reason;
  }
}

/* -------------------------------------------------------------------------- */
/* reading and saving                                                          */
/* -------------------------------------------------------------------------- */

/** One product with everything the panel can change, and what this database can store. Null: no such product. */
export async function readEditor(scope: AdminScope, id: string): Promise<Read | null> {
  actorOf(scope);
  if (!isProductId(id)) return null;
  try {
    const row = await productStore.editorState(id);
    return row && { state: toState(row), support: FULL };
  } catch (err) {
    if (!(err instanceof ProductNotReadyError)) throw err;
    return assemble(scope, id);
  }
}

/** What the database can store, for a product that doesn't exist yet. */
export async function editorSupport(scope: AdminScope): Promise<EditorSupport> {
  actorOf(scope);
  try {
    // no product has this id: only whether the function is there matters
    await productStore.editorState("n000000000000");
    return FULL;
  } catch (err) {
    if (!(err instanceof ProductNotReadyError)) throw err;
    // is there a product table at all? (else the caller says so)
    await getProduct(scope, "n000000000000");
    return { full: false, campaigns: (await listCampaignSelections()).ready, country: (await readProductBadges("n000000000000")).full };
  }
}

const recordOf = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * Saves the changed fields: `to` = their new values, `from` = the ones the
 * screen showed. Without an `id` a new product is made — once, however often
 * the same `clientRequestId` is sent (`duplicate`: it was there already and
 * nothing was written). A field that has the new value already is no change.
 */
export async function saveEditor(scope: AdminScope, input: { id?: unknown; clientRequestId?: unknown; from?: unknown; to?: unknown }): Promise<{ state: EditorState; duplicate: boolean }> {
  const actor = actorOf(scope);
  const from = recordOf(input.from);
  const isNew = input.id === undefined || input.id === null;
  const clientRequestId = typeof input.clientRequestId === "string" ? input.clientRequestId.trim() : "";
  if (isNew && (clientRequestId.length < 8 || clientRequestId.length > 80)) throw new ProductRefusedError("invalid_request_id");
  const current = isProductId(input.id) ? await readEditor(scope, input.id) : null;
  if (!isNew && !current) throw new ProductRefusedError("not_found");

  const checked = checkEditorChanges(current?.state.fields ?? NEW_PRODUCT, { ...(isNew ? { name: "" } : {}), ...recordOf(input.to) });
  if (!checked.ok) throw new ProductValidationError(checked.errors);
  const { to } = checked;
  // stored already: only spaces were typed, or an earlier try had arrived after all
  if (current) for (const k of Object.keys(to) as EditorField[]) if (sameValue(to[k], current.state.fields[k])) delete to[k];
  const keys = Object.keys(to) as EditorField[];
  if (keys.length === 0) {
    if (current) return { state: current.state, duplicate: false };
    throw new ProductValidationError({ form: "Kaydedilecek bir değişiklik yok." });
  }
  if (current) {
    const taken = keys.find((k) => !sameValue(current.state.fields[k], from[k]));
    if (taken) throw new EditorSaveError(new ProductRefusedError("version_conflict", taken), current.state);
  }

  const inSteps = async () => {
    if (needsUpdate(to)) throw new ProductValidationError({ form: NEEDS_UPDATE });
    const { id, duplicate } = await saveInSteps(scope, actor, current, clientRequestId, to);
    invalidateCatalog();
    const after = await readEditor(scope, id);
    if (!after) throw new Error("the saved product could not be read back");
    return { state: after.state, duplicate };
  };
  if (current && !current.support.full) return inSteps();
  try {
    const saved = await productStore.saveEditor({
      actor,
      id: current?.state.meta.id ?? null,
      clientRequestId: current ? null : clientRequestId,
      slugs: to.name ? [productSlug(to.name)] : [],
      from,
      to,
    });
    invalidateCatalog();
    return { state: toState(saved), duplicate: saved.duplicate };
  } catch (err) {
    if (!current && err instanceof ProductNotReadyError) return inSteps();
    if (current && err instanceof ProductRefusedError) {
      // changed between the read above and the save
      if (err.code === "version_conflict") throw new EditorSaveError(err, (await readEditor(scope, current.state.meta.id))?.state ?? null);
      // the product is there, so it is a campaign that was deleted meanwhile
      if (err.code === "not_found") throw new ProductValidationError({ campaignIds: "Seçilen kampanyalardan biri artık yok; sayfayı yenileyin." });
    }
    throw err;
  }
}

/* -------------------------------------------------------------------------- */
/* "Değişiklik Geçmişi"                                                        */
/* -------------------------------------------------------------------------- */

export type ChangeEntry = ChangeLine & { id: number; by: string; at: string };

const PAGE = 50;

/** Who changed what, newest first; null: the database keeps no log yet (0029). */
export async function readChanges(scope: AdminScope, id: string, beforeId: number | null, branches: Record<string, string>): Promise<{ entries: ChangeEntry[]; more: boolean } | null> {
  actorOf(scope);
  if (!isProductId(id)) throw new ProductRefusedError("not_found");
  try {
    const rows = await productStore.changeLog(id, { beforeId, limit: PAGE + 1 });
    const has = (field: string) => rows.some((r) => r.field === field);
    const [campaigns, product] = await Promise.all([
      has("campaigns") ? supabaseRest<{ id: string; title: string }[]>("/campaigns?select=id,title") : [],
      has("default_option") ? productStore.editorState(id) : null,
    ]);
    const names: EditorNames = {
      labels: {},
      campaigns: Object.fromEntries(campaigns.map((c) => [c.id, c.title])),
      branches,
      options: Object.fromEntries((product?.fields.options ?? []).map((o) => [o.key, optionName(o)])),
    };
    return {
      entries: rows.slice(0, PAGE).map((r) => ({ id: r.id, by: r.changed_by, at: r.changed_at, ...changeLine(r.field, r.old_value, r.new_value, names) })),
      more: rows.length > PAGE,
    };
  } catch (err) {
    if (err instanceof ProductNotReadyError) return null;
    throw err;
  }
}
