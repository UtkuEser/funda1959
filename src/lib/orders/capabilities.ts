import { isSupabaseConfigured, supabaseRest } from "@/lib/supabase-server";

/**
 * Is migration 0021 (order codes, "başkasına gönderiyorum", invoice, code
 * search) in the connected database? Before it, create_order (0011) would
 * silently drop the recipient and the invoice — so the checkout hides those
 * sections and POST /api/orders refuses them, and the admin search accepts
 * only whole codes. Without Supabase (local in-memory store) everything is
 * supported. Read with the service role from `order_code_prefixes` (0021);
 * a positive answer is kept, a negative one is asked again after a minute.
 */
let known: { ok: boolean; at: number } | null = null;
const RECHECK_MS = 60_000;

export async function orderExtrasSupported(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  if (known && (known.ok || Date.now() - known.at < RECHECK_MS)) return known.ok;
  let ok = false;
  try {
    await supabaseRest<unknown[]>("/order_code_prefixes?select=branch_slug&limit=1");
    ok = true;
  } catch {
    ok = false;
  }
  known = { ok, at: Date.now() };
  return ok;
}

export const ORDER_EXTRAS_UNAVAILABLE =
  "Alıcı ve kurumsal fatura bilgileri şu an kaydedilemiyor; siparişiniz alınmadı. Lütfen bu alanlar olmadan tekrar deneyin.";

/** the request carries something only 0021 can store */
export function requestNeedsExtras(body: unknown): boolean {
  const b = (body ?? {}) as Record<string, unknown>;
  const inv = b.invoice as Record<string, unknown> | null | undefined;
  return b.recipient != null || (inv != null && inv.type !== "individual");
}
