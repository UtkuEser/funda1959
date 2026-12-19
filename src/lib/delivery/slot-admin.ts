/**
 * Read model for the panel's "Teslimat Slotları" screen: for a date, every
 * one-hour window any listed branch offers, and each branch's state of it.
 * Server-only (call `refreshSlotStatus()` first).
 *
 * A window can be changed at a branch only when the branch offers it that
 * day (code schedule), it falls inside the opening hours and — today — it has
 * not started. Everything else is shown as it is and is not editable.
 */
import { getBranch, isBranchOpenAt, type Weekday } from "../branch";
import { HORIZON_DAYS } from "../availability/engine";
import { addDaysISO, istanbulDateISO, weekdayOfISO } from "../time/istanbul";
import { slotHasStarted, slotLabel, slotsForBranchDate } from "./slots";
import { getSlotStatus, slotStoreKind, type SlotStoreKind } from "./slot-status";

if (typeof window !== "undefined") {
  throw new Error("delivery/slot-admin.ts must never be imported on the client");
}

export type SlotCell = {
  /** the branch's schedule has this window on that weekday */
  offered: boolean;
  /** inside the branch's opening hours */
  withinHours: boolean;
  /** today, already started (Europe/Istanbul) */
  started: boolean;
  /** open for orders (no closing saved) */
  open: boolean;
  /** can be changed in the panel */
  editable: boolean;
  updatedAt: number | null;
  updatedBy: string | null;
};

export type SlotRow = {
  startTime: string;
  endTime: string;
  label: string;
  byBranch: Record<string, SlotCell>;
};

export type SlotView = {
  date: string;
  branchIds: string[];
  rows: SlotRow[];
  /** where the decisions are saved; "table-missing" / "unavailable": shown, not saved */
  store: SlotStoreKind | null;
  /** the dates that can be changed: today … today + HORIZON_DAYS − 1 */
  firstDate: string;
  lastDate: string;
};

export function slotDateRange(now: Date = new Date()): { firstDate: string; lastDate: string } {
  const firstDate = istanbulDateISO(now);
  return { firstDate, lastDate: addDaysISO(firstDate, HORIZON_DAYS - 1) };
}

export function getSlotView(branchIds: string[], date: string, now: Date = new Date()): SlotView {
  const weekday = weekdayOfISO(date) as Weekday;
  const rows = new Map<string, SlotRow>();
  const perBranch = branchIds.map((id) => ({ id, branch: getBranch(id), defs: slotsForBranchDate(id, date) }));
  for (const { defs } of perBranch) {
    for (const d of defs) if (!rows.has(d.startTime)) rows.set(d.startTime, { startTime: d.startTime, endTime: d.endTime, label: slotLabel(d), byBranch: {} });
  }
  for (const row of rows.values()) {
    for (const { id, branch, defs } of perBranch) {
      const offered = defs.some((d) => d.startTime === row.startTime);
      const withinHours = Boolean(branch && isBranchOpenAt(branch, weekday, row.startTime));
      const started = slotHasStarted(date, row.startTime, now);
      const status = getSlotStatus(id, date, row.startTime);
      row.byBranch[id] = {
        offered,
        withinHours,
        started,
        open: status?.open !== false,
        editable: offered && withinHours && !started,
        updatedAt: status?.updatedAt ?? null,
        updatedBy: status?.updatedBy ?? null,
      };
    }
  }
  return {
    date,
    branchIds,
    rows: [...rows.values()].sort((a, b) => a.startTime.localeCompare(b.startTime)),
    store: slotStoreKind(),
    ...slotDateRange(now),
  };
}
