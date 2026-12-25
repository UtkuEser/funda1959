"use client";

/**
 * Session-wide shopping context.
 *
 * Address first: the customer enters district + neighbourhood and the serving
 * branch is derived from the delivery zones (`resolveZone`) — never chosen,
 * never guessed. The district + neighbourhood -> branch map is Merkez's
 * (D49) and is loaded from the server (GET /api/delivery-areas) before the
 * stored choice is restored; it is loaded again when the tab comes back
 * after a while. An address with no zone is kept but has no branch
 * ("not served"); while the map can't be loaded the status is "unknown",
 * never "not served". Pickup is the exception: there the customer picks the
 * store. Stock and delivery options everywhere (catalog, quick order, product
 * page, cart) are evaluated for the resulting branch.
 *
 * Persisted to localStorage, so reloads and later visits restore it; a
 * stored choice is re-derived on load, so it can't outlive the zone/branch
 * data. (Earlier builds kept it in sessionStorage — migrated once.)
 * Also owns the open/closed state of the shared address picker dialog.
 *
 * The delivery day + window the customer chose is remembered too (its own
 * key, `funda-delivery-time`), so the next product page, quick order and the
 * catalog cards start from it. It is only offered back while it still fits:
 * same method, same branch, and the window has not started yet — an expired
 * choice is never treated as valid, and nothing here picks a time by itself.
 *
 * TODO: hydrate from the customer's default address once Supabase Auth lands.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  EMPTY_DELIVERY_CONTEXT,
  type DeliveryContext as DeliveryContextValue,
  type FulfillmentType,
} from "@/lib/availability/types";
import type { AreaAssignment } from "./areas";
import { addressDistricts, addressNeighborhoods, markAreasUnavailable, resolveZone, setAreaAssignments } from "./zones";
import { getBranch, type Branch } from "@/lib/branch";
import { istanbulInstant } from "@/lib/time/istanbul";

const STORAGE_KEY = "funda-delivery-context";
const TIME_KEY = "funda-delivery-time";

/** a delivery day + window the customer chose, and for which method / branch */
export type ChosenDeliveryTime = {
  date: string;
  /** "14:00 – 15:00" — the cart line's deliveryTime */
  slotLabel: string;
  fulfillmentType: FulfillmentType;
  branchId: string;
};

const slotStartOf = (label: string): string | null => label.match(/\d{2}:\d{2}/)?.[0] ?? null;

/** the window has not started yet (Europe/Istanbul) */
export function timeStillOpen(t: { date: string; slotLabel: string }, now: Date = new Date()): boolean {
  const start = slotStartOf(t.slotLabel);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date) || !start) return false;
  return istanbulInstant(t.date, start).getTime() > now.getTime();
}

function readStoredTime(): ChosenDeliveryTime | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TIME_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw) as Partial<ChosenDeliveryTime>;
    if (
      typeof t.date !== "string" ||
      typeof t.slotLabel !== "string" ||
      (t.fulfillmentType !== "delivery" && t.fulfillmentType !== "pickup") ||
      typeof t.branchId !== "string"
    )
      return null;
    return { date: t.date, slotLabel: t.slotLabel, fulfillmentType: t.fulfillmentType, branchId: t.branchId };
  } catch {
    return null;
  }
}

/** why the picker was opened — lets it explain the interruption */
export type SelectorReason = "cart" | "stock";

/** delivery address state: nothing entered / served by a branch / outside every zone / the zone map could not be loaded */
export type AddressStatus = "none" | "served" | "unserved" | "unknown";

export type DeliveryContextApi = {
  context: DeliveryContextValue;
  /** false until the stored choice has been read on the client */
  isHydrated: boolean;
  /** true once a branch is known — branch-specific stock can be shown */
  isResolved: boolean;
  /** the district + neighbourhood -> branch map is loaded (false: not yet, or it failed) */
  areasReady: boolean;
  addressStatus: AddressStatus;
  branch: Branch | null;
  branchName: string | null;
  /** increments whenever the resolved branch changes — cue for cart re-check */
  branchChangeToken: number;
  /**
   * The remembered delivery day + window, only while it still fits the
   * current method and branch and has not started; null otherwise.
   */
  chosenTime: ChosenDeliveryTime | null;
  /** a remembered choice exists for this method / branch but its window has passed */
  chosenTimeExpired: boolean;
  /** remember the day + window the customer just chose (for the current method / branch) */
  rememberTime: (date: string, slotLabel: string) => void;
  forgetTime: () => void;
  /** delivery: set the address; the branch follows from the zone map */
  setDeliveryAddress: (district: string, neighborhood: string) => void;
  /** delivery: a new district clears the neighbourhood (null clears both) */
  setDeliveryDistrict: (district: string | null) => void;
  /** pickup: choose the store */
  selectPickupBranch: (branchId: string) => void;
  setFulfillmentType: (type: FulfillmentType) => void;
  reset: () => void;
  selector: { open: boolean; reason: SelectorReason | null };
  openSelector: (reason?: SelectorReason) => void;
  closeSelector: () => void;
};

const Ctx = createContext<DeliveryContextApi | null>(null);
/** for the panel's product preview, which stands in for a visitor without an address */
export { Ctx as DeliveryStateContext };

/**
 * Re-derives the branch from the rest of the context: delivery -> the zone of
 * the address (or none); pickup -> the chosen store if it still takes pickups.
 * The address is kept in both modes so switching back restores it.
 */
function derive(input: Partial<DeliveryContextValue>): DeliveryContextValue {
  const district = input.district || null;
  const neighborhood = input.neighborhood || null;

  if (input.fulfillmentType === "pickup") {
    const store = getBranch(input.branchId);
    return {
      ...EMPTY_DELIVERY_CONTEXT,
      fulfillmentType: "pickup",
      district,
      neighborhood,
      branchId: store?.active && store.pickupEnabled ? store.id : null,
    };
  }

  const zone = district && neighborhood ? resolveZone(district, neighborhood) : null;
  const branch = zone ? getBranch(zone.branchId) : null;
  const served = Boolean(zone && branch?.active && branch.deliveryEnabled);
  return {
    fulfillmentType: "delivery",
    district,
    neighborhood,
    deliveryZoneId: served ? zone!.id : null,
    branchId: served ? branch!.id : null,
  };
}

/**
 * A stored district / neighbourhood is restored only while the picker still
 * offers it; a neighbourhood that no longer belongs to its district is dropped
 * (and an unknown district drops both).
 */
function validAddress(stored: Partial<DeliveryContextValue>): Partial<DeliveryContextValue> {
  const district = stored.district && addressDistricts().includes(stored.district) ? stored.district : null;
  const neighborhood =
    district && stored.neighborhood && addressNeighborhoods(district).includes(stored.neighborhood)
      ? stored.neighborhood
      : null;
  return { ...stored, district, neighborhood };
}

/**
 * The place last chosen, straight from storage — for a request that needn't
 * wait until the provider has loaded the zone map (it hands the stored
 * address out only after that). Not checked against the map: it is only sent
 * to the server, which resolves the branch itself. Delivery: district +
 * neighbourhood; pickup: the store. null when nothing usable is stored.
 */
export function readStoredPlace(): DeliveryContextValue | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) ?? window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<DeliveryContextValue>;
    if (s.fulfillmentType === "pickup") {
      const store = getBranch(s.branchId ?? null);
      return store?.active && store.pickupEnabled ? { ...EMPTY_DELIVERY_CONTEXT, fulfillmentType: "pickup", branchId: store.id } : null;
    }
    return typeof s.district === "string" && s.district && typeof s.neighborhood === "string" && s.neighborhood
      ? { ...EMPTY_DELIVERY_CONTEXT, district: s.district, neighborhood: s.neighborhood }
      : null;
  } catch {
    return null;
  }
}

function readStored(): DeliveryContextValue {
  if (typeof window === "undefined") return EMPTY_DELIVERY_CONTEXT;
  try {
    let raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) window.localStorage.setItem(STORAGE_KEY, raw);
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
    if (!raw) return EMPTY_DELIVERY_CONTEXT;
    return derive(validAddress(JSON.parse(raw) as Partial<DeliveryContextValue>));
  } catch {
    return EMPTY_DELIVERY_CONTEXT;
  }
}

/** how long a loaded map is used before a returning tab loads it again */
const AREAS_RELOAD_AFTER_MS = 60_000;

const isAssignment = (a: unknown): a is AreaAssignment => {
  const r = a as Record<string, unknown> | null;
  return (
    Boolean(r) &&
    typeof r!.district === "string" &&
    typeof r!.neighborhood === "string" &&
    typeof r!.branchId === "string" &&
    typeof r!.enabled === "boolean" &&
    typeof r!.zoneId === "string"
  );
};

/**
 * Loads Merkez's district + neighbourhood -> branch map (D49) into the zone
 * registry. Three tries; if all fail the first time the map is "unavailable"
 * (a later failure keeps the map already loaded — the server checks again).
 */
async function loadAreas(firstLoad: boolean): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch("/api/delivery-areas", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; source?: string; assignments?: unknown[] } | null;
      if (res.ok && data?.ok && Array.isArray(data.assignments)) {
        setAreaAssignments(data.assignments.filter(isAssignment), data.source === "database" ? "database" : "seed");
        return true;
      }
    } catch {
      /* network — try again */
    }
    if (attempt < 2) await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
  }
  if (firstLoad) markAreasUnavailable();
  return false;
}

export function DeliveryProvider({ children }: { children: ReactNode }) {
  const [context, setContext] = useState<DeliveryContextValue>(EMPTY_DELIVERY_CONTEXT);
  const [isHydrated, setIsHydrated] = useState(false);
  const [branchChangeToken, setBranchChangeToken] = useState(0);
  const [selector, setSelector] = useState<{ open: boolean; reason: SelectorReason | null }>({
    open: false,
    reason: null,
  });
  const [areasReady, setAreasReady] = useState(false);
  const [storedTime, setStoredTime] = useState<ChosenDeliveryTime | null>(null);
  const [clock, setClock] = useState(0);
  const lastBranch = useRef<string | null>(null);
  const hydrated = useRef(false);
  const areasLoadedAt = useRef(0);
  const current = useRef(context);
  useEffect(() => {
    current.current = context;
  });

  // hydrate once on mount (client only) — avoids an SSR/client mismatch since
  // storage is unavailable during server render. The zone map comes first:
  // the stored address is resolved with it.
  useEffect(() => {
    let cancelled = false;
    void loadAreas(true).then((ok) => {
      if (cancelled) return;
      areasLoadedAt.current = Date.now();
      const stored = readStored();
      hydrated.current = true;
      lastBranch.current = stored.branchId;
      setAreasReady(ok);
      setContext(stored);
      setStoredTime(readStoredTime());
      setClock(Date.now());
      setIsHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const commit = useCallback((next: DeliveryContextValue) => {
    setContext(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable — session-only, non-fatal */
      }
    }
    if (hydrated.current && next.branchId !== lastBranch.current) {
      lastBranch.current = next.branchId;
      setBranchChangeToken((t) => t + 1);
    }
  }, []);

  // a tab that comes back after a while loads the map again: Merkez may have moved the address to another branch
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !hydrated.current) return;
      if (Date.now() - areasLoadedAt.current < AREAS_RELOAD_AFTER_MS) return;
      areasLoadedAt.current = Date.now();
      void loadAreas(false).then((ok) => {
        if (!ok) return;
        setAreasReady(true);
        commit(derive(current.current));
      });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [commit]);

  const setDeliveryAddress = useCallback(
    (district: string, neighborhood: string) => commit(derive({ fulfillmentType: "delivery", district, neighborhood })),
    [commit],
  );

  const setDeliveryDistrict = useCallback(
    (district: string | null) => commit(derive({ fulfillmentType: "delivery", district, neighborhood: null })),
    [commit],
  );

  const selectPickupBranch = useCallback(
    (branchId: string) => commit(derive({ ...context, fulfillmentType: "pickup", branchId })),
    [commit, context],
  );

  const setFulfillmentType = useCallback(
    (type: FulfillmentType) => commit(derive({ ...context, fulfillmentType: type })),
    [commit, context],
  );

  const reset = useCallback(() => commit(EMPTY_DELIVERY_CONTEXT), [commit]);

  const writeTime = useCallback((t: ChosenDeliveryTime | null) => {
    setStoredTime(t);
    setClock(Date.now());
    try {
      if (t) window.localStorage.setItem(TIME_KEY, JSON.stringify(t));
      else window.localStorage.removeItem(TIME_KEY);
    } catch {
      /* storage unavailable — kept for this page only */
    }
  }, []);

  const rememberTime = useCallback(
    (date: string, slotLabel: string) => {
      const cur = current.current;
      if (!cur.branchId) return;
      writeTime({ date, slotLabel, fulfillmentType: cur.fulfillmentType, branchId: cur.branchId });
    },
    [writeTime],
  );
  const forgetTime = useCallback(() => writeTime(null), [writeTime]);

  // the "still open" check is re-run every minute and when the tab comes back
  useEffect(() => {
    const tick = () => setClock(Date.now());
    const id = window.setInterval(tick, 60_000);
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const openSelector = useCallback(
    (reason?: SelectorReason) => setSelector({ open: true, reason: reason ?? null }),
    [],
  );
  const closeSelector = useCallback(() => setSelector({ open: false, reason: null }), []);

  const value = useMemo<DeliveryContextApi>(() => {
    const branch = getBranch(context.branchId);
    const sameChoice = Boolean(
      storedTime && context.branchId && storedTime.branchId === context.branchId && storedTime.fulfillmentType === context.fulfillmentType,
    );
    const open = sameChoice && clock > 0 && timeStillOpen(storedTime!, new Date(clock));
    const hasAddress = Boolean(context.district && context.neighborhood);
    const addressStatus: AddressStatus = !hasAddress
      ? "none"
      : context.fulfillmentType === "delivery" && !context.branchId
        ? areasReady
          ? "unserved"
          : "unknown"
        : "served";
    return {
      context,
      isHydrated,
      isResolved: Boolean(branch),
      areasReady,
      addressStatus,
      branch,
      branchName: branch?.name ?? null,
      branchChangeToken,
      chosenTime: open ? storedTime : null,
      chosenTimeExpired: sameChoice && clock > 0 && !open,
      rememberTime,
      forgetTime,
      setDeliveryAddress,
      setDeliveryDistrict,
      selectPickupBranch,
      setFulfillmentType,
      reset,
      selector,
      openSelector,
      closeSelector,
    };
  }, [
    context,
    isHydrated,
    areasReady,
    branchChangeToken,
    storedTime,
    clock,
    rememberTime,
    forgetTime,
    setDeliveryAddress,
    setDeliveryDistrict,
    selectPickupBranch,
    setFulfillmentType,
    reset,
    selector,
    openSelector,
    closeSelector,
  ]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDelivery(): DeliveryContextApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDelivery must be used within <DeliveryProvider>");
  return ctx;
}
