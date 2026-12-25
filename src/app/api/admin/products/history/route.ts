import { NextResponse } from "next/server";
import { listBranches } from "@/lib/branch";
import { readChanges } from "@/lib/catalog/editor";
import { productErrorResponse, productGate, productJson } from "@/lib/catalog/http";

export const dynamic = "force-dynamic";

/**
 * GET ?id=…&before=… — "Değişiklik Geçmişi" of a product: who changed which
 * field when, the value before and after; newest first, `before` = the last
 * line already shown. `ready: false`: migration 0029 isn't applied, nothing
 * is logged yet. Merkez only.
 */
export async function GET(request: Request) {
  const gate = await productGate(request, { write: false });
  if (gate instanceof NextResponse) return gate;
  const params = new URL(request.url).searchParams;
  const before = Number(params.get("before"));
  const branches = Object.fromEntries(listBranches().map((b) => [b.id, b.name.replace("Funda 1959 ", "")]));
  try {
    const log = await readChanges(gate.scope, params.get("id") ?? "", Number.isSafeInteger(before) && before > 0 ? before : null, branches);
    return productJson(log ? { ready: true, ...log } : { ready: false, entries: [], more: false });
  } catch (err) {
    return productErrorResponse(err, "api/admin/products/history");
  }
}
