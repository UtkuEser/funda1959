/**
 * The checks every QR menu API runs, in this order, and the answers for its
 * errors. Server-only.
 *   1. closed on this deployment (Production) -> 503, before the session or
 *      the body is read;
 *   2. no admin session -> 401; a branch account -> 403 (Merkez only);
 *   3. writes: another origin -> 403; data store not usable -> 503.
 * Every answer is no-store and noindex.
 */

import { NextResponse } from "next/server";
import { resolveAdminScope, type AdminScope } from "../admin/access";
import { isSameOrigin } from "../customer-auth/next";
import { PersistenceUnavailableError, assertPersistentWrite, logPersistenceRefusal } from "../persistence";
import { DataEnvironmentError } from "../supabase-server";
import { QrImageRejectedError, QrMenuAccessError, QrMenuClosedError, QrMenuValidationError } from "./admin";
import { isQrMenuManagementOpen } from "./config";
import { QrImageStorageError } from "./storage";
import { QrMenuNotReadyError, QrMenuRefusedError, QrMenuStoreUnavailableError } from "./store";

const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

const CLOSED = "QR menü yönetimi bu ortamda kapalı.";
const FORBIDDEN = "Bu işlem için yetkiniz yok.";
export const SETUP_MISSING = "Kaydedilemedi: QR menü kurulumu eksik (migration 0017 bu veritabanında uygulanmadı).";

export function qrJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: HEADERS });
}

export async function qrMenuGate(request: Request, { write }: { write: boolean }): Promise<{ scope: AdminScope } | NextResponse> {
  if (!isQrMenuManagementOpen()) return qrJson({ error: CLOSED }, 503);
  const scope = await resolveAdminScope();
  if (!scope) return qrJson({ error: "Oturum açmanız gerekiyor." }, 401);
  if (scope.user.role !== "SUPER_ADMIN") return qrJson({ error: FORBIDDEN }, 403);
  if (write) {
    if (!isSameOrigin(request)) return qrJson({ error: "Geçersiz istek." }, 403);
    try {
      // "database" (environment marker checked) or "local" (developer machine only:
      // never on Vercel); source.ts then picks the database or the local file
      await assertPersistentWrite("qr-menu");
    } catch (err) {
      if (!(err instanceof PersistenceUnavailableError)) throw err;
      logPersistenceRefusal(err, { by: scope.user.name });
      return qrJson({ error: err.userMessage }, 503);
    }
  }
  return { scope };
}

const REFUSAL: Record<string, { status: number; error: string; field?: string }> = {
  forbidden: { status: 403, error: FORBIDDEN },
  version_conflict: { status: 409, error: "Bu kayıt başka bir oturumda değişti. Sayfayı yenileyip tekrar deneyin." },
  order_conflict: { status: 409, error: "Liste bu arada değişti. Sayfayı yenileyip sıralamayı tekrar yapın." },
  name_taken: { status: 409, error: "Bu adla bir kategori zaten var.", field: "name" },
  not_found: { status: 404, error: "Kayıt bulunamadı. Sayfayı yenileyin." },
  category_not_found: { status: 400, error: "Kategori bulunamadı.", field: "categoryId" },
  invalid_request_id: { status: 400, error: "İstek kimliği geçersiz; sayfayı yenileyin." },
  invalid_fields: { status: 400, error: "Bilgiler geçersiz." },
};

export function qrMenuErrorResponse(err: unknown, where: string): NextResponse {
  if (err instanceof QrMenuClosedError) return qrJson({ error: CLOSED }, 503);
  if (err instanceof QrMenuAccessError) return qrJson({ error: FORBIDDEN }, 403);
  if (err instanceof QrMenuValidationError) {
    return qrJson({ error: err.errors.form ?? "Lütfen işaretli alanları düzeltin.", fields: err.errors }, 400);
  }
  if (err instanceof QrImageRejectedError) return qrJson({ error: err.reason, fields: { image: err.reason } }, 400);
  if (err instanceof QrMenuRefusedError) {
    const r = REFUSAL[err.code] ?? REFUSAL.invalid_fields;
    return qrJson({ error: r.error, code: err.code, ...(r.field ? { fields: { [r.field]: r.error } } : {}) }, r.status);
  }
  if (err instanceof QrMenuNotReadyError) return qrJson({ error: SETUP_MISSING, code: "setup_required" }, 503);
  if (err instanceof QrImageStorageError) {
    console.error(`[${where}] storage failed`, { error: err.message });
    if (err.bucketMissing) {
      return qrJson({ error: "Kaydedilemedi: görsel deposu (qr-menu-images) kurulmadı — migration 0017.", code: "setup_required" }, 503);
    }
    return qrJson({ error: "Görsel kaydedilemedi. Lütfen tekrar deneyin." }, 502);
  }
  if (err instanceof QrMenuStoreUnavailableError || err instanceof DataEnvironmentError) {
    return qrJson({ error: "QR menü kaydı şu an yapılamıyor: kayıt servisi kullanılamıyor." }, 503);
  }
  console.error(`[${where}] failed`, { error: (err as Error)?.message?.slice(0, 300) });
  return qrJson({ error: "İşlem tamamlanamadı. Lütfen tekrar deneyin." }, 500);
}
