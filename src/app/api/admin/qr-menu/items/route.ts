import { NextResponse } from "next/server";
import { saveItem, type ImageChange } from "@/lib/qr-menu/admin";
import { qrJson, qrMenuErrorResponse, qrMenuGate } from "@/lib/qr-menu/http";
import { QR_IMAGE_RULES } from "@/lib/qr-menu/rules";

export const dynamic = "force-dynamic";

const TOO_BIG = "Görsel en fazla 4 MB olabilir.";

/**
 * POST multipart/form-data:
 *   payload — JSON { id?, expectedVersion?, clientRequestId?, categoryId, name,
 *             description, price, isPublished, position, image: "keep" | "set" | "remove" }
 *   file    — the photo, only with image "set"
 * Creates or updates a QR menu item in one step (Merkez only). The photo's
 * content is checked on the server before it is stored; nothing is saved
 * unless the whole save succeeds. The answer is the saved state.
 */
export async function POST(request: Request) {
  const gate = await qrMenuGate(request, { write: true });
  if (gate instanceof NextResponse) return gate;

  // refuse an oversized body before reading it (a little room for the fields)
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > QR_IMAGE_RULES.maxBytes + 64 * 1024) return qrJson({ error: TOO_BIG, fields: { image: TOO_BIG } }, 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return qrJson({ error: "Geçersiz istek." }, 400);
  }

  let payload: Record<string, unknown>;
  try {
    const raw = form.get("payload");
    const parsed: unknown = typeof raw === "string" ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    payload = parsed as Record<string, unknown>;
  } catch {
    return qrJson({ error: "Geçersiz istek." }, 400);
  }

  let image: ImageChange;
  if (payload.image === "set") {
    const file = form.get("file");
    if (!(file instanceof File)) return qrJson({ error: "Görsel seçin.", fields: { image: "Görsel seçin." } }, 400);
    if (file.size > QR_IMAGE_RULES.maxBytes) return qrJson({ error: TOO_BIG, fields: { image: TOO_BIG } }, 413);
    image = { kind: "set", bytes: new Uint8Array(await file.arrayBuffer()), declaredType: file.type || null };
  } else if (payload.image === "remove") {
    image = { kind: "remove" };
  } else {
    image = { kind: "keep" };
  }

  try {
    const saved = await saveItem(gate.scope, payload, image);
    return qrJson({ ok: true, ...saved }, payload.id ? 200 : saved.duplicate ? 200 : 201);
  } catch (err) {
    return qrMenuErrorResponse(err, "api/admin/qr-menu/items");
  }
}
