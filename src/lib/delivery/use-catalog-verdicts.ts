"use client";

import { useEffect, useMemo, useState } from "react";
import { useDelivery } from "./context";
import type { CatalogAvailabilityVerdict } from "@/lib/availability";

type Verdicts = Record<string, CatalogAvailabilityVerdict>;

/**
 * Server verdicts (ops-panel stock statuses included) for a set of
 * products at the customer's current branch. Empty until an address resolves
 * to a branch; refetched whenever the location changes.
 */
export function useCatalogVerdicts(productIds: string[]): Verdicts {
  const { context, isResolved } = useDelivery();
  const key = useMemo(() => [...new Set(productIds)].sort().join(","), [productIds]);
  const [state, setState] = useState<{ for: string; verdicts: Verdicts }>({ for: "", verdicts: {} });
  const requestKey = isResolved && key ? `${JSON.stringify(context)}|${key}` : "";

  useEffect(() => {
    if (!requestKey) return;
    const ctrl = new AbortController();
    fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "catalog", context, items: key.split(",").map((productId) => ({ productId, quantity: 1 })) }),
      signal: ctrl.signal,
    })
      .then((r) => r.json() as Promise<{ products?: Verdicts }>)
      .then((data) => setState({ for: requestKey, verdicts: data.products ?? {} }))
      .catch(() => {});
    return () => ctrl.abort();
    // requestKey already encodes context + ids
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  // never show verdicts computed for a previous address
  return state.for === requestKey ? state.verdicts : {};
}

const NO_IDS: Set<string> = new Set();
const NO_VERDICTS: Verdicts = {};

/**
 * Verdicts for a growing set of products (the cards on screen, or the whole
 * listing while "Bugün Teslim" filters by them) at the customer's current
 * location: each product is asked for once per location, then kept. `epoch`
 * forces a fresh round (the listing bumps it when "Bugün Teslim" is switched
 * on, so the filter reads the panel's current stock and slots). `pending`:
 * products not yet answered — false once every one was asked, even if the
 * engine left some out or the request failed (those count as not available).
 */
export function useIncrementalCatalogVerdicts(
  productIds: string[],
  epoch = 0,
): { verdicts: Verdicts; pending: boolean } {
  const { context, isResolved } = useDelivery();
  const where = isResolved ? `${epoch}|${JSON.stringify(context)}` : "";
  const [state, setState] = useState<{ for: string; verdicts: Verdicts; asked: Set<string> }>({
    for: "",
    verdicts: NO_VERDICTS,
    asked: NO_IDS,
  });
  const current = where && state.for === where;
  const known = current ? state.verdicts : NO_VERDICTS;
  const asked = current ? state.asked : NO_IDS;
  const missing = useMemo(
    () => (where ? [...new Set(productIds)].filter((id) => !(id in known) && !asked.has(id)).sort().join(",") : ""),
    [productIds, known, asked, where],
  );

  useEffect(() => {
    if (!where || !missing) return;
    const ctrl = new AbortController();
    const ids = missing.split(",");
    const settle = (products: Verdicts) =>
      setState((cur) => {
        const same = cur.for === where;
        return {
          for: where,
          verdicts: { ...(same ? cur.verdicts : {}), ...products },
          asked: new Set([...(same ? cur.asked : []), ...ids]),
        };
      });
    fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "catalog", context: JSON.parse(where.slice(where.indexOf("|") + 1)), items: ids.map((productId) => ({ productId, quantity: 1 })) }),
      signal: ctrl.signal,
    })
      .then((r) => r.json() as Promise<{ products?: Verdicts }>)
      .then((data) => settle(data.products ?? {}))
      .catch(() => {
        if (!ctrl.signal.aborted) settle({});
      });
    return () => ctrl.abort();
  }, [where, missing]);

  return { verdicts: known, pending: Boolean(where && missing) };
}
