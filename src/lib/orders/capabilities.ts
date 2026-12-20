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

/**
 * Is migration 0026 (the short order flow, card message in the order lists)
 * in the connected database? Until it is, update_order_status (0011) still
 * walks Hazırlanıyor → Teslime Hazır, so the panel offers that long flow and
 * never a step the database would refuse. Asked with the service role through
 * the marker function order_flow_v2_supported() (0026); a positive answer is
 * kept, a negative one is asked again after a minute. Without Supabase (local
 * in-memory store) the short flow is used.
 */
let flowKnown: { ok: boolean; at: number } | null = null;

export async function orderFlowV2Supported(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  if (flowKnown && (flowKnown.ok || Date.now() - flowKnown.at < RECHECK_MS)) return flowKnown.ok;
  let ok = false;
  try {
    ok = (await supabaseRest<unknown>("/rpc/order_flow_v2_supported", { method: "POST", body: "{}" })) === true;
  } catch {
    ok = false;
  }
  flowKnown = { ok, at: Date.now() };
  return ok;
}
