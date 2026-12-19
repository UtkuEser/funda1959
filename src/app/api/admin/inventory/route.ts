import { refreshInventory } from "@/lib/inventory/server-init";
import { refreshCatalog } from "@/lib/catalog/server";
import { NextResponse } from "next/server";
import { resolveAdminScope } from "@/lib/admin/access";
import { getBranch } from "@/lib/branch";
import { listBranches } from "@/lib/branch";
import { InventoryStoreError, getInventoryRepository, saveInventoryStatuses, type BranchStockWrite } from "@/lib/inventory";
import { inventoryStoreKind } from "@/lib/inventory/overrides";
import { getStockView } from "@/lib/inventory/stock-view";
import { PersistenceUnavailableError, assertPersistentWrite, logPersistenceRefusal } from "@/lib/persistence";

export const dynamic = "force-dynamic";

/**
 * Branch stock status (Şube Stokları). Scope comes from the signed session
 * cookie on every request — never from a client field: Merkez Yönetim may
 * change any real branch, a branch manager only their own.
 * `branchId` must be a real branch id — "", "all", "Tümü" are rejected.
 */
async function authorize(branchId: string) {
  const scope = await resolveAdminScope();
  if (!scope) return { ok: false as const, status: 401, error: "Oturum açmanız gerekiyor." };
  if (!getBranch(branchId)) return { ok: false as const, status: 400, error: "Geçerli bir şube seçin." };
  const allowed = scope.authorizedBranchIds ? scope.authorizedBranchIds.includes(branchId) : true;
  return allowed ? { ok: true as const, scope } : { ok: false as const, status: 403, error: "Bu şube için yetkiniz yok." };
}

/** Every branch in the list must pass `authorize` — the first refusal answers. */
async function authorizeAll(branchIds: string[]) {
  let last: Awaited<ReturnType<typeof authorize>> | null = null;
  for (const id of branchIds) {
    last = await authorize(id);
    if (!last.ok) return last;
  }
  return last ?? { ok: false as const, status: 400, error: "Geçerli bir şube seçin." };
}

/**
 * GET ?branch=<id> — one branch's product rows; ?branch=all — Merkez's
 * "Tümü" view, every branch side by side (each still its own status).
 * Read fresh from the store.
 */
export async function GET(request: Request) {
  const wanted = new URL(request.url).searchParams.get("branch") ?? "";
  const branchIds = wanted === "all" ? listBranches().map((b) => b.id) : [wanted];
  const auth = await authorizeAll(branchIds);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  // published panel products (D45) are listed too
  const [stock] = await Promise.allSettled([refreshInventory({ strict: true }), refreshCatalog()]);
  if (stock.status === "rejected") {
    return NextResponse.json({ error: "Stok durumları şu an okunamadı. Lütfen tekrar deneyin." }, { status: 503 });
  }
  return NextResponse.json(getStockView(branchIds));
}

type PatchBody = {
  /** default branch for updates that name none (the single-branch screen) */
  branchId?: unknown;
  updates?: { branchId?: unknown; productId?: unknown; active?: unknown }[];
  /** the branches the screen shows — the answer carries their rows */
  viewBranchIds?: unknown;
};

/**
 * PATCH { updates: [{ branchId, productId, active: boolean }], viewBranchIds? }
 * — one or many rows of one or several branches; `branchId` at the top is the
 * default for rows that name none. Every branch is authorized on its own.
 * All-or-nothing across every branch: an invalid row rejects the request; a
 * failed save changes nothing. Customers see only the effect (passive ->
 * earliest delivery tomorrow); the product's publish state is never touched.
 */
export async function PATCH(request: Request) {
  let body: PatchBody;
  try {
    body = (await request.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  }

  const defaultBranch = typeof body.branchId === "string" ? body.branchId : "";
  const updates = Array.isArray(body.updates) ? body.updates : [];
  if (updates.length === 0 || updates.length > 1500) {
    return NextResponse.json({ error: "Güncellenecek ürün yok." }, { status: 400 });
  }
  const branchOf = (u: { branchId?: unknown }) => (typeof u.branchId === "string" ? u.branchId : defaultBranch);
  const viewBranchIds = Array.isArray(body.viewBranchIds) && body.viewBranchIds.every((b) => typeof b === "string")
    ? [...new Set(body.viewBranchIds as string[])]
    : [];
  const touched = [...new Set(updates.map(branchOf))];
  // a real branch id on every row ("", "all", "Tümü" are refused), each within the session's scope
  const auth = await authorizeAll([...new Set([...touched, ...viewBranchIds])]);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  // a published panel product (D45) is one of the branch's products too
  await refreshCatalog();
  const repo = getInventoryRepository();
  const rows: BranchStockWrite[] = [];
  const seen = new Set<string>();
  for (const u of updates) {
    const branchId = branchOf(u);
    const productId = typeof u.productId === "string" ? u.productId : "";
    const bp = productId ? repo.get(branchId, productId) : null;
    // `bp.active` = the branch carries this (published) product — not the stock switch
    if (!bp || !bp.active) return NextResponse.json({ error: "Bu şubede tanımlı olmayan bir ürün seçildi." }, { status: 400 });
    if (typeof u.active !== "boolean") return NextResponse.json({ error: "Geçersiz aktiflik değeri." }, { status: 400 });
    if (seen.has(`${branchId}:${productId}`)) continue;
    seen.add(`${branchId}:${productId}`);
    rows.push({ branchId, productId, active: u.active });
  }

  // never a write that only looks saved: wrong/missing database -> 503
  try {
    await assertPersistentWrite("inventory");
  } catch (err) {
    if (!(err instanceof PersistenceUnavailableError)) throw err;
    logPersistenceRefusal(err, { branchIds: touched, productIds: rows.map((r) => r.productId), by: auth.scope.user.name });
    return NextResponse.json({ error: err.userMessage }, { status: 503 });
  }

  try {
    await saveInventoryStatuses(rows, auth.scope.user.name);
  } catch (err) {
    // technical detail stays in the server log; the panel gets a plain message
    const code = err instanceof InventoryStoreError ? err.code : "UNKNOWN";
    console.error("[inventory] save failed", {
      store: inventoryStoreKind(),
      code,
      branchIds: touched,
      productIds: rows.map((r) => r.productId),
      by: auth.scope.user.name,
      error: (err as Error).message,
    });
    return code === "NOT_CONFIGURED"
      ? NextResponse.json({ error: "Kayıt servisi yapılandırılmamış; değişiklik kaydedilmedi." }, { status: 503 })
      : NextResponse.json({ error: "Değişiklik kaydedilemedi." }, { status: 500 });
  }

  // answer with what the store now holds
  try {
    await refreshInventory({ strict: true });
  } catch {
    /* the save succeeded; memory already carries it */
  }
  return NextResponse.json({ ok: true, updated: rows.length, ...getStockView(viewBranchIds.length > 0 ? viewBranchIds : touched) });
}
