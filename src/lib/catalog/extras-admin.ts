/**
 * The panel side of product details and labels (0018): the gate every API
 * runs, input checks, and error answers. Server-only.
 *   1. closed on this deployment (Production, like product management) -> 503;
 *   2. no admin session -> 401; a branch account -> 403 (Merkez only);
 *   3. writes: another origin -> 403; no store / wrong database -> 503.
 */

import { NextResponse } from "next/server";
import { resolveAdminScope, type AdminScope } from "../admin/access";
import { isSameOrigin } from "../customer-auth/next";
import { catalogWithHidden } from "../data";
import { PersistenceUnavailableError, assertPersistentWrite, logPersistenceRefusal } from "../persistence";
import { DataEnvironmentError } from "../supabase-server";
import { getProduct } from "./admin";
import { isProductManagementOpen } from "./config";
import {
  ExtrasNotReadyError,
  ExtrasRefusedError,
  ExtrasUnavailableError,
  extrasMode,
  extrasRefusalMessage,
  type ExtrasActor,
} from "./extras";
import { ProductNotReadyError } from "./store";
import { isDetailProductId } from "./tags";

const NO_STORE = { "Cache-Control": "no-store" };

export function extrasJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export const EXTRAS_NOT_READY = "Ürün detayları ve etiketler için veritabanı tabloları henüz kurulmadı (migration 0018). Hiçbir şey kaydedilmedi.";

export async function extrasGate(request: Request, { write }: { write: boolean }): Promise<{ scope: AdminScope; actor: ExtrasActor } | NextResponse> {
  if (!isProductManagementOpen()) return extrasJson({ error: "Ürün yönetimi bu ortamda kapalı." }, 503);
  const scope = await resolveAdminScope();
  if (!scope) return extrasJson({ error: "Oturum açmanız gerekiyor." }, 401);
  if (scope.user.role !== "SUPER_ADMIN") return extrasJson({ error: "Bu işlem yalnızca Merkez yönetimine açık." }, 403);
  if (write) {
    if (!isSameOrigin(request)) return extrasJson({ error: "Geçersiz istek." }, 403);
    if (extrasMode() === "none") return extrasJson({ error: "Bu ortamda kayıt için veritabanı bağlantısı yok." }, 503);
    if (extrasMode() === "database") {
      try {
        await assertPersistentWrite("products");
      } catch (err) {
        if (!(err instanceof PersistenceUnavailableError)) throw err;
        logPersistenceRefusal(err, { by: scope.user.name });
        return extrasJson({ error: err.userMessage }, 503);
      }
    }
  }
  return { scope, actor: { account: "merkez", name: scope.user.name } };
}

/** Is this a product the panel may give details / a label to? (a code product, or a panel product that exists) */
export async function productKnown(scope: AdminScope, productId: unknown): Promise<boolean> {
  if (!isDetailProductId(productId)) return false;
  if (/^p[0-9]+$/.test(productId)) return catalogWithHidden().some((p) => p.id === productId);
  if (extrasMode() !== "database") return true; // no product table to ask (local design work)
  try {
    return (await getProduct(scope, productId)) !== null;
  } catch (err) {
    if (err instanceof ProductNotReadyError) return false;
    throw err;
  }
}

export function extrasErrorResponse(err: unknown, where: string): NextResponse {
  if (err instanceof ExtrasRefusedError) {
    const conflict = ["version_conflict", "code_taken", "name_taken", "badge_protected", "badges_not_ready"].includes(err.code);
    const status = err.code === "forbidden" ? 403 : conflict ? 409 : err.code === "tag_not_found" ? 404 : 400;
    return extrasJson({ error: extrasRefusalMessage(err.code), code: err.code }, status);
  }
  if (err instanceof ExtrasNotReadyError) return extrasJson({ error: EXTRAS_NOT_READY, code: "not_ready" }, 503);
  if (err instanceof ExtrasUnavailableError || err instanceof DataEnvironmentError) {
    return extrasJson({ error: "Kayıt şu an yapılamıyor: kayıt servisi kullanılamıyor." }, 503);
  }
  console.error(`[${where}] failed`, { error: (err as Error)?.message?.slice(0, 300) });
  return extrasJson({ error: "İşlem tamamlanamadı. Lütfen tekrar deneyin." }, 500);
}
