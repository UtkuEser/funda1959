/**
 * QR menu photos in Supabase Storage (bucket `qr-menu-images`, created by
 * migration 0017). Server-only, service role. Like every database call, a
 * Storage call first checks that the connected project is this deployment's
 * (environment marker, D3). Separate from the shop's `product-images`.
 */

import { dataEnvironmentError, isSupabaseConfigured, readDataEnvironmentMarker } from "../supabase-server";

if (typeof window !== "undefined") {
  throw new Error("qr-menu/storage.ts must never be imported on the client");
}

export const QR_MENU_IMAGE_BUCKET = "qr-menu-images";

export class QrImageStorageError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(`storage ${status}: ${detail.slice(0, 300)}`);
    this.name = "QrImageStorageError";
  }
  /** Storage answers "Bucket not found" (404 / 400) when 0017 isn't applied */
  get bucketMissing(): boolean {
    return /bucket not found/i.test(this.message);
  }
}

function base(): string {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("SUPABASE_URL is not configured");
  return url.replace(/\/+$/, "");
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  return { apikey: key, Authorization: `Bearer ${key}`, ...extra };
}

async function checkedProject(): Promise<void> {
  if (!isSupabaseConfigured()) throw new Error("Supabase is not configured");
  const marker = await readDataEnvironmentMarker();
  if (marker.status !== "ok") throw dataEnvironmentError(marker);
}

/** The address browsers load a photo from (public bucket). */
export function qrMenuImageUrl(path: string): string {
  return `${base()}/storage/v1/object/public/${QR_MENU_IMAGE_BUCKET}/${path}`;
}

export const qrImageStorage = {
  /** A new object at a path nobody used before (never overwrites). */
  async upload(path: string, bytes: Uint8Array, mime: string): Promise<void> {
    await checkedProject();
    const res = await fetch(`${base()}/storage/v1/object/${QR_MENU_IMAGE_BUCKET}/${path}`, {
      method: "POST",
      headers: headers({ "Content-Type": mime, "x-upsert": "false", "cache-control": "max-age=31536000" }),
      body: Buffer.from(bytes),
      cache: "no-store",
    });
    if (!res.ok) throw new QrImageStorageError(res.status, await res.text());
  },

  /** Removes objects; paths that are already gone are not an error. */
  async remove(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    await checkedProject();
    const res = await fetch(`${base()}/storage/v1/object/${QR_MENU_IMAGE_BUCKET}`, {
      method: "DELETE",
      headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefixes: paths }),
      cache: "no-store",
    });
    if (!res.ok && res.status !== 404) throw new QrImageStorageError(res.status, await res.text());
  },

  /** Does the bucket exist? (the panel's setup check) */
  async bucketExists(): Promise<boolean> {
    await checkedProject();
    const res = await fetch(`${base()}/storage/v1/bucket/${QR_MENU_IMAGE_BUCKET}`, { headers: headers(), cache: "no-store" });
    if (res.ok) return true;
    const text = await res.text();
    if (res.status === 404 || /not found/i.test(text)) return false;
    throw new QrImageStorageError(res.status, text);
  },
};
