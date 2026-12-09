/**
 * QR menu management for the panel — server-only.
 *
 * Every function checks, whoever calls it: management is open on this
 * deployment (`isQrMenuManagementOpen`) and the session is Merkez
 * (SUPER_ADMIN). Hiding the tab is not the boundary; the database refuses any
 * actor but "merkez" as well.
 *
 * A photo arrives with the item's (or main category's) save (one request, one explicit "Kaydet"):
 * its content is checked here, it is stored under a fresh path, then the row
 * is saved. If the save fails the new object is deleted again; after a save
 * that replaced or removed a photo the old object is deleted. Nothing is kept
 * in memory or in the browser as if saved.
 */

import { randomUUID } from "node:crypto";
import type { AdminScope } from "../admin/access";
import { readImageHeader } from "../image-header";
import { isQrMenuManagementOpen, qrMenuStaticMode } from "./config";
import { invalidatePublicMenu } from "./public";
import {
  checkCategory,
  checkItem,
  checkSection,
  isUuid,
  qrImageProblem,
  QR_IMAGE_RULES,
  QR_MENU_OTHER,
  type QrFieldErrors,
  type QrMenuAdminState,
} from "./rules";
import { qrImageStorage, qrMenuImageUrl } from "./storage";
import { QrMenuStaticError } from "./static-store";
import { currentQrMenuMode, withQrMenuStore, type QrMenuMode } from "./source";
import { qrMenuStore, type Actor, type AdminStateRow } from "./store";

if (typeof window !== "undefined") {
  throw new Error("qr-menu/admin.ts must never be imported on the client");
}

export class QrMenuAccessError extends Error {
  constructor() {
    super("qr menu management: Merkez only");
    this.name = "QrMenuAccessError";
  }
}

export class QrMenuClosedError extends Error {
  constructor() {
    super("qr menu management is closed on this deployment");
    this.name = "QrMenuClosedError";
  }
}

export class QrMenuValidationError extends Error {
  constructor(readonly errors: QrFieldErrors) {
    super(`qr menu fields refused: ${Object.keys(errors).join(", ")}`);
    this.name = "QrMenuValidationError";
  }
}

function actorOf(scope: AdminScope): Actor {
  if (!isQrMenuManagementOpen()) throw new QrMenuClosedError();
  if (scope.user.role !== "SUPER_ADMIN") throw new QrMenuAccessError();
  return { account: "merkez", name: scope.user.name };
}

/** Every save: the same checks, and in static menu mode a refusal before anything (a photo too) is stored. */
function writerOf(scope: AdminScope): Actor {
  const actor = actorOf(scope);
  if (qrMenuStaticMode()) throw new QrMenuStaticError();
  return actor;
}

export function toAdminState(row: AdminStateRow): QrMenuAdminState {
  return {
    sections: (row.sections ?? []).map((s) => ({
      id: s.id,
      slug: s.slug,
      name: s.name,
      sortOrder: s.sort_order,
      imageUrl: s.image_path ? qrMenuImageUrl(s.image_path) : null,
      isPublished: s.is_published,
      version: s.version,
      updatedAt: s.updated_at,
      updatedBy: s.updated_by,
    })),
    categories: (row.categories ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      sortOrder: c.sort_order,
      sectionId: c.section_id ?? null,
      isPublished: c.is_published,
      version: c.version,
      updatedAt: c.updated_at,
      updatedBy: c.updated_by,
    })),
    items: (row.items ?? []).map((i) => ({
      id: i.id,
      categoryId: i.category_id,
      name: i.name,
      description: i.description,
      price: Number(i.price),
      options: (i.options ?? []).map((o) => ({ label: o.label, price: Number(o.price) })),
      note: i.note ?? null,
      imageUrl: i.image_path ? qrMenuImageUrl(i.image_path) : null,
      sortOrder: i.sort_order,
      isPublished: i.is_published,
      version: i.version,
      updatedAt: i.updated_at,
      updatedBy: i.updated_by,
    })),
  };
}

const versionOf = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);
const requestIdOf = (v: unknown): string | null => (typeof v === "string" && /^[A-Za-z0-9-]{8,80}$/.test(v) ? v : null);

/** The lists, and where they live: the database, or this machine's local file (source.ts). */
export async function readAdminState(scope: AdminScope): Promise<{ state: QrMenuAdminState; mode: QrMenuMode }> {
  actorOf(scope);
  const { value, mode } = await withQrMenuStore((s) => s.adminState());
  return { state: toAdminState(value), mode };
}

/** Is the photo bucket there? (setup check for the panel) */
export async function photoBucketReady(scope: AdminScope): Promise<boolean> {
  actorOf(scope);
  return qrImageStorage.bucketExists();
}

export async function saveCategory(
  scope: AdminScope,
  raw: { id?: unknown; expectedVersion?: unknown; clientRequestId?: unknown; name?: unknown; isPublished?: unknown; sectionId?: unknown },
): Promise<{ state: QrMenuAdminState; savedId: string; duplicate: boolean }> {
  const actor = writerOf(scope);
  const checked = checkCategory(raw);
  if ("errors" in checked) throw new QrMenuValidationError(checked.errors);
  const id = raw.id === undefined || raw.id === null || raw.id === "" ? null : raw.id;
  if (id !== null && !isUuid(id)) throw new QrMenuValidationError({ form: "Kategori bulunamadı." });
  const clientRequestId = id === null ? requestIdOf(raw.clientRequestId) : null;
  if (id === null && !clientRequestId) throw new QrMenuValidationError({ form: "İstek kimliği geçersiz; sayfayı yenileyin." });
  const expectedVersion = id === null ? null : versionOf(raw.expectedVersion);
  if (id !== null && expectedVersion === null) throw new QrMenuValidationError({ form: "Sürüm bilgisi eksik; sayfayı yenileyin." });

  const { value: res } = await withQrMenuStore((s) => s.saveCategory({ actor, clientRequestId, id, expectedVersion, ...checked.value }));
  invalidatePublicMenu();
  return { state: toAdminState(res.state), savedId: res.saved_id, duplicate: res.duplicate };
}

export type ImageChange = { kind: "keep" } | { kind: "remove" } | { kind: "set"; bytes: Uint8Array; declaredType: string | null };

export class QrImageRejectedError extends Error {
  constructor(readonly reason: string) {
    super(`image refused: ${reason}`);
    this.name = "QrImageRejectedError";
  }
}

/** Checks the photo by its content (never its name or declared type alone). */
function checkPhoto(bytes: Uint8Array, declaredType: string | null): { mime: string; ext: string } {
  if (bytes.length === 0) throw new QrImageRejectedError("Dosya boş.");
  if (bytes.length > QR_IMAGE_RULES.maxBytes) throw new QrImageRejectedError("Görsel en fazla 4 MB olabilir.");
  const header = readImageHeader(bytes);
  if (!header) throw new QrImageRejectedError("Yalnızca JPEG, PNG veya WebP görsel yüklenebilir.");
  const mime = header.type === "jpeg" ? "image/jpeg" : header.type === "png" ? "image/png" : "image/webp";
  if (declaredType && declaredType !== mime) throw new QrImageRejectedError("Dosyanın türü içeriğiyle uyuşmuyor.");
  const problem = qrImageProblem({ width: header.width, height: header.height, bytes: bytes.length, animated: header.animated });
  if (problem) throw new QrImageRejectedError(problem);
  return { mime, ext: header.type === "jpeg" ? "jpg" : header.type };
}

export async function saveSection(
  scope: AdminScope,
  raw: { id?: unknown; expectedVersion?: unknown; clientRequestId?: unknown; name?: unknown; isPublished?: unknown },
  image: ImageChange,
): Promise<{ state: QrMenuAdminState; savedId: string; duplicate: boolean }> {
  const actor = writerOf(scope);
  const checked = checkSection(raw);
  if ("errors" in checked) throw new QrMenuValidationError(checked.errors);
  const id = raw.id === undefined || raw.id === null || raw.id === "" ? null : raw.id;
  if (id !== null && !isUuid(id)) throw new QrMenuValidationError({ form: "Ana kategori bulunamadı." });
  // "Diğer" is the page for categories without a main category: its address stays free
  if (id === null && checked.value.slug === QR_MENU_OTHER.slug) throw new QrMenuValidationError({ name: "Bu ad ayrılmış; başka bir ad seçin." });
  const clientRequestId = id === null ? requestIdOf(raw.clientRequestId) : null;
  if (id === null && !clientRequestId) throw new QrMenuValidationError({ form: "İstek kimliği geçersiz; sayfayı yenileyin." });
  const expectedVersion = id === null ? null : versionOf(raw.expectedVersion);
  if (id !== null && expectedVersion === null) throw new QrMenuValidationError({ form: "Sürüm bilgisi eksik; sayfayı yenileyin." });
  if (id === null && image.kind === "remove") throw new QrMenuValidationError({ form: "Geçersiz istek." });

  const newPath = await storePhoto(image, "sections");
  let res: Awaited<ReturnType<typeof qrMenuStore.saveSection>>;
  try {
    ({ value: res } = await withQrMenuStore((s) =>
      s.saveSection({ actor, clientRequestId, id, expectedVersion, ...checked.value, image: image.kind, imagePath: newPath }),
    ));
  } catch (err) {
    if (newPath) await removeQuietly([newPath], "rollback");
    throw err;
  }
  if (res.duplicate && newPath) await removeQuietly([newPath], "duplicate");
  if (res.previous_image_path) await removeQuietly([res.previous_image_path], "replaced");
  invalidatePublicMenu();
  return { state: toAdminState(res.state), savedId: res.saved_id, duplicate: res.duplicate };
}

/** Checks the photo, then stores it under a fresh path (null = no new photo). */
async function storePhoto(image: ImageChange, folder: "items" | "sections"): Promise<string | null> {
  if (image.kind !== "set") return null;
  // photos go to Storage, which the local file mode (no 0017) doesn't have
  if ((await currentQrMenuMode()) === "local") {
    throw new QrImageRejectedError("Yerel kayıtta görsel yüklenemez; görsel yükleme migration 0017 uygulandıktan sonra açılır.");
  }
  const { mime, ext } = checkPhoto(image.bytes, image.declaredType);
  // a fresh path per attempt: an object is never overwritten or shared
  const path = `${folder}/${randomUUID()}.${ext}`;
  await qrImageStorage.upload(path, image.bytes, mime);
  return path;
}

export async function saveItem(
  scope: AdminScope,
  raw: {
    id?: unknown;
    expectedVersion?: unknown;
    clientRequestId?: unknown;
    categoryId?: unknown;
    name?: unknown;
    description?: unknown;
    price?: unknown;
    isPublished?: unknown;
    position?: unknown;
    options?: unknown;
  },
  image: ImageChange,
): Promise<{ state: QrMenuAdminState; savedId: string; duplicate: boolean }> {
  const actor = writerOf(scope);
  const checked = checkItem(raw);
  if ("errors" in checked) throw new QrMenuValidationError(checked.errors);
  const id = raw.id === undefined || raw.id === null || raw.id === "" ? null : raw.id;
  if (id !== null && !isUuid(id)) throw new QrMenuValidationError({ form: "Ürün bulunamadı." });
  const clientRequestId = id === null ? requestIdOf(raw.clientRequestId) : null;
  if (id === null && !clientRequestId) throw new QrMenuValidationError({ form: "İstek kimliği geçersiz; sayfayı yenileyin." });
  const expectedVersion = id === null ? null : versionOf(raw.expectedVersion);
  if (id !== null && expectedVersion === null) throw new QrMenuValidationError({ form: "Sürüm bilgisi eksik; sayfayı yenileyin." });
  if (id === null && image.kind === "remove") throw new QrMenuValidationError({ form: "Geçersiz istek." });

  // the photo is checked before anything is stored
  const newPath = await storePhoto(image, "items");

  let res: Awaited<ReturnType<typeof qrMenuStore.saveItem>>;
  try {
    ({ value: res } = await withQrMenuStore((s) =>
      s.saveItem({
        actor,
        clientRequestId,
        id,
        expectedVersion,
        ...checked.value,
        image: image.kind,
        imagePath: newPath,
      }),
    ));
  } catch (err) {
    if (newPath) await removeQuietly([newPath], "rollback");
    throw err;
  }

  // a repeated create (same request id): the first save stands, our copy goes
  if (res.duplicate && newPath) await removeQuietly([newPath], "duplicate");
  if (res.previous_image_path) await removeQuietly([res.previous_image_path], "replaced");
  invalidatePublicMenu();
  return { state: toAdminState(res.state), savedId: res.saved_id, duplicate: res.duplicate };
}

export async function reorder(
  scope: AdminScope,
  raw: { kind?: unknown; categoryId?: unknown; ids?: unknown },
): Promise<{ state: QrMenuAdminState }> {
  const actor = writerOf(scope);
  const kind = raw.kind === "sections" || raw.kind === "categories" || raw.kind === "items" ? raw.kind : null;
  if (!kind) throw new QrMenuValidationError({ form: "Geçersiz istek." });
  if (!Array.isArray(raw.ids) || raw.ids.length > 1000 || !raw.ids.every(isUuid)) throw new QrMenuValidationError({ form: "Geçersiz sıralama." });
  const categoryId = kind === "items" ? raw.categoryId : null;
  if (kind === "items" && !isUuid(categoryId)) throw new QrMenuValidationError({ form: "Kategori bulunamadı." });
  const { value: res } = await withQrMenuStore((s) => s.reorder({ actor, kind, categoryId: (categoryId as string | null) ?? null, ids: raw.ids as string[] }));
  invalidatePublicMenu();
  return { state: toAdminState(res.state) };
}

async function removeQuietly(paths: string[], why: string): Promise<void> {
  // a leftover object is unused and harmless; the save itself stands
  await qrImageStorage.remove(paths).catch((e) => console.error(`[qr-menu] photo not removed (${why})`, { paths, error: (e as Error).message }));
}
