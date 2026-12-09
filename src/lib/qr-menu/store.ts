/**
 * QR menu — the database side (migration 0017). Server-only.
 *
 * Every call goes through `supabaseRest` (service role + environment marker,
 * D3). The public menu reads ONLY the view `qr_menu_public`; hidden entries
 * are read only through the Merkez RPC. Without Supabase there is no stand-in:
 * nothing is listed, nothing is saved (no in-memory or browser copy).
 */

import { isSupabaseConfigured, SupabaseRestError, supabaseRest } from "../supabase-server";
import type { QrMenuOption } from "./rules";

if (typeof window !== "undefined") {
  throw new Error("qr-menu/store.ts must never be imported on the client");
}

/** Migration 0017 isn't applied to the connected project. */
export class QrMenuNotReadyError extends Error {
  constructor(detail: string) {
    super(`qr_menu tables/functions missing (0017) — ${detail.slice(0, 200)}`);
    this.name = "QrMenuNotReadyError";
  }
}

/** No Supabase on this deployment: the menu can't be stored. */
export class QrMenuStoreUnavailableError extends Error {
  constructor() {
    super("qr menu: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing");
    this.name = "QrMenuStoreUnavailableError";
  }
}

export type QrMenuRefusal =
  | "forbidden"
  | "invalid_fields"
  | "invalid_request_id"
  | "not_found"
  | "category_not_found"
  | "section_not_found"
  | "version_conflict"
  | "name_taken"
  | "order_conflict";

const KNOWN = new Set<string>(["forbidden", "invalid_fields", "invalid_request_id", "not_found", "category_not_found", "section_not_found", "version_conflict", "name_taken", "order_conflict"]);

/** A rule the database refused (`raise exception` text or a constraint). */
export class QrMenuRefusedError extends Error {
  constructor(readonly code: QrMenuRefusal) {
    super(`qr menu refused: ${code}`);
    this.name = "QrMenuRefusedError";
  }
}

const isMissing = (err: unknown) =>
  err instanceof SupabaseRestError &&
  (err.status === 404 || err.code === "PGRST202" || err.code === "PGRST205" || err.code === "42P01" || err.code === "42883");

function refusalOf(err: unknown): QrMenuRefusedError | null {
  if (!(err instanceof SupabaseRestError)) return null;
  const msg = err.dbMessage ?? "";
  if (KNOWN.has(msg)) return new QrMenuRefusedError(msg as QrMenuRefusal);
  if (err.code === "23505") return new QrMenuRefusedError(msg.includes("name") ? "name_taken" : "invalid_fields");
  if (err.code === "23503") return new QrMenuRefusedError("category_not_found");
  if (err.code === "23514" || err.code === "23502" || err.code === "22P02" || err.code === "22003") return new QrMenuRefusedError("invalid_fields");
  return null;
}

function translate(err: unknown): unknown {
  if (isMissing(err)) return new QrMenuNotReadyError((err as Error).message);
  return refusalOf(err) ?? err;
}

function requireConfigured(): void {
  if (!isSupabaseConfigured()) throw new QrMenuStoreUnavailableError();
}

async function rpc<T>(fn: string, body: unknown): Promise<T> {
  requireConfigured();
  try {
    return await supabaseRest<T>(`/rpc/${fn}`, { method: "POST", body: JSON.stringify(body) });
  } catch (err) {
    throw translate(err);
  }
}

/* -------------------------------------------------------------------------- */

export type Actor = { account: "merkez"; name: string };

/** A main category (ana kategori) — one tile on the opening page. */
export type SectionRow = {
  id: string;
  slug: string;
  name: string;
  sort_order: number;
  image_path: string | null;
  is_published: boolean;
  version: number;
  updated_at: string;
  updated_by: string;
};

export type PublicSectionRow = { id: string; slug: string; name: string; sort_order: number; image_path: string | null };

export type CategoryRow = {
  id: string;
  name: string;
  sort_order: number;
  /** its main category (qr_menu_sections.id), null = none yet */
  section_id: string | null;
  is_published: boolean;
  version: number;
  updated_at: string;
  updated_by: string;
};

export type ItemRow = {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  price: number | string;
  options: { label: string; price: number | string }[] | null;
  note: string | null;
  image_path: string | null;
  sort_order: number;
  is_published: boolean;
  version: number;
  updated_at: string;
  updated_by: string;
};

export type AdminStateRow = { sections: SectionRow[]; categories: CategoryRow[]; items: ItemRow[] };

export type PublicRow = {
  category_id: string;
  category_name: string;
  category_sort: number;
  id: string;
  name: string;
  description: string | null;
  price: number | string;
  options: { label: string; price: number | string }[] | null;
  note: string | null;
  image_path: string | null;
  sort_order: number;
  category_section_id: string | null;
};

export const qrMenuStore = {
  async adminState(): Promise<AdminStateRow> {
    return rpc<AdminStateRow>("qr_menu_admin_state", {});
  },

  async publicRows(): Promise<PublicRow[]> {
    requireConfigured();
    try {
      return await supabaseRest<PublicRow[]>(
        "/qr_menu_public?select=category_id,category_name,category_sort,id,name,description,price,options,note,image_path,sort_order,category_section_id" +
          "&order=category_sort.asc,category_name.asc,category_id.asc,sort_order.asc,name.asc,id.asc",
      );
    } catch (err) {
      throw translate(err);
    }
  },

  async publicSections(): Promise<PublicSectionRow[]> {
    requireConfigured();
    try {
      return await supabaseRest<PublicSectionRow[]>(
        "/qr_menu_public_sections?select=id,slug,name,sort_order,image_path&order=sort_order.asc,name.asc,id.asc",
      );
    } catch (err) {
      throw translate(err);
    }
  },

  async saveSection(input: {
    actor: Actor;
    clientRequestId: string | null;
    id: string | null;
    expectedVersion: number | null;
    name: string;
    /** used on create only; the address stays the same after a rename */
    slug: string;
    isPublished: boolean;
    image: "keep" | "set" | "remove";
    imagePath: string | null;
  }): Promise<{ saved_id: string; duplicate: boolean; previous_image_path: string | null; state: AdminStateRow }> {
    return rpc("qr_menu_save_section", {
      p_payload: {
        actor_account: input.actor.account,
        actor: input.actor.name,
        client_request_id: input.clientRequestId,
        id: input.id,
        expected_version: input.expectedVersion,
        name: input.name,
        slug: input.slug,
        is_published: input.isPublished,
        image: input.image,
        image_path: input.imagePath,
      },
    });
  },

  async saveCategory(input: {
    actor: Actor;
    clientRequestId: string | null;
    id: string | null;
    expectedVersion: number | null;
    name: string;
    isPublished: boolean;
    /** undefined = unchanged (an update); null = no main category */
    sectionId?: string | null;
  }): Promise<{ saved_id: string; duplicate: boolean; state: AdminStateRow }> {
    return rpc("qr_menu_save_category", {
      p_payload: {
        actor_account: input.actor.account,
        actor: input.actor.name,
        client_request_id: input.clientRequestId,
        id: input.id,
        expected_version: input.expectedVersion,
        name: input.name,
        is_published: input.isPublished,
        ...(input.sectionId !== undefined ? { section_id: input.sectionId } : {}),
      },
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
    return rpc("qr_menu_save_item", {
      p_payload: {
        actor_account: input.actor.account,
        actor: input.actor.name,
        client_request_id: input.clientRequestId,
        id: input.id,
        expected_version: input.expectedVersion,
        category_id: input.categoryId,
        name: input.name,
        description: input.description,
        price: input.price,
        is_published: input.isPublished,
        position: input.position,
        // left out = the item's options stay as they are (0017)
        ...(input.options ? { options: input.options } : {}),
        image: input.image,
        image_path: input.imagePath,
      },
    });
  },

  async reorder(input: { actor: Actor; kind: "sections" | "categories" | "items"; categoryId: string | null; ids: string[] }): Promise<{ state: AdminStateRow }> {
    return rpc("qr_menu_reorder", {
      p_payload: {
        actor_account: input.actor.account,
        actor: input.actor.name,
        kind: input.kind,
        category_id: input.categoryId,
        ids: input.ids,
      },
    });
  },
};
