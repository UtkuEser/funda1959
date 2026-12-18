import { NextResponse } from "next/server";
import { productErrorResponse, productGate, productJson } from "@/lib/catalog/http";
import {
  commitImport,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_STORED_BYTES,
  importOptionsFrom,
  ImportFileChangedError,
  ImportNeedsApprovalError,
  ImportPricesUnavailableError,
  previewImport,
  XlsxError,
} from "@/lib/catalog/import";
import { invalidateCatalog } from "@/lib/catalog/server";
import { importStorage, isImportPath } from "@/lib/catalog/storage";

export const dynamic = "force-dynamic";

/**
 * "Excel'den Ürün Yükle" (D48). Merkez only, test data only (D46).
 *   multipart/form-data { file, digest?, approveUpdates? } — a file up to 4 MB;
 *   JSON { path, digest?, approveUpdates? } — a bigger file already uploaded
 *     to the private "product-imports" bucket (see ./upload).
 *   mode=preview  checks the file row by row; writes nothing.
 *   mode=commit   writes the valid rows of the SAME file (`digest` from the
 *                 preview). Rows that update existing products are written
 *                 only with approveUpdates; the answer lists every row.
 * Options (both modes, the same for preview and commit): limit (first N
 * products), newStock ("active" | "passive": a new product's branch stock),
 * publishNew (publish a complete new product right away).
 */
export async function POST(request: Request) {
  // the mode decides whether this is a write (origin + database checks)
  const mode = new URL(request.url).searchParams.get("mode");
  if (mode !== "preview" && mode !== "commit") return productJson({ error: "Geçersiz istek." }, 400);
  const gate = await productGate(request, { write: mode === "commit" });
  if (gate instanceof NextResponse) return gate;

  let bytes: Uint8Array;
  let digest: unknown;
  let approveUpdates = false;
  let options = importOptionsFrom({});
  let storedPath: string | null = null;
  try {
    if ((request.headers.get("content-type") ?? "").includes("application/json")) {
      const body = (await request.json()) as { path?: unknown; digest?: unknown; approveUpdates?: unknown; limit?: unknown; newStock?: unknown; publishNew?: unknown };
      if (!isImportPath(body.path)) return productJson({ error: "Geçersiz istek." }, 400);
      storedPath = body.path;
      digest = body.digest;
      approveUpdates = body.approveUpdates === true;
      options = importOptionsFrom(body);
      const stored = await importStorage.download(storedPath, IMPORT_MAX_STORED_BYTES);
      if (!stored) return productJson({ error: "Yüklenen Excel dosyası bulunamadı; dosyayı yeniden seçin." }, 404);
      bytes = stored;
    } else {
      const declared = Number(request.headers.get("content-length") ?? 0);
      if (declared > IMPORT_MAX_BYTES + 64 * 1024) return productJson({ error: "Excel dosyası doğrudan en fazla 4 MB gönderilebilir." }, 413);
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        return productJson({ error: "Geçersiz istek." }, 400);
      }
      const file = form.get("file");
      if (!(file instanceof File)) return productJson({ error: "Excel dosyası seçin." }, 400);
      if (file.size > IMPORT_MAX_BYTES) return productJson({ error: "Excel dosyası doğrudan en fazla 4 MB gönderilebilir." }, 413);
      if (!/\.xlsx$/i.test(file.name)) return productJson({ error: "Yalnızca .xlsx dosyası yüklenebilir." }, 400);
      digest = form.get("digest");
      approveUpdates = form.get("approveUpdates") === "1";
      options = importOptionsFrom({ limit: form.get("limit"), newStock: form.get("newStock"), publishNew: form.get("publishNew") });
      bytes = new Uint8Array(await file.arrayBuffer());
    }
  } catch (err) {
    if (err instanceof SyntaxError) return productJson({ error: "Geçersiz istek." }, 400);
    return productErrorResponse(err, `api/admin/products/import ${mode} read`);
  }

  try {
    if (mode === "preview") return productJson({ ok: true, preview: await previewImport(gate.scope, bytes, options) });
    const result = await commitImport(gate.scope, bytes, digest, approveUpdates, options);
    invalidateCatalog();
    if (storedPath) await importStorage.remove(storedPath).catch((e) => console.error("[catalog import] stored file not removed", (e as Error).message));
    return productJson({ ok: true, ...result });
  } catch (err) {
    if (err instanceof ImportFileChangedError) return productJson({ error: "Dosya önizlemeden sonra değişti; dosyayı yeniden seçin. Hiçbir şey kaydedilmedi." }, 409);
    if (err instanceof ImportNeedsApprovalError) return productJson({ error: "Mevcut ürünleri güncelleyen satırlar var; önizlemedeki değişiklikleri onaylayın. Hiçbir şey kaydedilmedi." }, 409);
    if (err instanceof ImportPricesUnavailableError) return productJson({ error: "Fiyat bilgisi şu an alınamıyor; içe aktarma yapılmadı. Lütfen tekrar deneyin." }, 503);
    if (err instanceof XlsxError) return productJson({ error: `${err.message} Hiçbir şey kaydedilmedi.` }, 400);
    return productErrorResponse(err, `api/admin/products/import ${mode}`);
  }
}
