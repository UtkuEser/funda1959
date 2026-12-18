import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { productErrorResponse, productGate, productJson } from "@/lib/catalog/http";
import { IMPORT_MAX_STORED_BYTES } from "@/lib/catalog/import";
import { importStorage } from "@/lib/catalog/storage";

export const dynamic = "force-dynamic";

/**
 * POST { size } — for an Excel file bigger than a request body (pictures):
 * a one-time address in the private "product-imports" bucket (0018) the
 * browser uploads it to. The preview / import then name the stored file.
 * Merkez only, test data only.
 */
export async function POST(request: Request) {
  const gate = await productGate(request, { write: true });
  if (gate instanceof NextResponse) return gate;
  let size = 0;
  try {
    size = Number(((await request.json()) as { size?: unknown }).size);
  } catch {
    return productJson({ error: "Geçersiz istek." }, 400);
  }
  if (!Number.isFinite(size) || size <= 0) return productJson({ error: "Geçersiz istek." }, 400);
  if (size > IMPORT_MAX_STORED_BYTES) return productJson({ error: "Excel dosyası en fazla 50 MB olabilir." }, 413);
  const path = `imports/${randomUUID()}.xlsx`;
  try {
    const uploadUrl = await importStorage.signUpload(path);
    return productJson({ ok: true, path, uploadUrl });
  } catch (err) {
    // 0018 not applied: the bucket doesn't exist
    if ((err as { status?: number }).status === 400 || (err as { status?: number }).status === 404) {
      return productJson({ error: "Büyük Excel dosyaları için depolama alanı kurulmadı (migration 0018). 4 MB’den küçük bir dosya yükleyin." }, 503);
    }
    return productErrorResponse(err, "api/admin/products/import/upload");
  }
}
