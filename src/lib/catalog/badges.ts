/**
 * The three badges of one product, managed by Merkez ("Ürün Rozetleri"):
 * Dünya Lezzetleri with its country and story line, Çok Satanlar, Şefin
 * Seçimi. Server-only.
 *
 * Kept in `product_tag_assignments` and written through save_product_badges
 * (migration 0028): only the badges named in the change, only on top of what
 * the panel showed (`stamp`), nothing else of the product. The storefront
 * reads them with the whole catalog (`readStorefrontExtras`) — no read per
 * product there.
 *
 * Before 0028 the badges can still be switched through save_product_extras;
 * a country or a story line has nowhere to go, so such a change is refused
 * (`badges_not_ready`) instead of being half saved.
 */

import { createHash } from "node:crypto";
import { supabaseRest } from "../supabase-server";
import {
  db,
  ExtrasNotReadyError,
  ExtrasRefusedError,
  extrasMode,
  ExtrasUnavailableError,
  listTags,
  readLocal,
  readProductExtras,
  saveProductExtras,
  worldInfoFrom,
  writeLocal,
  type ExtrasActor,
} from "./extras";
import { productStore } from "./store";
import type { TagMark } from "./tags";
import { isWorldCountry, type WorldCountry } from "./world-flavours";

if (typeof window !== "undefined") {
  throw new Error("catalog/badges.ts must never be imported on the client");
}

export type ProductBadges = {
  chef: boolean;
  /** the badge, or the older "Çok Satan" flag on the product: the shop shows both the same way */
  bestseller: boolean;
  /** null: not in the collection; `country` null: a badge from before countries were stored with it */
  world: { country: WorldCountry | null; note: string | null } | null;
  /** changes whenever one of them does; a save names the one it was made from */
  stamp: string;
  /** the product's own version (the product form's), null for a product in the code */
  productVersion: number | null;
};

/** A key left out is not changed; `note` left out keeps the story line. */
export type BadgeChanges = {
  chef?: boolean;
  bestseller?: boolean;
  world?: { country: WorldCountry; note?: string | null } | null;
};

type BadgeRow = {
  chef: boolean;
  bestseller: boolean;
  world: { country: string | null; note: string | null } | null;
  stamp: string;
  product_version: number | null;
};

const fromRow = (r: BadgeRow): ProductBadges => ({
  chef: r.chef,
  bestseller: r.bestseller,
  world: r.world ? { country: isWorldCountry(r.world.country) ? r.world.country : null, note: r.world.note } : null,
  stamp: r.stamp,
  productVersion: r.product_version,
});

/** 0028's function — or null when the database doesn't have it yet. */
async function rpc(name: "product_badges" | "save_product_badges", body: Record<string, unknown>): Promise<ProductBadges | null> {
  try {
    return fromRow(await db(name, () => supabaseRest<BadgeRow>(`/rpc/${name}`, { method: "POST", body: JSON.stringify(body) })));
  } catch (err) {
    if (err instanceof ExtrasNotReadyError) return null;
    throw err;
  }
}

/** The badges put together from the labels (before 0028, or the local file). */
async function assembled(productId: string): Promise<{ badges: ProductBadges; tagIds: string[]; markIds: Map<TagMark, string>; oldFlag: boolean }> {
  const local = extrasMode() === "local";
  const [tags, extras, rows, file] = await Promise.all([
    listTags(),
    readProductExtras(productId),
    productId.startsWith("n") ? productStore.listAll(productId) : [],
    local ? readLocal() : null,
  ]);
  const markIds = new Map(tags.flatMap((t) => (t.mark ? [[t.mark, t.id] as const] : [])));
  const has = (m: TagMark) => extras.tagIds.includes(markIds.get(m) ?? "");
  const product = rows[0];
  const oldFlag = Boolean(product?.is_best_seller);
  const info = has("world") ? worldInfoFrom(productId, file?.world?.[productId]) : null;
  const state = { chef: has("chef"), bestseller: has("bestseller") || oldFlag, world: info ? { country: info.country, note: info.note } : null };
  return {
    badges: { ...state, stamp: createHash("sha256").update(JSON.stringify(state)).digest("hex").slice(0, 32), productVersion: product?.version ?? null },
    tagIds: extras.tagIds,
    markIds,
    oldFlag,
  };
}

/** One product's badges for the panel. `full` false: 0028 isn't in, so a country can't be stored yet. */
export async function readProductBadges(productId: string): Promise<{ badges: ProductBadges; full: boolean }> {
  const mode = extrasMode();
  if (mode === "none") throw new ExtrasUnavailableError();
  const stored = mode === "database" ? await rpc("product_badges", { p_id: productId }) : null;
  return stored ? { badges: stored, full: true } : { badges: (await assembled(productId)).badges, full: mode === "local" };
}

/** Saves the named badges, all or nothing. */
export async function saveProductBadges(actor: ExtrasActor, productId: string, stamp: string, changes: BadgeChanges): Promise<ProductBadges> {
  const mode = extrasMode();
  if (mode === "none") throw new ExtrasUnavailableError();
  if (mode === "database") {
    const saved = await rpc("save_product_badges", {
      p_payload: { actor_account: actor.account, actor: actor.name, product_id: productId, stamp, ...changes },
    });
    if (saved) return saved;
  }

  const now = await assembled(productId);
  if (now.badges.stamp !== stamp) throw new ExtrasRefusedError("version_conflict");
  if (changes.bestseller === false && now.oldFlag) throw new ExtrasRefusedError("badges_not_ready"); // the old flag is on the product itself
  const { world } = changes;
  if (mode === "database" && world) {
    // only what the collection's starting list already says can be shown without 0028
    const known = worldInfoFrom(productId, undefined);
    if (world.country !== known.country || (world.note !== undefined && world.note !== known.note)) throw new ExtrasRefusedError("badges_not_ready");
  }

  const tagIds = new Set(now.tagIds);
  const wanted: [TagMark, boolean | undefined][] = [
    ["chef", changes.chef],
    ["bestseller", changes.bestseller],
    ["world", world === undefined ? undefined : world !== null],
  ];
  for (const [mark, on] of wanted) {
    if (on === undefined) continue;
    const id = now.markIds.get(mark);
    if (!id) throw new ExtrasRefusedError("tag_not_found");
    if (on) tagIds.add(id);
    else tagIds.delete(id);
  }
  await saveProductExtras(actor, productId, { expectedVersion: 0, tagIds: [...tagIds] });

  if (mode === "local" && world !== undefined) {
    const file = await readLocal();
    const all = { ...file.world };
    if (world === null) delete all[productId];
    else {
      const last = Math.max(0, ...Object.values(all).map((w) => w.position ?? 0));
      const before = worldInfoFrom(productId, all[productId]);
      all[productId] = { country: world.country, note: world.note === undefined ? before.note : world.note, position: before.position ?? last + 1 };
    }
    await writeLocal({ ...file, world: all });
  }
  return (await assembled(productId)).badges;
}
