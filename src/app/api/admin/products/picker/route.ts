import { NextResponse } from "next/server";
import { resolveAdminScope } from "@/lib/admin/access";
import { listPickerProducts } from "@/lib/catalog/picker";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * GET — every product (on sale or not), for choosing which ones a campaign
 * covers. Read only, Merkez only. Not behind the product-management switch:
 * campaigns are managed on every deployment.
 */
export async function GET() {
  const scope = await resolveAdminScope();
  if (!scope) return reply({ error: "Oturum açmanız gerekiyor." }, 401);
  if (scope.user.role !== "SUPER_ADMIN") return reply({ error: "Bu işlem için yetkiniz yok." }, 403);
  try {
    return reply({ products: await listPickerProducts() });
  } catch (err) {
    console.error("[catalog] product list for the panel could not be read", { error: (err as Error).message.slice(0, 200) });
    return reply({ error: "Ürün listesi şu an alınamadı. Lütfen tekrar deneyin." }, 502);
  }
}
