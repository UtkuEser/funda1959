/**
 * Where the QR menu is read and saved — server-only.
 *
 *   static menu mode (config.ts; Vercel
 *   Preview by default)                     -> static-menu.json, read-only
 *   Vercel (Preview / Production)          -> the database only (0017), always
 *   developer machine, 0017 applied         -> the database
 *   developer machine, no Supabase or no
 *   QR menu tables in the connected project -> the local file (local-store.ts)
 *
 * The database is always tried first: once 0017 is applied it takes over by
 * itself (the local file is then no longer read; its content does not move
 * to the database on its own).
 */

import { isServerlessRuntime } from "../persistence";
import { qrMenuStaticMode } from "./config";
import { isSupabaseConfigured } from "../supabase-server";
import { localQrMenuStore } from "./local-store";
import { staticQrMenuStore } from "./static-store";
import { QrMenuNotReadyError, qrMenuStore } from "./store";

if (typeof window !== "undefined") {
  throw new Error("qr-menu/source.ts must never be imported on the client");
}

export type QrMenuMode = "database" | "local" | "static";
type StoreApi = typeof qrMenuStore;

const localAllowed = () => !isServerlessRuntime();

export async function withQrMenuStore<T>(op: (store: StoreApi) => Promise<T>): Promise<{ value: T; mode: QrMenuMode }> {
  // no database query and no setup check in static menu mode
  if (qrMenuStaticMode()) return { value: await op(staticQrMenuStore), mode: "static" };
  if (localAllowed() && !isSupabaseConfigured()) return { value: await op(localQrMenuStore), mode: "local" };
  try {
    return { value: await op(qrMenuStore), mode: "database" };
  } catch (err) {
    // the call that found no tables changed nothing; the same call goes to the local file
    if (err instanceof QrMenuNotReadyError && localAllowed()) return { value: await op(localQrMenuStore), mode: "local" };
    throw err;
  }
}

/** Which store the next call would use (one read). */
export async function currentQrMenuMode(): Promise<QrMenuMode> {
  return (await withQrMenuStore((s) => s.adminState())).mode;
}
