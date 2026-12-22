"use client";

import Image from "next/image";
import { InlineLabel } from "@/components/catalog/InlineLabel";
import { ProductMarks } from "@/components/catalog/ProductMarks";
import { worldCountryFor } from "@/lib/catalog/world-flavours";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { addToCart } from "@/lib/cart";
import { useCart } from "@/lib/use-cart";
import { formatTL } from "@/lib/cart-utils";
import { cartDeliveryPlan, planLineAtCartTime, type CartLinePlan } from "@/lib/cart-fulfillment";
import { SUGGESTION_LIMIT, cartHasSuggestionRule, type CartSuggestion } from "@/lib/cart-suggestions";
import type { DeliveryContext } from "@/lib/availability";
import { readStoredPlace } from "@/lib/delivery/context";
import { dateSlotText } from "@/lib/delivery/labels";
import { slotHasStarted } from "@/lib/delivery/slots";
import { istanbulDateISO } from "@/lib/time/istanbul";
import { useNow } from "@/lib/time/use-now";
import { PRODUCT_PLACEHOLDER_IMAGE } from "@/lib/product-images";
import { defaultOption, isWeightOnly } from "@/lib/catalog/weight";

/** "10:00 – 11:00" -> "10:00" */
const slotStartOf = (label: string | null) => label?.match(/(\d{2}:\d{2})/)?.[1];

type Size = CartSuggestion["sizes"][number];

/**
 * The server's answers in this tab, per cart + place + shipping time — /sepet
 * and /checkout share them, so the same cart shows its suggestions at once on
 * the next page; asked again once older than FRESH_MS.
 */
const answers = new Map<string, { at: number; suggestions: CartSuggestion[] }>();
const FRESH_MS = 10_000;

/** The place the server resolves the branch from: the address for delivery, the store for pickup — null while not given. */
function placeOf(c: DeliveryContext | null): DeliveryContext | null {
  if (!c) return null;
  if (c.fulfillmentType === "pickup") {
    return c.branchId ? { fulfillmentType: "pickup", district: null, neighborhood: null, deliveryZoneId: null, branchId: c.branchId } : null;
  }
  return c.district && c.neighborhood
    ? { fulfillmentType: "delivery", district: c.district, neighborhood: c.neighborhood, deliveryZoneId: null, branchId: null }
    : null;
}

/** One of the product at the cart's shipping time, through the cart like any other line — only after the server check. */
async function addSuggestion(product: CartSuggestion, size: Size | null, context: DeliveryContext): Promise<CartLinePlan> {
  const plan = await planLineAtCartTime({
    productId: product.id,
    productSlug: product.slug,
    variantId: size?.id ?? null,
    quantity: 1,
    context,
  });
  if (!plan.ok) return plan;
  addToCart({
    productId: product.id,
    slug: product.slug,
    productName: product.name,
    categoryName: product.categoryName,
    image: product.image ?? PRODUCT_PLACEHOLDER_IMAGE,
    selectedVariant: size?.id ?? null,
    variantLabel: size?.label ?? null,
    unitPrice: size ? size.price : product.price,
    quantity: 1,
    quantityEnabled: true,
    customization: { extras: [] },
    deliveryType: plan.deliveryType,
    deliveryDate: plan.date,
    deliveryTime: plan.slotLabel,
    branch: plan.branchId,
    addedAt: Date.now(),
  });
  return plan;
}

function SuggestionCard({
  product,
  context,
  locked,
  linkToProduct,
  onAdded,
  onError,
}: {
  product: CartSuggestion;
  context: DeliveryContext;
  /** shown from an earlier answer while the server checks again — not added until it has */
  locked: boolean;
  linkToProduct: boolean;
  onAdded: (name: string, date: string, slotLabel: string) => void;
  onError: (message: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [added, setAdded] = useState(false);

  const add = async (size: Size | null): Promise<boolean> => {
    onError(null);
    if (locked) return false;
    setBusy(true);
    const plan = await addSuggestion(product, size, context);
    setBusy(false);
    if (!plan.ok) {
      onError(plan.message);
      return false;
    }
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1600);
    onAdded(product.name, plan.date, plan.slotLabel);
    return true;
  };

  // a product with sizes: never chosen for the customer — a compact picker opens
  const onPlus = () => {
    if (busy || locked) return;
    if (product.sizeLabel) setPicking(true);
    else void add(null);
  };

  const name = <span className="line-clamp-2 font-sans text-[12.5px] font-medium leading-snug text-espresso">{product.name}</span>;

  return (
    <li className="w-[38%] shrink-0 snap-start sm:w-[168px]">
      <div className={`relative aspect-square overflow-hidden rounded-lg bg-gradient-to-br ${product.gradient}`}>
        {product.image ? (
          <Image src={product.image} alt={product.name} fill sizes="(max-width: 640px) 40vw, 168px" className="object-cover" />
        ) : (
          <span className="absolute inset-0 grid place-items-center font-serif text-3xl leading-none text-espresso/25 select-none">
            {product.name.charAt(0)}
          </span>
        )}
        <ProductMarks marks={product.marks} country={worldCountryFor(product)} size="small" className="absolute left-2 top-2" />
        <button
          type="button"
          onClick={onPlus}
          disabled={busy || locked}
          aria-label={added ? `${product.name} sepete eklendi` : product.sizeLabel ? `${product.name}: seçenek seçip ekle` : `${product.name}: sepete ekle`}
          aria-haspopup={product.sizeLabel ? "dialog" : undefined}
          className="absolute bottom-1 right-1 flex h-11 w-11 items-center justify-center disabled:cursor-wait"
        >
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-full shadow-[0_1px_3px_rgba(60,40,30,0.18)] transition-colors ${
              added ? "bg-burgundy text-cream-light" : "bg-cream-light text-burgundy hover:bg-burgundy hover:text-cream-light"
            } ${busy || locked ? "opacity-60" : ""}`}
          >
            {added ? (
              <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.2 4.2L19 7" />
              </svg>
            ) : (
              <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            )}
          </span>
        </button>
      </div>
      <div className="mt-1.5">
        {linkToProduct ? (
          <Link href={`/urunler/${product.slug}`} className="block hover:text-burgundy">
            {name}
          </Link>
        ) : (
          name
        )}
        <p className="mt-0.5 flex items-center gap-1.5 font-sans text-[12.5px] font-semibold text-burgundy">
          {product.displayPrice}
          {product.label && <InlineLabel label={product.label} />}
        </p>
      </div>
      {picking && (
        <SizePicker
          product={product}
          busy={busy}
          onClose={() => setPicking(false)}
          onAdd={async (size) => {
            if (await add(size)) setPicking(false);
          }}
        />
      )}
    </li>
  );
}

/** The compact option picker for a suggestion with sizes: a sheet on phones, a small dialog on larger screens. */
function SizePicker({
  product,
  busy,
  onClose,
  onAdd,
}: {
  product: CartSuggestion;
  busy: boolean;
  onClose: () => void;
  onAdd: (size: Size) => void;
}) {
  const titleId = useId();
  // sold only by weight: 1 kg to start with, as on the product page; otherwise never chosen for the customer
  const [sizeId, setSizeId] = useState<string | null>(isWeightOnly(product.sizes) ? (defaultOption(product.sizes)?.id ?? null) : null);
  const selected = product.sizes.find((s) => s.id === sizeId) ?? null;
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" onClick={onClose}>
      <div aria-hidden className="absolute inset-0 bg-espresso/30 animate-[fade-in_180ms_ease-out]" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[380px] rounded-t-xl border border-sand-light bg-cream-light p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] animate-[sheet-in_200ms_ease-out] sm:rounded-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p id={titleId} className="font-serif text-[17px] leading-snug text-burgundy">
              {product.name}
            </p>
            <p className="mt-0.5 font-sans text-[12px] text-taupe">{product.sizeLabel}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Kapat" className="-mr-2 -mt-2 flex h-11 w-11 items-center justify-center text-taupe hover:text-burgundy">
            <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div role="radiogroup" aria-label={product.sizeLabel ?? "Seçenek"} className="mt-3 grid grid-cols-2 gap-2">
          {product.sizes.map((s, i) => {
            const on = s.id === sizeId;
            return (
              <button
                key={s.id}
                ref={i === 0 ? first : undefined}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setSizeId(s.id)}
                className={`flex min-h-11 flex-col items-start justify-center rounded-md border px-3 py-2 text-left font-sans transition-colors ${
                  on ? "border-burgundy bg-burgundy/[0.06] text-burgundy" : "border-sand text-espresso hover:border-burgundy/50"
                }`}
              >
                <span className="text-[13px] font-medium leading-tight">{s.label}</span>
                <span className="mt-0.5 text-[12.5px] font-semibold text-burgundy">{formatTL(s.price)}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => selected && onAdd(selected)}
          disabled={!selected || busy}
          className="mt-4 flex h-12 w-full items-center justify-center rounded-md bg-burgundy font-sans text-[14px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light disabled:opacity-60"
        >
          {busy ? "Kontrol ediliyor…" : selected ? `Sepete Ekle · ${formatTL(selected.price)}` : "Seçenek seçin"}
        </button>
      </div>
    </div>
  );
}

/** A card's outline while the server answers — a card's size, so the row doesn't jump when they arrive. */
function SkeletonCard() {
  return (
    <li aria-hidden className="w-[38%] shrink-0 sm:w-[168px]">
      <div className="aspect-square animate-pulse rounded-lg bg-sand-light motion-reduce:animate-none" />
      <div className="mt-2 h-3 w-3/4 animate-pulse rounded bg-sand-light motion-reduce:animate-none" />
      <div className="mt-1.5 h-3 w-1/3 animate-pulse rounded bg-sand-light/70 motion-reduce:animate-none" />
    </li>
  );
}

/**
 * "Siparişinizi Tamamlayın" (mini cart, /sepet under the lines, /checkout
 * before the summary): a horizontal row of products that go with the cart, picked by the server
 * in one request (POST /api/cart-suggestions — published, current prices,
 * the branch's stock and the cart's shipping day). Asked as soon as the cart,
 * the place and the time are known, never holding the page; an answer is
 * only shown for the cart + place + time it was asked for (a newer question
 * cancels the older one). While it loads, card outlines hold the place.
 * Adding goes through the cart like any other line, at the cart's shipping
 * time — the time never moves; the totals, the delivery minimum and the
 * shipping check follow the cart. Hidden when nothing fits, before an address
 * / store is known, or while the cart's time itself isn't valid.
 */
/** Desktop arrows for the row: shown only when the row is wider than its box. */
function useRowScroll(deps: unknown[]) {
  const ref = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ prev: false, next: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setEdge({ prev: el.scrollLeft > 4, next: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  const step = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.8), behavior: "smooth" });
  };
  return { ref, edge, step };
}

function RowArrow({ dir, disabled, onClick }: { dir: 1 | -1; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={dir === 1 ? "Sonraki öneriler" : "Önceki öneriler"}
      className="flex h-8 w-8 items-center justify-center rounded-full border border-sand text-burgundy transition-colors hover:border-burgundy/50 disabled:cursor-default disabled:opacity-35 disabled:hover:border-sand"
    >
      <svg aria-hidden className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d={dir === 1 ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} />
      </svg>
    </button>
  );
}

export function CartSuggestions({
  context,
  hydrated,
  linkToProducts = false,
  className = "",
  compact = false,
}: {
  /** the context the order is checked with on this page; null = none (yet) */
  context: DeliveryContext | null;
  /**
   * the delivery provider has handed out the stored choice (it loads the
   * zone map first); until then the stored place itself is used, so the
   * question isn't held back by that load — the server resolves the branch
   */
  hydrated: boolean;
  /** product names link to their page (not on checkout: the form stays) */
  linkToProducts?: boolean;
  className?: string;
  /** the mini cart: a smaller heading, no sub-line */
  compact?: boolean;
}) {
  const items = useCart();
  const now = useNow();
  const titleId = useId();

  // the stored place, read once on the client (storage isn't there on the server render)
  const [stored, setStored] = useState<DeliveryContext | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one read after mount; the provider takes over once hydrated
    setStored(readStoredPlace());
  }, []);
  const place = placeOf(hydrated ? context : (context ?? stored));

  // a time that has passed is the cart's own problem (moved there, blocked at checkout) — nothing is offered for it
  const plan = cartDeliveryPlan(items);
  const planStart = slotStartOf(plan.slotLabel);
  const planKnown = Boolean(place && plan.date && planStart && !plan.incomplete);
  const timeOk = Boolean(
    planKnown && now && plan.date! >= istanbulDateISO(now) && !slotHasStarted(plan.date!, planStart!, now),
  );
  // which products are in the cart (in the order they were added) matters, not quantities or sizes
  const productIds = [...new Set(items.map((i) => i.productId))];
  const scope = timeOk && place ? JSON.stringify([place, plan.date, plan.slotLabel]) : null;
  const key = scope ? JSON.stringify([scope, productIds]) : null;

  const [answer, setAnswer] = useState<{ key: string; scope: string; suggestions: CartSuggestion[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    const cached = answers.get(key);
    const [scopeJson, ids] = JSON.parse(key) as [string, string[]];
    if (cached && Date.now() - cached.at < FRESH_MS) {
      // the same cart + place + time was answered moments ago in this tab (e.g. /sepet -> /checkout): no new request
      // eslint-disable-next-line react-hooks/set-state-in-effect -- adopting a cached server answer, not derived state
      setAnswer({ key, scope: scopeJson, suggestions: cached.suggestions });
      return;
    }
    const [place, date] = JSON.parse(scopeJson) as [DeliveryContext, string];
    const ctrl = new AbortController();
    fetch("/api/cart-suggestions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ context: place, date, items: ids.map((productId) => ({ productId })) }),
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<{ suggestions?: CartSuggestion[] }>) : null))
      .then((data) => {
        const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : [];
        if (data) answers.set(key, { at: Date.now(), suggestions });
        if (!ctrl.signal.aborted) setAnswer({ key, scope: scopeJson, suggestions });
      })
      .catch(() => {
        // a cancelled question changes nothing; a failed one shows no suggestions
        if (!ctrl.signal.aborted) setAnswer({ key, scope: scopeJson, suggestions: [] });
      });
    return () => ctrl.abort();
  }, [key]);

  const [notice, setNotice] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
  }, []);
  const onAdded = (name: string, date: string, slotLabel: string) => {
    setNotice(`${name} sepetinize eklendi. Gönderim zamanınız değişmedi: ${dateSlotText(date, slotLabel)}.`);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 6000);
  };

  // the answer for this cart + place + time (checked: "Sepete Ekle" works) — never one for another place or time.
  // While it is being asked again, the cards already there stay, locked: the tab's older answer for the same
  // question, or — when only the cart changed (a line added / removed) — the last one minus what is in the cart now.
  const verified = key && answer?.key === key ? answer.suggestions : undefined;
  const earlier =
    verified === undefined && key
      ? (answers.get(key)?.suggestions ??
        (scope && answer?.scope === scope ? answer.suggestions.filter((s) => !productIds.includes(s.id)) : undefined))
      : undefined;
  const suggestions = verified ?? (earlier && earlier.length > 0 ? earlier : undefined);
  const locked = verified === undefined;
  const shown = (suggestions ?? []).slice(0, SUGGESTION_LIMIT);
  // the answer is on its way (or the clock is about to let it go) and this cart has pairings: hold the place
  const loading = suggestions === undefined && planKnown && (now === null || timeOk) && cartHasSuggestionRule(items);
  const { ref: rowRef, edge: rowEdge, step: rowStep } = useRowScroll([shown.length, loading]);

  const status = (
    <>
      <p aria-live="polite" className={notice ? "mt-2 font-sans text-[12.5px] leading-relaxed text-burgundy" : "sr-only"}>
        {notice}
      </p>
      {addError && (
        <p role="alert" className="mt-2 font-sans text-[12px] leading-snug text-chocolate-light">
          {addError}
        </p>
      )}
    </>
  );

  if (!place || (shown.length === 0 && !loading)) return notice ? <div className={className}>{status}</div> : null;

  return (
    // contain: inline-size — the row's cards never widen the page / grid column around it; only the row scrolls
    <section
      aria-labelledby={titleId}
      aria-busy={loading || locked || undefined}
      className={`min-w-0 max-w-full [contain:inline-size] ${className ?? ""}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id={titleId}
          className={
            compact
              ? "font-serif text-[17px] font-semibold leading-tight text-burgundy"
              : "font-serif text-[20px] font-semibold leading-tight text-burgundy md:text-[22px]"
          }
        >
          Siparişinizi Tamamlayın
        </h2>
        {(rowEdge.prev || rowEdge.next) && (
          <div className="hidden shrink-0 gap-1.5 [@media(hover:hover)]:flex">
            <RowArrow dir={-1} disabled={!rowEdge.prev} onClick={() => rowStep(-1)} />
            <RowArrow dir={1} disabled={!rowEdge.next} onClick={() => rowStep(1)} />
          </div>
        )}
      </div>
      {!compact && (
        <p className="mt-1 font-sans text-[12.5px] leading-relaxed text-warm-brown">
          Siparişinizle aynı gönderim zamanında hazırlanabilecek lezzetler.
        </p>
      )}
      {status}
      {/* a horizontal row — swiped, never moving by itself; the next card peeks in at the edge */}
      <ul
        ref={rowRef}
        className={`mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          compact ? "-mx-5 scroll-px-5 px-5" : "-mx-1 px-1"
        }`}
      >
        {loading
          ? Array.from({ length: 3 }, (_, i) => <SkeletonCard key={i} />)
          : shown.map((p) => (
              <SuggestionCard
                key={p.id}
                product={p}
                context={place}
                locked={locked}
                linkToProduct={linkToProducts}
                onAdded={onAdded}
                onError={setAddError}
              />
            ))}
      </ul>
    </section>
  );
}
