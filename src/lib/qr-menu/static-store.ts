/**
 * QR menu — static menu mode (server-only).
 *
 * The menu comes from `static-menu.json`, a copy of the local admin's menu
 * made by `scripts/export-qr-menu-static.mjs` and committed with the code. It
 * is bundled into the deployment: no database, no setup check, no path on a
 * developer machine. Read-only: every save is refused (QrMenuStaticError)
 * before anything is stored, and the panel says so.
 *
 * When it is used is decided in config.ts (`qrMenuStaticMode`): on Vercel
 * Preview by default, never on Production.
 */

import menu from "./static-menu.json";
import type { AdminStateRow, PublicRow, PublicSectionRow } from "./store";

if (typeof window !== "undefined") {
  throw new Error("qr-menu/static-store.ts must never be imported on the client");
}

/** A save in static menu mode: nothing is stored. */
export class QrMenuStaticError extends Error {
  constructor() {
    super("qr menu: static menu mode is read-only");
    this.name = "QrMenuStaticError";
  }
}

const STATE = menu as unknown as AdminStateRow;

/** When the static copy was made (shown in the panel). */
export const STATIC_MENU_EXPORTED_AT: string = (menu as { exportedAt?: string }).exportedAt ?? "";

const byOrder = <T extends { sort_order: number; name: string; id: string }>(a: T, b: T) =>
  a.sort_order - b.sort_order || a.name.localeCompare(b.name, "tr") || a.id.localeCompare(b.id);

/** Published main categories, in order (the view `qr_menu_public_sections`). */
export function publicSectionsOf(state: Pick<AdminStateRow, "sections">): PublicSectionRow[] {
  return state.sections
    .filter((s) => s.is_published)
    .sort(byOrder)
    .map((s) => ({ id: s.id, slug: s.slug, name: s.name, sort_order: s.sort_order, image_path: s.image_path }));
}

/** Visible items of published categories in published (or no) main categories, in order (the view `qr_menu_public`). */
export function publicRowsOf(state: AdminStateRow): PublicRow[] {
  const shown = new Set(state.sections.filter((s) => s.is_published).map((s) => s.id));
  const cats = state.categories.filter((c) => c.is_published && (c.section_id === null || shown.has(c.section_id))).sort(byOrder);
  return cats.flatMap((c) =>
    state.items
      .filter((i) => i.category_id === c.id && i.is_published)
      .sort(byOrder)
      .map((i) => ({
        category_id: c.id,
        category_name: c.name,
        category_sort: c.sort_order,
        category_section_id: c.section_id,
        id: i.id,
        name: i.name,
        description: i.description,
        price: i.price,
        options: i.options,
        note: i.note,
        image_path: i.image_path,
        sort_order: i.sort_order,
      })),
  );
}

const refuse = async (): Promise<never> => {
  throw new QrMenuStaticError();
};

/** The same operations as `qrMenuStore` (store.ts); the writes refuse. */
export const staticQrMenuStore = {
  async adminState(): Promise<AdminStateRow> {
    return {
      sections: [...STATE.sections].sort(byOrder),
      categories: [...STATE.categories].sort(byOrder),
      items: [...STATE.items].sort(byOrder),
    };
  },
  async publicSections(): Promise<PublicSectionRow[]> {
    return publicSectionsOf(STATE);
  },
  async publicRows(): Promise<PublicRow[]> {
    return publicRowsOf(STATE);
  },
  saveSection: refuse,
  saveCategory: refuse,
  saveItem: refuse,
  reorder: refuse,
};
