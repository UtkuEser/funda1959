/**
 * Order codes — the reference a customer and a branch see for an order:
 * the preparing branch's 3-letter prefix + "-" + random digits
 * (GOP-48291, PNR-73512, INC-19634).
 *
 * The database makes them (migration 0021: `order_code_prefixes`,
 * `order_code_registry`, `generate_order_code`); this module holds the same
 * rules for the in-memory store of a developer machine, and the formatting /
 * search helpers every screen uses. Orders created before 0021 keep their
 * codes (FND-20261218-E95B); both kinds are looked up and searched the same way.
 *
 * Client-safe: no server imports. `newOrderCode` takes the random source as a
 * parameter, so the server passes node:crypto's `randomInt`.
 */

/** branch slug -> prefix. Keep in step with `order_code_prefixes` (0021). */
export const ORDER_CODE_PREFIXES: Record<string, string> = {
  gop: "GOP",
  panora: "PNR",
  incek: "INC",
};

export const ORDER_CODE_MIN_DIGITS = 5;
export const ORDER_CODE_MAX_DIGITS = 9;
/** share of a length's codes in use before a branch moves to one digit more */
export const ORDER_CODE_ESCALATE_RATIO = 0.7;
/** collisions in a row that also move a branch to one digit more */
export const ORDER_CODE_ESCALATE_MISSES = 8;

export function orderCodePrefix(branchSlug: string | null | undefined): string | null {
  return branchSlug ? (ORDER_CODE_PREFIXES[branchSlug] ?? null) : null;
}

/** how many codes one length holds: 5 digits -> 10000–99999 = 90 000 */
export const orderCodeCapacity = (digits: number) => 9 * 10 ** (digits - 1);

/** "gop 48291" / "GOP-48291" -> "GOP48291" — the same as order_code_key() in SQL */
export function orderCodeKey(value: string | null | undefined): string {
  return (value ?? "").normalize("NFKC").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/**
 * The code as it is stored, from what someone typed ("gop48291",
 * "Gop - 48291", "fnd20261218e95b"); null when it isn't a whole code.
 */
export function canonicalOrderCode(value: string | null | undefined): string | null {
  const key = orderCodeKey(value);
  const branch = /^([A-Z]{3})(\d{5,9})$/.exec(key);
  if (branch && branch[1] !== "FND") return `${branch[1]}-${branch[2]}`;
  const legacy = /^FND(\d{8})([A-Z0-9]{4})$/.exec(key);
  if (legacy) return `FND-${legacy[1]}-${legacy[2]}`;
  return null;
}

/** a search term matches a code when its key is part of the code's key */
export function orderCodeMatches(code: string, search: string | null | undefined): boolean {
  const q = orderCodeKey(search);
  return !q || orderCodeKey(code).includes(q);
}

export type OrderCodeState = {
  /** current length per prefix (grows, never shrinks) */
  digits: Map<string, number>;
  /** every code ever handed out — never removed */
  issued: Set<string>;
};

/**
 * A new code for the branch — the same steps as generate_order_code():
 * random digits from `randomInt` (a cryptographically strong source on the
 * server), a code already handed out is never returned, and the branch moves
 * to one digit more at 70 % use or after 8 collisions in a row.
 */
export function newOrderCode(
  branchSlug: string,
  state: OrderCodeState,
  randomInt: (min: number, max: number) => number,
): string {
  const prefix = orderCodePrefix(branchSlug);
  if (!prefix) throw new Error("order_code_prefix_missing");
  let digits = Math.max(state.digits.get(prefix) ?? ORDER_CODE_MIN_DIGITS, ORDER_CODE_MIN_DIGITS);
  let misses = 0;
  for (let tries = 0; tries < 100; tries++) {
    const capacity = orderCodeCapacity(digits);
    let used = 0;
    for (const c of state.issued) if (c.startsWith(`${prefix}-`) && c.length === prefix.length + 1 + digits) used++;
    if (used >= capacity * ORDER_CODE_ESCALATE_RATIO || misses >= ORDER_CODE_ESCALATE_MISSES) {
      if (digits >= ORDER_CODE_MAX_DIGITS) throw new Error("order_code_capacity_exhausted");
      digits += 1;
      misses = 0;
      state.digits.set(prefix, digits);
      continue;
    }
    const low = 10 ** (digits - 1);
    const code = `${prefix}-${randomInt(low, low * 10)}`;
    if (!state.issued.has(code)) {
      state.issued.add(code);
      return code;
    }
    misses += 1;
  }
  throw new Error("order_code_generation_failed");
}
