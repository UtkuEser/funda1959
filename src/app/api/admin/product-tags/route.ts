import { NextResponse } from "next/server";
import { extrasErrorResponse, extrasGate, extrasJson } from "@/lib/catalog/extras-admin";
import { deleteTag, ExtrasNotReadyError, listTags, multiTagsSupported, saveTag } from "@/lib/catalog/extras";
import { invalidateCatalog } from "@/lib/catalog/server";
import { checkTagName, isTagId } from "@/lib/catalog/tags";

export const dynamic = "force-dynamic";

/**
 * Premium product labels (0018) — Merkez only; closed on Production.
 *   GET                      every label (active or not) with its product count
 *   POST   { name }          a new label
 *   PATCH  { id, name?, active? }  rename / (de)activate (an inactive label stays on its products, shown nowhere)
 *   DELETE { id }            the label and its assignments; products are never deleted
 */
export async function GET(request: Request) {
  const gate = await extrasGate(request, { write: false });
  if (gate instanceof NextResponse) return gate;
  try {
    const [tags, multi] = await Promise.all([listTags(), multiTagsSupported()]);
    return extrasJson({ ready: true, multi, tags });
  } catch (err) {
    if (err instanceof ExtrasNotReadyError) return extrasJson({ ready: false, tags: [] });
    return extrasErrorResponse(err, "api/admin/product-tags");
  }
}

async function body(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = (await request.json()) as unknown;
    return b && typeof b === "object" ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const gate = await extrasGate(request, { write: true });
  if (gate instanceof NextResponse) return gate;
  const b = await body(request);
  const name = checkTagName(b?.name);
  if (!name.ok) return extrasJson({ error: name.error, fields: { name: name.error } }, 400);
  try {
    const tag = await saveTag(gate.actor, { name: name.name });
    return extrasJson({ ok: true, tag, tags: await listTags() });
  } catch (err) {
    return extrasErrorResponse(err, "api/admin/product-tags");
  }
}

export async function PATCH(request: Request) {
  const gate = await extrasGate(request, { write: true });
  if (gate instanceof NextResponse) return gate;
  const b = await body(request);
  if (!b || !isTagId(b.id)) return extrasJson({ error: "Etiket geçersiz." }, 400);
  let name: string | undefined;
  if (b.name !== undefined) {
    const checked = checkTagName(b.name);
    if (!checked.ok) return extrasJson({ error: checked.error, fields: { name: checked.error } }, 400);
    name = checked.name;
  }
  if (b.active !== undefined && typeof b.active !== "boolean") return extrasJson({ error: "Geçersiz istek." }, 400);
  if (name === undefined && b.active === undefined) return extrasJson({ error: "Kaydedilecek bir değişiklik yok." }, 400);
  try {
    const tag = await saveTag(gate.actor, { id: b.id, name, active: b.active as boolean | undefined });
    invalidateCatalog();
    return extrasJson({ ok: true, tag, tags: await listTags() });
  } catch (err) {
    return extrasErrorResponse(err, "api/admin/product-tags");
  }
}

export async function DELETE(request: Request) {
  const gate = await extrasGate(request, { write: true });
  if (gate instanceof NextResponse) return gate;
  const b = await body(request);
  if (!b || !isTagId(b.id)) return extrasJson({ error: "Etiket geçersiz." }, 400);
  try {
    const removed = await deleteTag(gate.actor, b.id);
    invalidateCatalog();
    return extrasJson({ ok: true, removedFromProducts: removed, tags: await listTags() });
  } catch (err) {
    return extrasErrorResponse(err, "api/admin/product-tags");
  }
}
