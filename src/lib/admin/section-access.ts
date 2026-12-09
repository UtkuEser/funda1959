/**
 * Which admin sections require SUPER_ADMIN — the single source of truth
 * for both sidebar visibility (`AdminShell`, a client component) and the
 * server-side route guard (`admin/page.tsx`), so the two can never drift
 * apart.
 *
 * Deliberately client-safe: no session/cookie code, no server-only guard.
 * `access.ts` holds the actual session resolution and IS server-only —
 * this file only holds the (non-secret) list of which section keys are
 * restricted, so a client component can import it directly instead of
 * duplicating the list.
 */
import type { AdminRole } from "./access";

// "product-new" / "product-edit": the "Ürün Ekle" / "Ürün Düzenle" screens (D45, D48) — opened from "Ürün Bilgisi", not menu items
// "qr-menu": the in-store QR menu (/qr-menu) — Merkez only; its APIs check the role themselves too
export const SUPER_ADMIN_ONLY_SECTIONS = ["prices", "product-new", "product-edit", "campaigns", "funda-puan", "contact", "qr-menu", "branches"] as const;

/** Every section the panel has — anything else (e.g. an old bookmark) goes back to the overview. */
export const ADMIN_SECTIONS = ["overview", "orders", "stock", "prices", "product-new", "product-edit", "campaigns", "funda-puan", "contact", "qr-menu", "zones", "slots", "branches"] as const;

export function isSectionAllowed(role: AdminRole, section: string): boolean {
  if (!(ADMIN_SECTIONS as readonly string[]).includes(section)) return false;
  if (role === "SUPER_ADMIN") return true;
  return !(SUPER_ADMIN_ONLY_SECTIONS as readonly string[]).includes(section);
}
