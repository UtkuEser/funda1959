/**
 * The browser's copy of the running "4 Al 3 Öde" campaign. The cart asks for
 * the current prices whenever it is shown (POST /api/prices, `useCartPriceSync`)
 * and the same answer carries the campaign — no request of its own. The last
 * answer is kept, so the notice and the discount are there at once the next
 * time; a change Merkez makes reaches an existing cart with the next answer.
 * Nothing is assumed before the first answer: no discount is shown that the
 * server has not confirmed. The server decides again for the order.
 */

import { offerEnded, parseOffer, type FourForThreeOffer } from "./offer";

const KEY = "funda-kampanya";
/** an answer older than this is not used until the server confirms it again */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

type Stored = { at: number; offer: FourForThreeOffer | null };

let current: Stored | null | undefined; // undefined: storage not read yet
const listeners = new Set<() => void>();

function read(): Stored | null {
  if (current !== undefined) return current;
  current = null;
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { at?: unknown; offer?: unknown } | null;
    if (raw && typeof raw.at === "number" && Date.now() - raw.at < MAX_AGE_MS) current = { at: raw.at, offer: parseOffer(raw.offer) };
  } catch {
    /* storage blocked or unreadable: the next answer fills it */
  }
  return current;
}

/** The running campaign, null when none runs or none is known yet. The same object until it changes. */
export function getOffer(): FourForThreeOffer | null {
  const offer = read()?.offer ?? null;
  return offer && offerEnded(offer, Date.now()) ? null : offer;
}

export const getServerOffer = (): FourForThreeOffer | null => null;

/** The server's answer (null: no campaign runs). */
export function setOffer(raw: unknown): void {
  const offer = parseOffer(raw);
  const before = read()?.offer ?? null;
  // an unchanged answer keeps the same object, so nothing renders again
  const same = JSON.stringify(before) === JSON.stringify(offer);
  current = { at: Date.now(), offer: same ? before : offer };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* not kept: this page still has it */
  }
  if (!same) for (const l of listeners) l();
}

export function subscribeOffer(listener: () => void): () => void {
  listeners.add(listener);
  // another tab got a newer answer
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    current = undefined;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
