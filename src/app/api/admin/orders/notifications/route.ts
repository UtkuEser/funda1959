import "@/lib/orders/server-init";
import { NextResponse } from "next/server";
import { resolveAdminScope } from "@/lib/admin/access";
import { getBranch } from "@/lib/branch";
import { getOrderRepository } from "@/lib/orders";

export const dynamic = "force-dynamic";

/** newest orders read per poll; the pending count comes from the whole list */
const WINDOW = 100;

/**
 * GET — the orders waiting for confirmation ("new"), for the panel's sound
 * and on-screen notifications. The scope comes from the signed session only:
 * a branch account sees its own branch's orders, Merkez every branch. No
 * customer details are sent — order number, branch, time, type and total.
 * Polled by the open admin tab (one tab per browser, see OrderNotifier).
 */
export async function GET() {
  const scope = await resolveAdminScope();
  if (!scope) return NextResponse.json({ error: "Oturum açmanız gerekiyor." }, { status: 401, headers: { "Cache-Control": "no-store" } });

  try {
    const page = await getOrderRepository().list({ branchIds: scope.authorizedBranchIds, limit: WINDOW, offset: 0 });
    const orders = page.rows
      .filter((o) => o.orderStatus === "new")
      .map((o) => ({
        orderNumber: o.orderNumber,
        branchId: o.branchId,
        branchName: (o.branchId ? getBranch(o.branchId)?.name.replace("Funda 1959 ", "") : null) ?? "Şube belirtilmedi",
        fulfillmentType: o.fulfillmentType,
        deliveryDate: o.deliveryDate,
        deliverySlot: o.deliverySlot,
        total: o.total,
        createdAt: o.createdAt,
      }));
    return NextResponse.json(
      { ok: true, pending: page.statusCounts.new ?? orders.length, orders, at: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[admin] order notifications read failed", (err as Error)?.message);
    return NextResponse.json({ error: "Siparişler şu an okunamıyor." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
