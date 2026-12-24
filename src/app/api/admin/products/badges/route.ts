import { NextResponse } from "next/server";
import { readProductBadges, saveProductBadges, type BadgeChanges } from "@/lib/catalog/badges";
import { ExtrasNotReadyError, listTags } from "@/lib/catalog/extras";
import { extrasErrorResponse, extrasGate, extrasJson, productKnown } from "@/lib/catalog/extras-admin";
import { invalidateCatalog } from "@/lib/catalog/server";
import { isWorldCountry, WORLD_NOTE_MAX } from "@/lib/catalog/world-flavours";

export const dynamic = "force-dynamic";

/**
 * A product's badges ("Ürün Rozetleri") — Merkez only; closed on Production
 * like product management.
 *
 * GET ?id=… -> { ready, full, badges, off } — `full: false` = migration 0028
 * isn't applied (a country can't be stored yet); `off`: badges switched off
 * for the whole shop (given to products, shown nowhere).
 */
export async function GET(request: Request) {
  const gate = await extrasGate(request, { write: false });
  if (gate instanceof NextResponse) return gate;
  const id = new URL(request.url).searchParams.get("id");
  try {
    if (!(await productKnown(gate.scope, id))) return extrasJson({ error: "Ürün bulunamadı." }, 404);
    const [read, tags] = await Promise.all([readProductBadges(id!), listTags()]);
    return extrasJson({ ready: true, ...read, off: tags.flatMap((t) => (t.mark && !t.active ? [t.mark] : [])) });
  } catch (err) {
    if (err instanceof ExtrasNotReadyError) return extrasJson({ ready: false });
    return extrasErrorResponse(err, "api/admin/products/badges");
  }
}

const INVALID = "Rozet bilgisi geçersiz; alanları kontrol edin.";

function readChanges(body: Record<string, unknown>): BadgeChanges | { error: string } {
  const out: BadgeChanges = {};
  for (const key of ["chef", "bestseller"] as const) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== "boolean") return { error: INVALID };
    out[key] = body[key];
  }
  if (body.world === null) out.world = null;
  else if (body.world !== undefined) {
    if (typeof body.world !== "object") return { error: INVALID };
    const { country, note } = body.world as { country?: unknown; note?: unknown };
    if (!isWorldCountry(country)) return { error: "Dünya Lezzetleri rozeti için ülke seçin." };
    if (note !== undefined && note !== null && typeof note !== "string") return { error: INVALID };
    const text = typeof note === "string" ? note.replace(/\s+/g, " ").trim() : note;
    if (typeof text === "string" && text.length > WORLD_NOTE_MAX) return { error: `Hikâye satırı en fazla ${WORLD_NOTE_MAX} karakter olabilir.` };
    out.world = { country, ...(text === undefined ? {} : { note: text || null }) };
  }
  return out;
}

/**
 * PUT { productId, stamp, chef?, bestseller?, world?: null | { country, note? } }
 * — saves only the badges named here (nothing else of the product). A stale
 * `stamp` -> 409, nothing saved.
 */
export async function PUT(request: Request) {
  const gate = await extrasGate(request, { write: true });
  if (gate instanceof NextResponse) return gate;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || typeof body.stamp !== "string" || body.stamp.length > 64) return extrasJson({ error: "Geçersiz istek." }, 400);
  const changes = readChanges(body);
  if ("error" in changes) return extrasJson({ error: changes.error }, 400);
  if (Object.keys(changes).length === 0) return extrasJson({ error: "Kaydedilecek bir değişiklik yok." }, 400);
  try {
    if (!(await productKnown(gate.scope, body.productId))) return extrasJson({ error: "Ürün bulunamadı." }, 404);
    const badges = await saveProductBadges(gate.actor, body.productId as string, body.stamp, changes);
    invalidateCatalog();
    return extrasJson({ ok: true, badges });
  } catch (err) {
    return extrasErrorResponse(err, "api/admin/products/badges");
  }
}
