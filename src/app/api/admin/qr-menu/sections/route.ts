import { NextResponse } from "next/server";
import { saveSection } from "@/lib/qr-menu/admin";
import { qrJson, qrMenuErrorResponse, qrMenuGate, readPhotoForm } from "@/lib/qr-menu/http";

export const dynamic = "force-dynamic";

/**
 * POST multipart/form-data:
 *   payload — JSON { id?, expectedVersion?, clientRequestId?, name, isPublished,
 *             image: "keep" | "set" | "remove" }
 *   file    — the opening page photo, only with image "set"
 * Creates or updates a main category (ana kategori) in one step (Merkez only).
 * The address (/qr-menu/<slug>) is set on create and stays after a rename.
 */
export async function POST(request: Request) {
  const gate = await qrMenuGate(request, { write: true });
  if (gate instanceof NextResponse) return gate;

  const form = await readPhotoForm(request);
  if (form instanceof NextResponse) return form;

  try {
    const saved = await saveSection(gate.scope, form.payload, form.image);
    return qrJson({ ok: true, ...saved }, form.payload.id ? 200 : saved.duplicate ? 200 : 201);
  } catch (err) {
    return qrMenuErrorResponse(err, "api/admin/qr-menu/sections");
  }
}
