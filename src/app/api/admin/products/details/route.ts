import { NextResponse } from "next/server";
import { checkDetails } from "@/lib/catalog/allergens";
import { extrasErrorResponse, extrasGate, extrasJson, productKnown } from "@/lib/catalog/extras-admin";
import { ExtrasNotReadyError, listTags, readProductExtras, saveProductExtras } from "@/lib/catalog/extras";
import { invalidateCatalog } from "@/lib/catalog/server";
import { isTagId } from "@/lib/catalog/tags";

export const dynamic = "force-dynamic";

/**
 * GET ?id=… — a product's ingredients, allergens, product code and label
 * (migration 0018), with the label list. `ready: false` = 0018 isn't applied
 * (the panel then disables saving and says why).
 * Merkez only; closed on Production like product management.
 */
export async function GET(request: Request) {
  const gate = await extrasGate(request, { write: false });
  if (gate instanceof NextResponse) return gate;
  const id = new URL(request.url).searchParams.get("id");
  try {
    if (!(await productKnown(gate.scope, id))) return extrasJson({ error: "Ürün bulunamadı." }, 404);
    const [extras, tags] = await Promise.all([readProductExtras(id!), listTags()]);
    return extrasJson({ ready: true, extras, tags });
  } catch (err) {
    if (err instanceof ExtrasNotReadyError) return extrasJson({ ready: false, extras: null, tags: [] });
    return extrasErrorResponse(err, "api/admin/products/details");
  }
}

/**
 * PUT { productId, expectedVersion, details?, tagId? } — saves them in one
 * step. `details` left out = unchanged; `tagId` left out = unchanged, null =
 * etiketsiz. A stale `expectedVersion` -> 409 (nothing saved).
 */
export async function PUT(request: Request) {
  const gate = await extrasGate(request, { write: true });
  if (gate instanceof NextResponse) return gate;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return extrasJson({ error: "Geçersiz istek." }, 400);
  }
  const expectedVersion = typeof body.expectedVersion === "number" && Number.isInteger(body.expectedVersion) && body.expectedVersion >= 0 ? body.expectedVersion : null;
  if (expectedVersion === null) return extrasJson({ error: "Geçersiz istek." }, 400);

  let details;
  if (body.details !== undefined) {
    const checked = checkDetails(body.details);
    if (!checked.ok) return extrasJson({ error: "Lütfen işaretli alanları düzeltin.", fields: checked.errors }, 400);
    details = checked.value;
  }
  const tagId = body.tagId === undefined ? undefined : body.tagId === null ? null : isTagId(body.tagId) ? body.tagId : false;
  if (tagId === false) return extrasJson({ error: "Etiket geçersiz." }, 400);
  if (details === undefined && tagId === undefined) return extrasJson({ error: "Kaydedilecek bir değişiklik yok." }, 400);

  try {
    if (!(await productKnown(gate.scope, body.productId))) return extrasJson({ error: "Ürün bulunamadı." }, 404);
    const extras = await saveProductExtras(gate.actor, body.productId as string, { expectedVersion, details, tagId });
    invalidateCatalog();
    return extrasJson({ ok: true, extras });
  } catch (err) {
    return extrasErrorResponse(err, "api/admin/products/details");
  }
}
