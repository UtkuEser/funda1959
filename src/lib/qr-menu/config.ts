/**
 * QR menu — deployment switches. Server-only.
 *
 * Management (the panel's "QR Menü" tab and its APIs) follows the same rule as
 * product management (D46): open on a developer machine and Vercel Preview
 * (funda1959-test), closed on Production — every QR menu API answers 503
 * there before reading the request. Opening it on Production is a separate
 * change and approval.
 *
 * The public menu (/qr-menu) has no switch: it shows what the connected
 * project's view returns, or "Menü hazırlanıyor" when there is nothing.
 */

import { expectedDataEnvironment } from "../supabase-server";
import { QR_MENU_PATH } from "./rules";

if (typeof window !== "undefined") {
  throw new Error("qr-menu/config.ts must never be imported on the client");
}

/**
 * Static menu mode: the QR menu (public page and panel) is read from
 * static-menu.json (static-store.ts) instead of the database, and nothing can
 * be saved. Chosen explicitly:
 *   QR_MENU_SOURCE=static    on (any environment but Production)
 *   QR_MENU_SOURCE=database  off
 *   not set                  on for Vercel Preview only
 * Never on Vercel Production, whatever is set.
 */
export function qrMenuStaticMode(): boolean {
  if (process.env.VERCEL_ENV === "production") return false;
  const chosen = process.env.QR_MENU_SOURCE?.trim().toLowerCase();
  if (chosen === "static") return true;
  if (chosen === "database") return false;
  return process.env.VERCEL_ENV === "preview";
}

export function isQrMenuManagementOpen(): boolean {
  return expectedDataEnvironment() === "test";
}

/**
 * The address printed in the QR code. `PUBLIC_SITE_URL` (e.g.
 * https://funda1959.com) names the live site. Without it the address is
 * marked temporary (a QR code for localhost or a Preview address must not be
 * printed) and is, on Vercel, the stable one Vercel itself provides — the
 * branch address on Preview, the production domain on Production — never the
 * address of one deployment (it stops showing the newest version after the
 * next push). Elsewhere: the address this panel was opened on.
 */
function vercelStableOrigin(): string | null {
  const host =
    process.env.VERCEL_ENV === "production"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL
      : process.env.VERCEL_ENV === "preview"
        ? process.env.VERCEL_BRANCH_URL
        : undefined;
  const h = host?.trim();
  return h && /^[a-z0-9.-]+$/i.test(h) ? `https://${h}` : null;
}

export function qrMenuAddress(requestOrigin: string | null): { url: string; temporary: boolean } {
  const configured = process.env.PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const u = new URL(configured);
      if (u.protocol === "https:" || u.protocol === "http:") {
        return { url: `${u.origin}${QR_MENU_PATH}`, temporary: false };
      }
    } catch {
      /* not a URL — fall through */
    }
  }
  return { url: `${vercelStableOrigin() ?? requestOrigin ?? ""}${QR_MENU_PATH}`, temporary: true };
}
