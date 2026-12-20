"use client";

/**
 * The one address picker: district, then its neighbourhoods, then the
 * address is committed and the serving branch follows from Merkez's
 * district + neighbourhood -> branch map (D49). Used inline in the home page
 * bar and inside `AddressSelectorDialog`; both read and write the same saved
 * address (localStorage, via the context). Every known neighbourhood is
 * listed; one no branch serves (or "Mahallem listede yok") gets an honest
 * "not served" answer instead of a guessed branch, and the picker stays open.
 */

import { useState } from "react";
import { useDelivery } from "@/lib/delivery/context";
import { addressDistricts, addressNeighborhoods, resolveZone } from "@/lib/delivery/zones";

const OTHER = "__other__";

const selectClass =
  "h-12 w-full appearance-none rounded-lg border border-sand bg-cream-light pl-4 pr-10 font-sans text-[14.5px] text-espresso transition-colors focus:border-burgundy focus:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/25 disabled:cursor-not-allowed disabled:opacity-50";

function Chevron() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export const NOT_SERVED_TEXT =
  "Bu bölgeye henüz teslimat gerçekleştiremiyoruz. Siparişinizi size en yakın mağazamızdan teslim alabilirsiniz.";

/**
 * An address no branch serves: the message plus the two ways on — collect
 * from a store (the customer then picks it) or change the address. The cart,
 * the product choices and the address stay as they are.
 */
export function NotServedNotice({
  className = "",
  onChangeAddress,
  onPickup,
}: {
  className?: string;
  /** default: open the address selector */
  onChangeAddress?: () => void;
  /** after switching to pickup (default: open the selector, which then offers the stores) */
  onPickup?: () => void;
}) {
  const { setFulfillmentType, openSelector } = useDelivery();
  const action =
    "inline-flex min-h-[40px] items-center rounded-md px-3.5 font-sans text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/30";
  return (
    <div role="status" className={className}>
      <p className="font-sans text-[13px] leading-snug text-chocolate-light">{NOT_SERVED_TEXT}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setFulfillmentType("pickup");
            if (onPickup) onPickup();
            else openSelector();
          }}
          className={`${action} bg-burgundy text-cream-light hover:bg-chocolate-light`}
        >
          Mağazadan Teslim Al
        </button>
        <button
          type="button"
          onClick={() => (onChangeAddress ? onChangeAddress() : openSelector())}
          className={`${action} border border-sand bg-cream-light text-burgundy hover:border-burgundy/40`}
        >
          Adresimi Değiştir
        </button>
      </div>
    </div>
  );
}

/** The zone map could not be loaded — say so instead of "not served". */
export function AreasUnavailableNotice({ className = "" }: { className?: string }) {
  return (
    <p role="status" className={`font-sans text-[13px] leading-snug text-chocolate-light ${className}`}>
      Teslimat bölgeleri şu an yüklenemedi; bu adrese teslimat yapılıp yapılamayacağını gösteremiyoruz. Lütfen biraz sonra tekrar
      deneyin.
    </p>
  );
}

export function AddressPicker({
  onDone,
  onPickup,
  idPrefix = "addr",
  layout = "stacked",
}: {
  /** called after a served address is committed */
  onDone?: () => void;
  /** the customer chose "Mağazadan Teslim Al" on a not-served address */
  onPickup?: () => void;
  idPrefix?: string;
  /** "row": the two selects side by side from sm up */
  layout?: "row" | "stacked";
}) {
  const { context, areasReady, setDeliveryAddress, setDeliveryDistrict } = useDelivery();
  const [district, setDistrict] = useState(context.district ?? "");
  const [neighborhood, setNeighborhood] = useState(context.neighborhood ?? "");

  // the lists are the loaded areas (D50): read again once they have loaded
  const districts = areasReady ? addressDistricts() : [];
  const neighborhoods = areasReady && district && district !== OTHER ? addressNeighborhoods(district) : [];

  const picked = Boolean(district && neighborhood && district !== OTHER && neighborhood !== OTHER);
  // an address no branch serves: said here, and the picker stays open
  const notServed = district === OTHER || neighborhood === OTHER || (picked && areasReady && !resolveZone(district, neighborhood));
  const unknown = picked && !areasReady;

  const commit = (d: string, n: string) => {
    setDeliveryAddress(d, n);
    if (areasReady && resolveZone(d, n)) onDone?.();
  };

  return (
    <div>
      <div className={`grid gap-2.5 ${layout === "row" ? "sm:grid-cols-2" : ""}`}>
        <label className="block">
          <span className="sr-only">İlçe</span>
          <span className="relative block">
            <select
              id={`${idPrefix}-district`}
              value={district}
              onChange={(e) => {
                const d = e.target.value;
                setDistrict(d);
                setNeighborhood("");
                // a new district invalidates the saved neighbourhood (and its branch)
                setDeliveryDistrict(d && d !== OTHER ? d : null);
              }}
              className={selectClass}
            >
              <option value="">İlçe seçin</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
              <option value={OTHER}>İlçem listede yok</option>
            </select>
            <Chevron />
          </span>
        </label>
        <label className="block">
          <span className="sr-only">Mahalle</span>
          <span className="relative block">
            <select
              id={`${idPrefix}-neighborhood`}
              value={neighborhood}
              disabled={!district || district === OTHER}
              onChange={(e) => {
                const n = e.target.value;
                setNeighborhood(n);
                if (n && n !== OTHER) commit(district, n);
              }}
              className={selectClass}
            >
              <option value="">{district && district !== OTHER ? "Mahalle seçin" : "Önce ilçe seçin"}</option>
              {neighborhoods.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
              {neighborhoods.length > 0 && <option value={OTHER}>Mahallem listede yok</option>}
            </select>
            <Chevron />
          </span>
        </label>
      </div>
      {notServed && (
        <NotServedNotice
          className="mt-2.5"
          // pickup keeps the address; the host (dialog / home bar) then shows the stores
          onPickup={() => onPickup?.()}
          onChangeAddress={() => document.getElementById(`${idPrefix}-district`)?.focus()}
        />
      )}
      {unknown && <AreasUnavailableNotice className="mt-2.5" />}
    </div>
  );
}
