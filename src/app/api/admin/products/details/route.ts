import { NextResponse } from "next/server";
import { checkDetails } from "@/lib/catalog/allergens";
import { extrasErrorResponse, extrasGate, extrasJson, productKnown } from "@/lib/catalog/extras-admin";
import { ExtrasNotReadyError, listTags, multiTagsSupported, readProductExtras, saveProductExtras } from "@/lib/catalog/extras";
import { invalidateCatalog } from "@/lib/catalog/server";
import { isTagId } from "@/lib/catalog/tags";

export const dynamic = "force-dynamic";

/**
 * GET ?id=… — a product's ingredients, allergens, product code and label
 * (migration 0018), with the label list. `ready: false` = 0018 isn't applied
 * (the panel then disables saving and says why); `multi: false` = 0023 isn't
 * applied (one label per product at most).
 * Merkez only; closed on Production like product management.
 */
export async function GET(request: Request) {
  const gate = await extrasGate(request, { write: false });
  if (gate instanceof NextResponse) return gate;
  const id = new URL(request.url).searchParams.get("id");
  try {
    if (!(await productKnown(gate.scope, id))) return extrasJson({ error: "Ürün bulunamadı." }, 404);
    const [extras, tags, multi] = await Promise.all([readProductExtras(id!), listTags(), multiTagsSupported()]);
    return extrasJson({ ready: true, multi, extras, tags });
  } catch (err) {
    if (err instanceof ExtrasNotReadyError) return extrasJson({ ready: false, extras: null, tags: [] });
    return extrasErrorResponse(err, "api/admin/products/details");
  }
}

/**
 * PUT { productId, expectedVersion, details?, labelIds? } — saves them in one
 * step. `details` left out = unchanged; `labelIds` (the text labels) left out =
 * unchanged, [] = none. The three badges are saved on their own
 * (/api/admin/products/badges) and stay as they are here. A stale
 * `expectedVersion` -> 409 (nothing saved).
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
  const labelIds =
    body.labelIds === undefined ? undefined : Array.isArray(body.labelIds) && body.labelIds.length <= 20 && body.labelIds.every(isTagId) ? (body.labelIds as string[]) : false;
  if (labelIds === false) return extrasJson({ error: "Etiket geçersiz." }, 400);
  if (details === undefined && labelIds === undefined) return extrasJson({ error: "Kaydedilecek bir değişiklik yok." }, 400);

  try {
    if (!(await productKnown(gate.scope, body.productId))) return extrasJson({ error: "Ürün bulunamadı." }, 404);
    const extras = await saveProductExtras(gate.actor, body.productId as string, { expectedVersion, details, labelIds });
    invalidateCatalog();
    return extrasJson({ ok: true, extras });
  } catch (err) {
    return extrasErrorResponse(err, "api/admin/products/details");
  }
}
