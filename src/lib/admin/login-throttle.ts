/**
 * Admin sign-in brake (2026-12, Aşama 11) — what the existing infrastructure
 * can do reliably without a new table or service:
 *
 *   - every failed attempt is answered only after a fixed pause, so one
 *     connection cannot try passwords quickly;
 *   - failures are counted per client address + account (branch or Merkez)
 *     in this server instance's memory: after MAX_FAILURES within WINDOW_MS
 *     that pair is refused for the rest of the window, with the same message
 *     whether the password would have been right or not.
 *
 * Limits of the second part, stated plainly: serverless instances do not
 * share memory and restart often, so this is a brake, not a lockout. A
 * durable limit needs a shared store (a database table or KV) — that is a
 * migration / external service and waits for approval.
 */

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 8;
export const FAILURE_DELAY_MS = 700;
const MAX_KEYS = 5_000;

type Entry = { failures: number; first: number };
const failures = new Map<string, Entry>();

export function throttleKey(request: Request, account: string): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip") || "unknown";
  return `${ip}|${account.toLowerCase()}`;
}

function live(key: string, now: number): Entry | null {
  const e = failures.get(key);
  if (!e) return null;
  if (now - e.first > WINDOW_MS) {
    failures.delete(key);
    return null;
  }
  return e;
}

/** true: this address + account has failed too often in the window — refuse without checking */
export function isThrottled(key: string, now = Date.now()): boolean {
  const e = live(key, now);
  return Boolean(e && e.failures >= MAX_FAILURES);
}

export function recordFailure(key: string, now = Date.now()): void {
  const e = live(key, now);
  if (e) e.failures++;
  else {
    if (failures.size >= MAX_KEYS) failures.delete(failures.keys().next().value as string);
    failures.set(key, { failures: 1, first: now });
  }
}

export function clearFailures(key: string): void {
  failures.delete(key);
}

export const pause = (ms = FAILURE_DELAY_MS) => new Promise((r) => setTimeout(r, ms));
