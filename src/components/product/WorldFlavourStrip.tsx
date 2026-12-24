"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { WorldRibbon } from "@/components/catalog/WorldRibbon";
import { WORLD_COUNTRIES, type WorldInfo } from "@/lib/catalog/world-flavours";

/**
 * Dünya Lezzetleri on the product page (2026-12-24): a slim strip instead of
 * a card, so it informs without pushing the purchase down. The collection
 * and the country share one line; the country's flag is on the ribbon (once);
 * the story shows its first line and opens with "Hikâyeyi oku". Country and
 * story are stored with the product's badge (the panel's "Ürün Rozetleri").
 */
export function WorldFlavourStrip({ world }: { world: WorldInfo | null }) {
  const country = world?.country ?? null;
  const note = world?.note ?? null;
  const [open, setOpen] = useState(false);
  const storyId = useId();
  return (
    <div className="flex items-start gap-3 rounded-md border border-[#d8c08f]/60 bg-cream-light/70 px-3 py-2">
      <WorldRibbon country={country} className="mt-0.5 block h-[34px] w-[23.5px] shrink-0" />
      {/* one line: collection · country, and the way to the collection; phones: the link closes the strip */}
      <div className="grid min-w-0 flex-1 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-4">
        <p className="truncate font-sans text-[13px] leading-5 text-espresso">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-burgundy/75">Dünya Lezzetleri</span>
          {country && (
            <>
              <span aria-hidden className="px-1.5 text-burgundy/40">·</span>
              <span className="font-medium">{WORLD_COUNTRIES[country].name}</span>
            </>
          )}
        </p>
        <Link
          href="/dunya-lezzetleri"
          className="row-start-3 w-fit font-sans text-[12.5px] font-semibold leading-5 text-burgundy underline decoration-burgundy/30 underline-offset-[3px] transition-colors hover:decoration-burgundy sm:col-start-2 sm:row-start-1"
        >
          Koleksiyonu keşfedin
        </Link>
        {note && (
          <div className={`row-start-2 min-w-0 text-[13px] leading-5 sm:col-span-2 ${open ? "" : "flex items-baseline gap-2"}`}>
            <p id={storyId} className={`font-sans leading-5 text-warm-brown ${open ? "inline" : "min-w-0 truncate"}`}>
              {note}
            </p>
            {open && " "}
            <button
              type="button"
              aria-expanded={open}
              aria-controls={storyId}
              onClick={() => setOpen((o) => !o)}
              className="inline-flex shrink-0 items-center gap-1 font-sans text-[12.5px] font-semibold leading-4 text-burgundy transition-colors hover:text-chocolate-light"
            >
              {open ? "Kapat" : "Hikâyeyi oku"}
              <svg aria-hidden className={`h-3 w-3 ${open ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
