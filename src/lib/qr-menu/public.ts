/**
 * The public QR menu read — server-only. Only the views `qr_menu_public`
 * (published items of published categories in published main categories) and
 * `qr_menu_public_sections` (published main categories) are read; hidden entries never
 * leave the database here. On a developer machine without the QR menu tables
 * the local file is read instead (source.ts), with the same filter.
 *
 * A successful read is reused for a few seconds in this process (many guests
 * open the menu at once); a save in the panel drops it on this instance. If a
 * read fails, the last successful menu stays; with none, the page says the
 * menu can't be shown right now.
 */

import { QR_MENU_OTHER, type PublicMenuCategory, type PublicMenuSection } from "./rules";
import { withQrMenuStore } from "./source";
import { qrMenuImageUrl } from "./storage";
import { QrMenuNotReadyError, type PublicRow, type PublicSectionRow } from "./store";

if (typeof window !== "undefined") {
  throw new Error("qr-menu/public.ts must never be imported on the client");
}

const MAX_AGE_MS = 15_000;

/**
 * The main categories in their order, each with its categories (only those
 * with something to show; a main category with nothing to show is left out).
 * Categories without a main category come last under "Diğer" (QR_MENU_OTHER).
 */
export type PublicMenu =
  /** sections may be empty: "Menü hazırlanıyor" */
  | { status: "ok"; sections: PublicMenuSection[] }
  /** developer machine without the QR menu tables: the local file (local-store.ts), not the database */
  | { status: "local"; sections: PublicMenuSection[] }
  /** no database or 0017 not applied: nothing to show yet */
  | { status: "not_ready" }
  /** the read failed and there is no earlier menu */
  | { status: "unavailable" };

const shared = globalThis as unknown as {
  __fundaQrMenu?: { at: number; sections: PublicMenuSection[] };
  __fundaQrMenuInflight?: Promise<PublicMenu>;
  __fundaQrMenuGeneration?: number;
  __fundaQrMenuNotReadyLoggedAt?: number;
};

/** Once a minute per instance at most: the QR menu tables are missing in the connected project. */
function logNotReady(): void {
  const now = Date.now();
  if (now - (shared.__fundaQrMenuNotReadyLoggedAt ?? 0) < 60_000) return;
  shared.__fundaQrMenuNotReadyLoggedAt = now;
  console.error("[qr-menu] public menu empty: QR menu tables missing in the connected project (migration 0017 not applied)");
}

export function invalidatePublicMenu(): void {
  delete shared.__fundaQrMenu;
  // a read already under way may predate the save: it is not cached
  delete shared.__fundaQrMenuInflight;
  shared.__fundaQrMenuGeneration = (shared.__fundaQrMenuGeneration ?? 0) + 1;
}

function group(sectionRows: PublicSectionRow[], rows: PublicRow[]): PublicMenuSection[] {
  const sections: PublicMenuSection[] = sectionRows.map((s) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    imageUrl: s.image_path ? qrMenuImageUrl(s.image_path) : null,
    categories: [],
  }));
  const other: PublicMenuSection = { id: QR_MENU_OTHER.slug, slug: QR_MENU_OTHER.slug, name: QR_MENU_OTHER.name, imageUrl: null, categories: [] };
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const byId = new Map<string, PublicMenuCategory>();
  for (const r of rows) {
    let c = byId.get(r.category_id);
    if (!c) {
      const section = r.category_section_id ? sectionById.get(r.category_section_id) : other;
      // a row whose main category isn't published: the view leaves these out already
      if (!section) continue;
      c = { id: r.category_id, name: r.category_name, sectionId: r.category_section_id, items: [] };
      byId.set(r.category_id, c);
      section.categories.push(c);
    }
    c.items.push({
      id: r.id,
      name: r.name,
      description: r.description,
      price: Number(r.price),
      options: (r.options ?? []).map((o) => ({ label: o.label, price: Number(o.price) })),
      note: r.note ?? null,
      // only this item's own photo — never another item's or a category's
      imageUrl: r.image_path ? qrMenuImageUrl(r.image_path) : null,
    });
  }
  return [...sections, other].filter((s) => s.categories.length > 0);
}

export async function readPublicMenu(): Promise<PublicMenu> {
  const hit = shared.__fundaQrMenu;
  if (hit && Date.now() - hit.at < MAX_AGE_MS) return { status: "ok", sections: hit.sections };
  if (shared.__fundaQrMenuInflight) return shared.__fundaQrMenuInflight;

  const generation = shared.__fundaQrMenuGeneration ?? 0;
  const run = (async (): Promise<PublicMenu> => {
    try {
      const { value, mode } = await withQrMenuStore((s) => Promise.all([s.publicSections(), s.publicRows()]));
      const sections = group(value[0], value[1]);
      // the local file is read fresh each time (edits show at once, nothing to drop)
      if (mode === "local") return { status: "local", sections };
      // static menu mode: in the deployment itself, nothing to keep
      if (mode === "static") return { status: "ok", sections };
      if ((shared.__fundaQrMenuGeneration ?? 0) === generation) shared.__fundaQrMenu = { at: Date.now(), sections };
      return { status: "ok", sections };
    } catch (err) {
      // only on Vercel (the developer machine falls back to the local file):
      // the page says "Menü hazırlanıyor"; the log says why
      if (err instanceof QrMenuNotReadyError) {
        logNotReady();
        return { status: "not_ready" };
      }
      console.error("[qr-menu] public read failed", { error: (err as Error).message?.slice(0, 300) });
      // the last good menu is better than an error page in the shop
      return hit ? { status: "ok", sections: hit.sections } : { status: "unavailable" };
    }
  })();
  shared.__fundaQrMenuInflight = run;
  try {
    return await run;
  } finally {
    if (shared.__fundaQrMenuInflight === run) delete shared.__fundaQrMenuInflight;
  }
}
