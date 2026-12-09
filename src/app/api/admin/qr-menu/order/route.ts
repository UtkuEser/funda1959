import { NextResponse } from "next/server";
import { reorder } from "@/lib/qr-menu/admin";
import { qrJson, qrMenuErrorResponse, qrMenuGate } from "@/lib/qr-menu/http";

export const dynamic = "force-dynamic";

/**
 * POST { kind: "sections" | "categories" | "items", categoryId?, ids: [...] } — the full
 * new order of the main categories, the categories, or of one category's items (Merkez only). The
 * list must name exactly the current entries; the answer is the saved state.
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
    return qrJson({ ok: true, ...(await reorder(gate.scope, body)) });
  } catch (err) {
    return qrMenuErrorResponse(err, "api/admin/qr-menu/order");
  }
}
