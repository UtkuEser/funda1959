import { NextResponse } from "next/server";
import { toDeliveryContext, type DeliveryContext } from "@/lib/availability";
import { getQuickOrderPage, toQuickOrderQuery } from "@/lib/quick-order-server";

export const dynamic = "force-dynamic";

/**
 * POST { category, quick, query, availableToday, context, offset, limit } —
 * one page of the Hızlı Sipariş list (filtered, searched and paged over the
 * whole catalog on the server), each row with its current price, its order
 * mode and, for a resolved location, the engine's delivery verdict.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  const context = body.context && typeof body.context === "object" ? toDeliveryContext(body.context as Partial<DeliveryContext>) : null;
  const page = await getQuickOrderPage(toQuickOrderQuery(body, context));
  return NextResponse.json(page, { headers: { "Cache-Control": "no-store" } });
}
