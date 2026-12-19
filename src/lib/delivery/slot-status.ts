/**
 * Delivery slot status — what "Teslimat Slotları" writes: a one-hour window
 * of a branch closed (or reopened) on a date. The schedule itself stays in
 * code (`./slots.ts`); this only closes windows it offers, so a window with no
 * saved row is open. Never adds hours, never changes opening hours or any
 * other delivery rule.
 *
 * Client-safe (no fs, no secrets), like `inventory/overrides.ts`: the
 * availability engine reads `isSlotClosed()`, the server registers a store
 * once (`./slot-status-server.ts`) and calls `refreshSlotStatus()` before a
 * read, so a change saved by one instance is what every other serves.
 * The in-memory map only ever holds what the store confirmed.
 */

export type SlotStatus = {
  open: boolean;
  updatedAt: number;
  updatedBy?: string;
};

/** One window's decision, as written by the panel. */
export type SlotStatusWrite = { branchId: string; date: string; startTime: string; open: boolean };

/**
 *   database       — table `delivery_slot_status` (0025) read
 *   table-missing  — Supabase configured, 0025 not applied: every window open, saving refused
 *   file           — local development (`.data/`)
 *   unavailable    — serverless without a database: every window open, saving refused
 */
export type SlotStoreKind = "database" | "table-missing" | "file" | "unavailable";

export interface SlotStatusStore {
  /** every saved row from `fromDate` on, keyed `${branchId}|${date}|${startTime}`; reports whether the table exists */
  loadFrom(fromDate: string): Promise<{ rows: Record<string, SlotStatus>; kind: SlotStoreKind }>;
  /** all-or-nothing write; rejects on any failure */
  save(rows: SlotStatusWrite[], updatedBy: string): Promise<void>;
}

/** The store refused or could not be reached — `code` is for logs, never shown to customers. */
export class SlotStoreError extends Error {
  constructor(
    readonly code: "NOT_CONFIGURED" | "NOT_INSTALLED" | "WRITE_FAILED" | "READ_FAILED",
    message: string,
  ) {
    super(message);
    this.name = "SlotStoreError";
  }
}

const shared = globalThis as unknown as {
  __fundaSlotStatus?: Map<string, SlotStatus>;
  __fundaSlotStore?: SlotStatusStore;
  __fundaSlotKind?: SlotStoreKind;
  __fundaSlotSyncedAt?: number;
  __fundaSlotInflight?: Promise<void>;
};
shared.__fundaSlotStatus ??= new Map<string, SlotStatus>();
const map = shared.__fundaSlotStatus;

export const slotKey = (branchId: string, date: string, startTime: string) => `${branchId}|${date}|${startTime}`;

/** Registers the durable store (once per process). */
export function setSlotStatusStore(store: SlotStatusStore, kind: SlotStoreKind): void {
  if (shared.__fundaSlotStore) return;
  shared.__fundaSlotStore = store;
  shared.__fundaSlotKind = kind;
  shared.__fundaSlotSyncedAt = 0;
}

/** Where the last read came from (null: no store registered / never read). */
export function slotStoreKind(): SlotStoreKind | null {
  return shared.__fundaSlotKind ?? null;
}

/**
 * Pulls the saved rows into memory (today's and later). `maxAgeMs` lets hot
 * customer paths reuse a very recent read and share one in progress; the
 * panel and the order path pass 0. The map is replaced by what the store
 * holds, so a row deleted there is gone here too. A failed read keeps the
 * last known values and is rethrown for the caller to log.
 */
export async function syncSlotStatus(fromDate: string, { maxAgeMs = 0 }: { maxAgeMs?: number } = {}): Promise<void> {
  const store = shared.__fundaSlotStore;
  if (!store) return;
  if (maxAgeMs > 0 && Date.now() - (shared.__fundaSlotSyncedAt ?? 0) < maxAgeMs) return;
  if (maxAgeMs > 0 && shared.__fundaSlotInflight) return shared.__fundaSlotInflight;
  const run = (async () => {
    const { rows, kind } = await store.loadFrom(fromDate);
    map.clear();
    for (const [k, v] of Object.entries(rows)) map.set(k, v);
    shared.__fundaSlotKind = kind;
    shared.__fundaSlotSyncedAt = Date.now();
  })();
  shared.__fundaSlotInflight = run;
  try {
    await run;
  } finally {
    if (shared.__fundaSlotInflight === run) delete shared.__fundaSlotInflight;
  }
}

/** Saves window decisions — one store write for every branch and window in it. Memory changes only after the store confirmed. */
export async function saveSlotStatuses(rows: SlotStatusWrite[], updatedBy: string): Promise<void> {
  const store = shared.__fundaSlotStore;
  if (!store) throw new SlotStoreError("NOT_CONFIGURED", "no slot status store registered");
  await store.save(rows, updatedBy);
  const now = Date.now();
  for (const r of rows) map.set(slotKey(r.branchId, r.date, r.startTime), { open: r.open, updatedAt: now, updatedBy });
}

/** A window the panel closed on that date. A window with no saved row is open. */
export function isSlotClosed(branchId: string, date: string, startTime: string): boolean {
  return map.get(slotKey(branchId, date, startTime))?.open === false;
}

export function getSlotStatus(branchId: string, date: string, startTime: string): SlotStatus | null {
  return map.get(slotKey(branchId, date, startTime)) ?? null;
}
