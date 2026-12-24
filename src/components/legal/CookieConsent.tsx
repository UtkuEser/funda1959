"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { COOKIE_BANNER_TEXT, COOKIE_CATEGORIES } from "@/lib/legal/consent";
import { ALL_COOKIES, NO_OPTIONAL_COOKIES, type CookieChoice } from "@/lib/legal/cookie-preferences";
import { ConsentPreviewNote, ConsentSwitch } from "./ConsentControls";
import { LegalLink } from "./LegalLink";
import { useDialog } from "./use-dialog";

// "accept all" and "reject all" look exactly alike: neither is pushed (equal weight)
const EQUAL =
  "h-11 rounded-md border border-burgundy bg-burgundy px-5 font-sans text-[13.5px] font-semibold text-cream-light transition-colors hover:border-chocolate-light hover:bg-chocolate-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/30 focus-visible:ring-offset-2 focus-visible:ring-offset-cream-light";
const QUIET =
  "h-11 rounded-md border border-sand bg-transparent px-5 font-sans text-[13.5px] font-semibold text-burgundy transition-colors hover:border-burgundy/50 hover:bg-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/30";

// the banner: "accept all" and "reject all" share one quiet outlined look (equal weight)
const BANNER_CHOICE =
  "h-11 whitespace-nowrap rounded-md border border-burgundy/75 bg-cream-light px-2 font-sans text-[13px] font-medium text-burgundy transition-colors duration-200 ease-out hover:border-burgundy hover:bg-burgundy hover:text-cream-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/30 focus-visible:ring-offset-2 focus-visible:ring-offset-cream-light min-[360px]:px-4 max-sm:h-10 max-sm:text-[12.5px] sm:h-10 sm:px-[18px]";

/**
 * How far (px from the bottom of the window) the banner has to rise to clear a
 * purchase row — the product page's, Hızlı Sipariş's cart bar (marked
 * `data-sticky-cta`). Only a row standing where the banner would be counts:
 * the product page's row also has places higher up on the page.
 */
function useStickyBarOffset(banner: RefObject<HTMLElement | null>): number {
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        let h = 0;
        const bannerTop = window.innerHeight - (banner.current?.offsetHeight ?? 0) - 28;
        for (const el of document.querySelectorAll<HTMLElement>("[data-sticky-cta]")) {
          if (el.getAttribute("aria-hidden") === "true") continue;
          const r = el.getBoundingClientRect();
          if (r.height === 0 || r.top >= window.innerHeight || r.bottom <= bannerTop) continue;
          h = Math.max(h, window.innerHeight - r.top);
        }
        setOffset(Math.round(h));
      });
    };
    measure();
    const mo = new MutationObserver(measure);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "aria-hidden"] });
    window.addEventListener("resize", measure);
    document.addEventListener("transitionend", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      mo.disconnect();
      window.removeEventListener("resize", measure);
      document.removeEventListener("transitionend", measure, true);
    };
  }, [banner]);
  return offset;
}

/**
 * First visit: a slim panel floating above the bottom of the page — the page
 * behind is not dimmed and stays usable. Opens with a short rise (12px,
 * 300ms), closes with a 200ms fade.
 */
export function CookieBanner({
  onAcceptAll,
  onRejectAll,
  onManage,
}: {
  onAcceptAll: () => void;
  onRejectAll: () => void;
  onManage: () => void;
}) {
  const [phase, setPhase] = useState<"enter" | "shown" | "leave">("enter");
  const panel = useRef<HTMLDivElement>(null);
  const bar = useStickyBarOffset(panel);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setPhase("shown"));
    return () => cancelAnimationFrame(frame);
  }, []);

  const closeThen = (action: () => void) => {
    if (phase === "leave") return;
    setPhase("leave");
    window.setTimeout(action, 200);
  };

  const motion =
    phase === "shown"
      ? "translate-y-0 opacity-100 duration-300 ease-out"
      : phase === "leave"
        ? "translate-y-0 opacity-0 duration-200 ease-in"
        : "translate-y-3 opacity-0 duration-300 ease-out";

  return (
    <section
      aria-label="Çerez bildirimi"
      // phones: 12px from the edges; wider screens: 20px from the bottom
      style={{ "--bar": `${bar}px` } as React.CSSProperties}
      className="pointer-events-none fixed inset-x-3 bottom-[calc(var(--bar)+max(12px,env(safe-area-inset-bottom)))] z-40 flex justify-center transition-[bottom] duration-300 ease-out motion-reduce:transition-none sm:inset-x-5 sm:bottom-[calc(var(--bar)+20px)]"
    >
      <div
        ref={panel}
        className={`pointer-events-auto w-full max-w-[1080px] rounded-xl border border-sand/80 bg-[#F8F2E9] px-3.5 pb-3 pt-2.5 shadow-[0_10px_30px_-16px_rgba(42,35,32,0.28)] transition-[opacity,transform] motion-reduce:transition-none sm:px-6 sm:py-4 lg:flex lg:items-center lg:gap-8 ${motion}`}
      >
        <div className="min-w-0 flex-1">
          {/* phones: the title row also carries "Tercihleri Yönet", so the panel stays short (2026-12-20) */}
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-serif text-[15.5px] font-semibold leading-tight text-burgundy sm:text-[18px]">Çerez Tercihleriniz</h2>
            <button
              type="button"
              onClick={onManage}
              className="-mr-1 inline-flex min-h-9 shrink-0 items-center px-1 font-sans text-[12.5px] font-medium text-burgundy underline decoration-burgundy/35 decoration-1 underline-offset-4 sm:hidden"
            >
              Tercihleri Yönet
            </button>
          </div>
          <p className="mt-0.5 font-sans text-[12px] font-normal leading-[1.4] text-warm-brown sm:mt-1 sm:text-[13px] sm:leading-[1.45]">
            {COOKIE_BANNER_TEXT} Ayrıntılı bilgi için <LegalLink slug="cerez-politikasi">Çerez Politikası</LegalLink>’nı
            inceleyebilirsiniz.
          </p>
        </div>
        <div className="mt-2.5 flex flex-col sm:mt-3 sm:flex-row sm:items-center sm:justify-end sm:gap-4 lg:mt-0 lg:shrink-0">
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button type="button" onClick={() => closeThen(onAcceptAll)} className={BANNER_CHOICE}>
              Tümünü Kabul Et
            </button>
            <button type="button" onClick={() => closeThen(onRejectAll)} className={BANNER_CHOICE}>
              Tümünü Reddet
            </button>
          </div>
          <button
            type="button"
            onClick={onManage}
            className="mx-auto hidden min-h-11 items-center px-2 font-sans sm:inline-flex text-[13px] font-medium text-burgundy underline decoration-burgundy/35 decoration-1 underline-offset-4 transition-colors duration-200 hover:text-chocolate-light hover:decoration-burgundy sm:mx-0 sm:min-h-10"
          >
            Tercihleri Yönet
          </button>
        </div>
      </div>
    </section>
  );
}

/** The preferences panel: necessary cookies always on; every other category off until switched on. */
export function CookiePreferencesDialog({
  initial,
  onSave,
  onClose,
}: {
  initial: CookieChoice;
  onSave: (choice: CookieChoice) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, onClose);
  const [choice, setChoice] = useState<CookieChoice>(initial);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden className="absolute inset-0 bg-espresso/45 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cookie-prefs-title"
        tabIndex={-1}
        className="relative flex max-h-[90vh] w-full flex-col rounded-t-2xl bg-cream-light shadow-[0_-20px_60px_-20px_rgba(42,35,32,0.35)] outline-none sm:max-w-[560px] sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-7 sm:pt-6">
          <div>
            <h2 id="cookie-prefs-title" className="font-serif text-[23px] font-semibold leading-tight text-burgundy sm:text-[25px]">
              Çerez Tercihleri
            </h2>
            <p className="mt-1.5 font-sans text-[13px] leading-[1.55] text-warm-brown">
              Zorunlu çerezler dışındaki kategorileri dilediğiniz zaman açıp kapatabilirsiniz. Ayrıntılar için{" "}
              <LegalLink slug="cerez-politikasi">Çerez Politikası</LegalLink>’nı inceleyebilirsiniz.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-warm-brown transition-colors hover:bg-cream hover:text-burgundy"
          >
            <svg aria-hidden className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeWidth={1.7} d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <ul className="mt-4 flex-1 divide-y divide-sand-light overflow-y-auto overscroll-contain border-y border-sand-light px-5 sm:px-7">
          {COOKIE_CATEGORIES.map((c) => {
            const on = c.key === "necessary" ? true : choice[c.key];
            const id = `cookie-${c.key}`;
            return (
              <li key={c.key} className="flex items-start justify-between gap-5 py-4">
                <div className="min-w-0">
                  <p id={`${id}-title`} className="font-sans text-[14px] font-semibold text-espresso">
                    {c.title}
                    {c.locked && (
                      <span className="ml-2 rounded-full bg-cream px-2 py-0.5 align-middle font-sans text-[11px] font-medium text-warm-brown">
                        Her zaman açık
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 font-sans text-[12.5px] leading-[1.5] text-warm-brown/90">{c.description}</p>
                </div>
                <div className="pt-0.5">
                  <ConsentSwitch
                    id={id}
                    label={`${c.title} çerezler`}
                    checked={on}
                    disabled={c.locked}
                    onChange={c.key === "necessary" ? undefined : (v) => setChoice((s) => ({ ...s, [c.key]: v }))}
                  />
                </div>
              </li>
            );
          })}
        </ul>

        <div className="px-5 pb-[max(1.1rem,env(safe-area-inset-bottom))] pt-4 sm:px-7 sm:pb-6">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => onSave(ALL_COOKIES)} className={EQUAL}>
              Tümünü Kabul Et
            </button>
            <button type="button" onClick={() => onSave(NO_OPTIONAL_COOKIES)} className={EQUAL}>
              Tümünü Reddet
            </button>
            <button type="button" onClick={() => onSave(choice)} className={`col-span-2 ${QUIET}`}>
              Seçimlerimi Kaydet
            </button>
          </div>
          <div className="mt-3">
            <ConsentPreviewNote inset={false} />
          </div>
        </div>
      </div>
    </div>
  );
}
