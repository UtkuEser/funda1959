import { NextResponse } from "next/server";
import { readAdminState } from "@/lib/qr-menu/admin";
import { qrJson, qrMenuErrorResponse, qrMenuGate } from "@/lib/qr-menu/http";

export const dynamic = "force-dynamic";

/** GET — every QR menu category and item, hidden ones too (Merkez only). */
export async function GET(request: Request) {
  const gate = await qrMenuGate(request, { write: false });
  if (gate instanceof NextResponse) return gate;
  try {
    const { state, mode } = await readAdminState(gate.scope);
    return qrJson({ ok: true, state, mode });
  } catch (err) {
    return qrMenuErrorResponse(err, "api/admin/qr-menu");
  }
}
