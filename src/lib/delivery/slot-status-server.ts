/**
 * Server-only bootstrap for the delivery slot status (`./slot-status.ts`):
 * picks where the panel's window decisions live, once per process, and reads
 * them before a request uses them.
 *
 *   Supabase configured        -> table `delivery_slot_status` (0025); before
 *                                 0025 is applied: "table-missing" — every
 *                                 window open, every save refused
 *   serverless, no Supabase    -> "unavailable": every window open, saves fail
 *   otherwise (local dev)      -> JSON file under `.data/` (gitignored)
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isSupabaseConfigured, supabaseRest, supabaseRestAll, SupabaseRestError } from "../supabase-server";
import { istanbulDateISO } from "../time/istanbul";
import {
  SlotStoreError,
  setSlotStatusStore,
  slotKey,
  slotStoreKind,
  syncSlotStatus,
  type SlotStatus,
  type SlotStatusStore,
  type SlotStatusWrite,
} from "./slot-status";

if (typeof window !== "undefined") {
  throw new Error("delivery/slot-status-server.ts must never be imported on the client");
}

const TABLE = "delivery_slot_status";

type Row = { branch_slug: string; slot_date: string; start_time: string; is_open: boolean; updated_by: string | null; updated_at: string };

const isMissing = (err: unknown) =>
  err instanceof SupabaseRestError && (err.status === 404 || err.code === "PGRST205" || err.code === "42P01");

class SupabaseSlotStore implements SlotStatusStore {
  async loadFrom(fromDate: string) {
    let rows: Row[];
    try {
      rows = await supabaseRestAll<Row>(`/${TABLE}?select=branch_slug,slot_date,start_time,is_open,updated_by,updated_at&slot_date=gte.${fromDate}`, {
        order: "branch_slug.asc,slot_date.asc,start_time.asc",
        key: (r) => slotKey(r.branch_slug, r.slot_date, r.start_time),
      });
    } catch (err) {
      if (isMissing(err)) return { rows: {}, kind: "table-missing" as const };
      throw new SlotStoreError("READ_FAILED", `${TABLE} read: ${(err as Error).message}`);
    }
    const out: Record<string, SlotStatus> = {};
    for (const r of rows ?? []) {
      out[slotKey(r.branch_slug, r.slot_date, r.start_time)] = {
        open: r.is_open,
        updatedAt: Date.parse(r.updated_at) || Date.now(),
        updatedBy: r.updated_by ?? undefined,
      };
    }
    return { rows: out, kind: "database" as const };
  }

  /** One upsert request for every branch and window — PostgREST runs it as a single statement (all or nothing). */
  async save(rows: SlotStatusWrite[], updatedBy: string): Promise<void> {
    const body = rows.map((r) => ({ branch_slug: r.branchId, slot_date: r.date, start_time: r.startTime, is_open: r.open, updated_by: updatedBy }));
    try {
      await supabaseRest<null>(`/${TABLE}?on_conflict=branch_slug,slot_date,start_time`, {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(body),
      });
    } catch (err) {
      if (isMissing(err)) throw new SlotStoreError("NOT_INSTALLED", `${TABLE} missing (migration 0025 not applied)`);
      throw new SlotStoreError("WRITE_FAILED", `${TABLE} upsert: ${(err as Error).message}`);
    }
  }
}

class FileSlotStore implements SlotStatusStore {
  constructor(private readonly file: string) {}
  private read(): Record<string, SlotStatus> {
    try {
      return JSON.parse(readFileSync(this.file, "utf8")) as Record<string, SlotStatus>;
    } catch {
      return {};
    }
  }
  async loadFrom(fromDate: string) {
    const all = this.read();
    const rows = Object.fromEntries(Object.entries(all).filter(([k]) => (k.split("|")[1] ?? "") >= fromDate));
    return { rows, kind: "file" as const };
  }
  async save(rows: SlotStatusWrite[], updatedBy: string) {
    try {
      const all = this.read();
      const now = Date.now();
      for (const r of rows) all[slotKey(r.branchId, r.date, r.startTime)] = { open: r.open, updatedAt: now, updatedBy };
      mkdirSync(dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(all, null, 2));
      renameSync(tmp, this.file); // atomic: the old or the new version
    } catch (err) {
      throw new SlotStoreError("WRITE_FAILED", `file ${this.file}: ${(err as NodeJS.ErrnoException).code ?? (err as Error).message}`);
    }
  }
}

class UnavailableSlotStore implements SlotStatusStore {
  async loadFrom() {
    return { rows: {}, kind: "unavailable" as const };
  }
  async save(): Promise<void> {
    throw new SlotStoreError("NOT_CONFIGURED", "serverless deployment without Supabase — slot statuses cannot be persisted");
  }
}

const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

if (isSupabaseConfigured()) setSlotStatusStore(new SupabaseSlotStore(), "database");
else if (isServerless) setSlotStatusStore(new UnavailableSlotStore(), "unavailable");
else setSlotStatusStore(new FileSlotStore(process.env.SLOT_STATUS_FILE || join(process.cwd(), ".data", "slot-status.json")), "file");

/**
 * Loads the saved window decisions (today's and later, Europe/Istanbul).
 *   strict (panel, order): a failed read is thrown — nothing is decided on older values.
 *   lenient (customer display): logged; the last known values are used.
 * A missing table (0025 not applied) is not a failure: every window stays open.
 */
export async function refreshSlotStatus({ strict = false, maxAgeMs = 0 }: { strict?: boolean; maxAgeMs?: number } = {}): Promise<void> {
  try {
    await syncSlotStatus(istanbulDateISO(), { maxAgeMs });
  } catch (err) {
    console.error("[delivery-slots] read failed", { store: slotStoreKind(), error: (err as Error).message.slice(0, 200) });
    if (strict) throw err;
  }
}
