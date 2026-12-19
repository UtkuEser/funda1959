import { NextResponse } from "next/server";
import { authorizeBranches } from "@/lib/admin/branch-auth";
import { listBranches } from "@/lib/branch";
import { refreshSlotStatus } from "@/lib/delivery/slot-status-server";
import { SlotStoreError, saveSlotStatuses, slotStoreKind, type SlotStatusWrite } from "@/lib/delivery/slot-status";
import { getSlotView, slotDateRange } from "@/lib/delivery/slot-admin";
import { PersistenceUnavailableError, assertPersistentWrite, logPersistenceRefusal } from "@/lib/persistence";

export const dynamic = "force-dynamic";

/**
 * Teslimat Slotları — a branch's one-hour windows closed / reopened for a
 * date. Scope from the signed session (`authorizeBranches`): Merkez any
 * branch, a branch manager only their own; every branch in a request is
 * checked. Only windows the branch's schedule offers that day, inside its
 * opening hours and not yet started can change — the schedule itself, opening
 * hours and every other delivery rule stay as they are.
 */

const NOT_INSTALLED = "Teslimat saatleri tablosu bu veritabanında henüz kurulmadı (migration 0025); değişiklik kaydedilmedi.";
const isISODate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

function dateProblem(date: unknown): string | null {
  if (!isISODate(date)) return "Geçerli bir tarih seçin.";
  const { firstDate, lastDate } = slotDateRange();
  if (date < firstDate) return "Geçmiş bir günün teslimat saatleri değiştirilemez.";
  if (date > lastDate) return "Bu tarih henüz değiştirilemez (en fazla 60 gün ileri).";
  return null;
}

/** GET ?branch=<id>|all&date=YYYY-MM-DD — read fresh from the store. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const wanted = url.searchParams.get("branch") ?? "";
  const date = url.searchParams.get("date") ?? slotDateRange().firstDate;
  const branchIds = wanted === "all" ? listBranches().map((b) => b.id) : [wanted];
  const auth = await authorizeBranches(branchIds);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!isISODate(date)) return NextResponse.json({ error: "Geçerli bir tarih seçin." }, { status: 400 });
  try {
    await refreshSlotStatus({ strict: true });
  } catch {
    return NextResponse.json({ error: "Teslimat saatleri şu an okunamadı. Lütfen tekrar deneyin." }, { status: 503 });
  }
  return NextResponse.json(getSlotView(branchIds, date));
}

type PatchBody = {
  date?: unknown;
  updates?: { branchId?: unknown; startTime?: unknown; open?: unknown }[];
  /** the branches the screen shows — the answer carries their rows */
  viewBranchIds?: unknown;
};

/**
 * PATCH { date, updates: [{ branchId, startTime, open: boolean }], viewBranchIds? }
 * One or many windows of one or several branches, saved together (one
 * upsert — all or nothing). An invalid row rejects the whole request.
 */
export async function PATCH(request: Request) {
  let body: PatchBody;
  try {
    body = (await request.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  }
  const updates = Array.isArray(body.updates) ? body.updates : [];
  if (updates.length === 0 || updates.length > 500) return NextResponse.json({ error: "Güncellenecek saat yok." }, { status: 400 });

  const branchOf = (u: { branchId?: unknown }) => (typeof u.branchId === "string" ? u.branchId : "");
  const viewBranchIds =
    Array.isArray(body.viewBranchIds) && body.viewBranchIds.every((b) => typeof b === "string") ? [...new Set(body.viewBranchIds as string[])] : [];
  const touched = [...new Set(updates.map(branchOf))];
  const auth = await authorizeBranches([...new Set([...touched, ...viewBranchIds])]);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const problem = dateProblem(body.date);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const date = body.date as string;

  try {
    await refreshSlotStatus({ strict: true });
  } catch {
    return NextResponse.json({ error: "Teslimat saatleri şu an okunamadı; değişiklik kaydedilmedi." }, { status: 503 });
  }
  if (slotStoreKind() === "table-missing") return NextResponse.json({ error: NOT_INSTALLED }, { status: 503 });

  // what can change is read from the same view the panel shows
  const current = getSlotView(touched, date);
  const rows: SlotStatusWrite[] = [];
  const seen = new Set<string>();
  for (const u of updates) {
    const branchId = branchOf(u);
    if (!isTime(u.startTime) || typeof u.open !== "boolean") return NextResponse.json({ error: "Geçersiz saat değişikliği." }, { status: 400 });
    const cell = current.rows.find((r) => r.startTime === u.startTime)?.byBranch[branchId];
    if (!cell?.editable) {
      return NextResponse.json({ error: "Bu saat bu şubede seçilen gün için değiştirilemez (tanımlı değil, çalışma saati dışında veya başladı)." }, { status: 400 });
    }
    const k = `${branchId}|${u.startTime}`;
    if (seen.has(k)) continue;
    seen.add(k);
    rows.push({ branchId, date, startTime: u.startTime, open: u.open });
  }

  try {
    await assertPersistentWrite("delivery-slots");
  } catch (err) {
    if (!(err instanceof PersistenceUnavailableError)) throw err;
    logPersistenceRefusal(err, { branchIds: touched, date, by: auth.scope.user.name });
    return NextResponse.json({ error: err.userMessage }, { status: 503 });
  }

  try {
    await saveSlotStatuses(rows, auth.scope.user.name);
  } catch (err) {
    const code = err instanceof SlotStoreError ? err.code : "UNKNOWN";
    console.error("[delivery-slots] save failed", { store: slotStoreKind(), code, branchIds: touched, date, by: auth.scope.user.name, error: (err as Error).message });
    if (code === "NOT_INSTALLED") return NextResponse.json({ error: NOT_INSTALLED }, { status: 503 });
    if (code === "NOT_CONFIGURED") return NextResponse.json({ error: "Kayıt servisi yapılandırılmamış; değişiklik kaydedilmedi." }, { status: 503 });
    return NextResponse.json({ error: "Değişiklik kaydedilemedi." }, { status: 500 });
  }

  try {
    await refreshSlotStatus({ strict: true });
  } catch {
    /* the save succeeded; memory already carries it */
  }
  return NextResponse.json({ ok: true, updated: rows.length, ...getSlotView(viewBranchIds.length > 0 ? viewBranchIds : touched, date) });
}
