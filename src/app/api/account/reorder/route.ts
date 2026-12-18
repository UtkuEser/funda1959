import { accountJsonRoute } from "@/lib/customer-auth/next";
import { reorderMemberOrder } from "@/lib/customer-auth/operations";

export const dynamic = "force-dynamic";

/**
 * POST /api/account/reorder — body `{ orderNumber }`: the signed-in member's
 * own past order as today's cart lines and what can no longer be added.
 * Nothing is ordered or charged (the browser adds the lines to the cart).
 */
export async function POST(request: Request) {
  return accountJsonRoute(request, reorderMemberOrder);
}
