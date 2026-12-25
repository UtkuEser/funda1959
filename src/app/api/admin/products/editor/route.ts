import { NextResponse } from "next/server";
import { EditorSaveError, saveEditor } from "@/lib/catalog/editor";
import { productErrorBody, productErrorResponse, productGate, productJson } from "@/lib/catalog/http";
import { ProductRefusedError } from "@/lib/catalog/store";

export const dynamic = "force-dynamic";

/**
 * POST { id, from, to } — saves the changed fields of a product;
 * POST { clientRequestId, to } — makes a new one (once per id).
 * `to`: the changed fields only, `from`: what the screen showed for them.
 * Answer: { ok, state, duplicate }. A field changed by somebody else -> 409
 * with its name (`field`) and the product as it is now (`state`); nothing is
 * stored. Merkez only, test data only (D46).
 */
export async function POST(request: Request) {
  const gate = await productGate(request, { write: true });
  if (gate instanceof NextResponse) return gate;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return productJson({ error: "Geçersiz istek." }, 400);
  try {
    const saved = await saveEditor(gate.scope, body);
    return productJson({ ok: true, ...saved }, saved.duplicate || body.id ? 200 : 201);
  } catch (err) {
    if (!(err instanceof EditorSaveError)) return productErrorResponse(err, "api/admin/products/editor");
    const { status, body: answer } = productErrorBody(err.reason, "api/admin/products/editor");
    const field = err.reason instanceof ProductRefusedError ? err.reason.field : null;
    return productJson({ ...answer, ...(field ? { field } : {}), state: err.state }, status);
  }
}
