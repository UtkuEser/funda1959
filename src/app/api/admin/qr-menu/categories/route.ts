import { NextResponse } from "next/server";
import { saveCategory } from "@/lib/qr-menu/admin";
import { qrJson, qrMenuErrorResponse, qrMenuGate } from "@/lib/qr-menu/http";

export const dynamic = "force-dynamic";

/**
 * POST { id?, expectedVersion?, clientRequestId?, name, isPublished, sectionId? } —
 * create (no id; the same clientRequestId again returns the first row) or
 * update a QR menu category (Merkez only). The answer is the saved state.
 */
export async function POST(request: Request) {
  const gate = await qrMenuGate(request, { write: true });
  if (gate instanceof NextResponse) return gate;

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return qrJson({ error: "Geçersiz istek." }, 400);
  }

  try {
    const saved = await saveCategory(gate.scope, body);
    return qrJson({ ok: true, ...saved }, body.id ? 200 : saved.duplicate ? 200 : 201);
  } catch (err) {
    return qrMenuErrorResponse(err, "api/admin/qr-menu/categories");
  }
}
