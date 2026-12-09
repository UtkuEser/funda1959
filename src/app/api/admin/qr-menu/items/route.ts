import { NextResponse } from "next/server";
import { saveItem } from "@/lib/qr-menu/admin";
import { qrJson, qrMenuErrorResponse, qrMenuGate, readPhotoForm } from "@/lib/qr-menu/http";

export const dynamic = "force-dynamic";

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

  const form = await readPhotoForm(request);
  if (form instanceof NextResponse) return form;

  try {
    const saved = await saveItem(gate.scope, form.payload, form.image);
    return qrJson({ ok: true, ...saved }, form.payload.id ? 200 : saved.duplicate ? 200 : 201);
  } catch (err) {
    return qrMenuErrorResponse(err, "api/admin/qr-menu/items");
  }
}
