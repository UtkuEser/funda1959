"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Container } from "@/components/shared/Container";
import { useCart } from "@/lib/use-cart";
import { formatTL, quantityTotal, subtotal } from "@/lib/cart-utils";
import { categoryTree, LEGACY_LISTING_REDIRECTS, listingRef } from "@/lib/catalog/taxonomy";
import { useDelivery } from "@/lib/delivery/context";
import type { QuickOrderPageResult } from "@/lib/quick-order-server";
import { DeliveryContextControl } from "@/components/delivery/DeliveryContextControl";
import { CategoryNav } from "@/components/catalog/CategoryNav";
import { QuickOrderProductRow } from "./QuickOrderProductRow";
import { QuickOrderCartSummary } from "./QuickOrderCartSummary";

type QuickFilter = "all" | "bestseller";

/** Delivery timing is filtered by the engine's verdict ("Bugün Teslim" below), not a product flag. */
const QUICK_FILTERS: { value: QuickFilter; label: string }[] = [
  { value: "all", label: "Tümü" },
  { value: "bestseller", label: "Çok Satanlar" },
];

/** rows asked for per further page (the server's own page size bounds it) */
const PAGE_SIZE = 24;
/** typing pause before the search goes to the server */
const SEARCH_DEBOUNCE_MS = 220;
/** start loading the next page this far before the end of the list comes into view */
const PREFETCH_MARGIN_PX = 900;
/** a first page seen in the last seconds is shown again at once (category back and forth) */
const FIRST_PAGE_REUSE_MS = 15_000;

/** what the server filters by — one list per key */
type ListKey = [category: string, quick: QuickFilter, query: string, availableToday: boolean, context: unknown];
const keyOf = (k: ListKey) => JSON.stringify(k);
const INITIAL_KEY = keyOf(["tumu", "all", "", false, null]);

type ListState = Omit<QuickOrderPageResult, "offset"> & { key: string };

async function fetchQuickOrderPage(key: string, offset: number, signal?: AbortSignal): Promise<QuickOrderPageResult> {
  const [category, quick, query, availableToday, context] = JSON.parse(key) as ListKey;
  const res = await fetch("/api/quick-order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ category, quick, query, availableToday, context, offset, limit: PAGE_SIZE }),
    signal,
  });
  if (!res.ok) throw new Error(`quick-order ${res.status}`);
  return (await res.json()) as QuickOrderPageResult;
}

/**
 * Hızlı Sipariş. The list lives on the server (`/api/quick-order`): the page
 * arrives with the first rows of "Tümü"; a category, filter or search asks for
 * its first page, and further rows load as the end of the list nears. Search
 * and filters still cover the whole catalog — only the rows on screen are
 * ever in the browser.
 */
export function QuickOrderPage({ initial, visible = null }: { initial: QuickOrderPageResult; visible?: string[] | null }) {
  const [category, setCategoryState] = useState("tumu");
  // the category menu: the shared taxonomy, categories without products left out
  const tree = useMemo(() => categoryTree(visible ? new Set(visible) : null), [visible]);
  const ref = category === "tumu" ? null : listingRef(category);
  const activeMain = ref ? ref.main.slug : "tumu";
  const activeSub = ref?.sub?.slug ?? null;
  // the chosen category is kept in the address (?kategori=): a reload keeps it
  const setCategory = useCallback((slug: string) => {
    setCategoryState(slug);
    const url = new URL(window.location.href);
    if (slug === "tumu") url.searchParams.delete("kategori");
    else url.searchParams.set("kategori", slug);
    window.history.replaceState(window.history.state, "", url);
  }, []);
  const [quick, setQuick] = useState<QuickFilter>("all");
  const [query, setQuery] = useState("");
  const [availableTodayOnly, setAvailableTodayOnly] = useState(false);

  const { context, isResolved, isHydrated, branchName, openSelector } = useDelivery();
  // "Bugün Teslim" without an address or store: never a default branch — ask for one
  const toggleToday = () => {
    if (availableTodayOnly) {
      setAvailableTodayOnly(false);
      return;
    }
    setAvailableTodayOnly(true);
    if (!isResolved) openSelector();
  };

  useEffect(() => {
    // read once on the client to avoid an SSR hydration mismatch
    const params = new URLSearchParams(window.location.search);
    if (params.get("availableToday") === "1") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAvailableTodayOnly(true);
    }
    // a former category address (before 2026-12-18) opens the category its products are now in
    const asked = params.get("kategori");
    const kategori = asked ? (LEGACY_LISTING_REDIRECTS[asked] ?? asked) : null;
    if (kategori && listingRef(kategori)) setCategoryState(kategori);
  }, []);

  const items = useCart();
  const count = quantityTotal(items);
  const sub = subtotal(items);

  const activeQuick = quick;

  // the search goes out once typing pauses (clearing it applies at once)
  const [searchQuery, setSearchQuery] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setSearchQuery(query.trim()), query.trim() ? SEARCH_DEBOUNCE_MS : 0);
    return () => window.clearTimeout(t);
  }, [query]);

  // "Bugün Teslim" only filters once the location is known (as before)
  const listKey = keyOf([category, activeQuick, searchQuery, availableTodayOnly && isResolved, isResolved ? context : null]);

  const [list, setList] = useState<ListState>(() => ({ ...initial, key: INITIAL_KEY }));
  const firstPages = useRef(new Map<string, { at: number; page: QuickOrderPageResult }>());
  const [reload, setReload] = useState(0);

  // the list as last rendered, for the answers that arrive later
  const shown = useRef(list);
  useEffect(() => {
    shown.current = list;
  }, [list]);

  // a new key (or a catalog change noticed while paging) -> its first page
  const handledReload = useRef(0);
  useEffect(() => {
    const restart = reload !== handledReload.current;
    handledReload.current = reload;
    if (!restart && shown.current.key === listKey) return;
    const cached = restart ? undefined : firstPages.current.get(listKey);
    if (cached && Date.now() - cached.at < FIRST_PAGE_REUSE_MS) {
      // a first page this list already received
      setList({ ...cached.page, key: listKey });
      return;
    }
    const ctrl = new AbortController();
    fetchQuickOrderPage(listKey, 0, ctrl.signal)
      .then((page) => {
        firstPages.current.set(listKey, { at: Date.now(), page });
        setList({ ...page, key: listKey });
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [listKey, reload]);

  // further rows: appended in order, never twice; a page cut from another
  // catalog version starts the list over (nothing skipped, nothing doubled)
  const loading = useRef(false);
  const loadMore = useCallback(() => {
    const cur = shown.current;
    if (loading.current || cur.nextOffset === null || cur.key !== listKey) return;
    loading.current = true;
    const { key, version } = cur;
    fetchQuickOrderPage(key, cur.nextOffset)
      .then((page) => {
        if (shown.current.key !== key) return; // the filters changed meanwhile
        if (page.version !== version) {
          firstPages.current.delete(key);
          setReload((n) => n + 1);
          return;
        }
        setList((c) => {
          if (c.key !== key || c.version !== version) return c;
          const seen = new Set(c.items.map((i) => i.product.id));
          return {
            ...c,
            total: page.total,
            nextOffset: page.nextOffset,
            items: [...c.items, ...page.items.filter((i) => !seen.has(i.product.id))],
          };
        });
      })
      .catch(() => {})
      .finally(() => {
        loading.current = false;
      });
  }, [listKey]);

  const sentinel = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef(loadMore);
  useEffect(() => {
    loadMoreRef.current = loadMore;
    // the end of the list is already in reach (short page, tall screen): keep going
    const el = sentinel.current;
    if (el && list.nextOffset !== null && el.getBoundingClientRect().top < window.innerHeight + PREFETCH_MARGIN_PX) loadMore();
  }, [loadMore, list]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMoreRef.current();
    }, { rootMargin: `0px 0px ${PREFETCH_MARGIN_PX}px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const products = list.items;

  return (
    <>
      <Container className="pt-24 pb-28 md:pt-28 lg:pb-16">
        <p className="font-sans text-[12px] font-semibold uppercase tracking-[0.16em] text-burgundy/55">
          Hızlı Sipariş
        </p>
        <h1 className="mt-2 font-serif text-[27px] font-semibold leading-[1.12] text-burgundy md:text-[36px]">
          Lezzetleri hızlıca seçin.
        </h1>
        <p className="mt-2 max-w-xl font-sans text-[14px] leading-relaxed text-warm-brown md:text-[15px]">
          Adresinizi girin; her ürünün bölgenizde bugün teslim edilebilirliğini görün.
        </p>

        <DeliveryContextControl className="mt-5" />

        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[220px_minmax(0,1fr)_320px] lg:gap-10">
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <CategoryNav tree={tree} activeMain={activeMain} activeSub={activeSub} onSelect={setCategory} />
          </aside>

          <div className="min-w-0">
            <label htmlFor="qo-search" className="sr-only">
              Ürün ara
            </label>
            <input
              id="qo-search"
            enterKeyHint="search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ürün ara..."
              className="h-11 w-full rounded-md border border-sand bg-cream-light px-4 font-sans text-[14px] text-espresso transition-colors placeholder:text-taupe focus:border-burgundy focus:outline-none"
            />

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {QUICK_FILTERS.map((f) => {
                const on = f.value === activeQuick;
                return (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setQuick(f.value)}
                    className={`rounded-md border px-3 py-1.5 font-sans text-[12.5px] transition-colors ${
                      on
                        ? "border-burgundy bg-burgundy/[0.05] font-semibold text-burgundy"
                        : "border-sand text-warm-brown hover:border-taupe"
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
              {isHydrated && (
                <button
                  type="button"
                  aria-pressed={availableTodayOnly}
                  onClick={toggleToday}
                  className={`rounded-md border px-3 py-1.5 font-sans text-[12.5px] transition-colors ${
                    availableTodayOnly
                      ? "border-burgundy bg-burgundy/[0.05] font-semibold text-burgundy"
                      : "border-sand text-warm-brown hover:border-taupe"
                  }`}
                >
                  Bugün Teslim
                </button>
              )}
            </div>

            <p className="mt-4 font-sans text-[12px] text-taupe">
              {list.total} ürün
              {isResolved && branchName ? ` · ${branchName} şubesinden` : ""}
            </p>
            {availableTodayOnly && !isResolved && (
              <p className="mt-2 font-sans text-[13px] text-warm-brown">
                Bugün teslim edilebilen ürünleri görmek için adresinizi veya teslim alacağınız mağazayı seçin.{" "}
                <button
                  type="button"
                  onClick={() => openSelector()}
                  className="font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-4 hover:decoration-burgundy"
                >
                  Adres veya mağaza seç
                </button>
              </p>
            )}

            {products.length > 0 ? (
              <div className="mt-1">
                {products.map((i) => (
                  <QuickOrderProductRow key={i.product.id} product={i.product} mode={i.mode} verdict={i.verdict} />
                ))}
              </div>
            ) : (
              <div className="mt-6 rounded-lg border border-sand-light bg-cream-light p-6 text-center">
                <p className="font-sans text-[14px] text-warm-brown">
                  {availableTodayOnly && isResolved
                    ? context.fulfillmentType === "pickup"
                      ? "Seçtiğiniz mağazada bugün teslim edilebilecek ürün kalmadı."
                      : "Seçtiğiniz adrese bugün teslim edilebilecek ürün kalmadı."
                    : "Aramanıza uygun ürün bulunamadı."}
                </p>
                {availableTodayOnly && isResolved && (
                  <button
                    type="button"
                    onClick={() => setAvailableTodayOnly(false)}
                    className="mt-3 mr-4 font-sans text-[13px] font-semibold text-burgundy transition-colors hover:text-chocolate-light"
                  >
                    Filtreyi Kaldır
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setQuick("all");
                    setCategory("tumu");
                    setAvailableTodayOnly(false);
                  }}
                  className="mt-3 font-sans text-[13px] font-semibold text-burgundy transition-colors hover:text-chocolate-light"
                >
                  Filtreleri temizle
                </button>
              </div>
            )}
            {/* end of the loaded rows: the next page loads before it comes into view */}
            <div ref={sentinel} aria-hidden className="h-px" />
          </div>

          <aside className="hidden lg:block">
            <div className="lg:sticky lg:top-24">
              <QuickOrderCartSummary />
            </div>
          </aside>
        </div>
      </Container>

      {count > 0 && (
        <div data-sticky-cta className="fixed inset-x-0 bottom-0 z-20 border-t border-sand-light bg-cream-light/95 px-4 py-3 backdrop-blur lg:hidden">
          <Link href="/sepet" className="flex items-center justify-between gap-3">
            <span className="font-sans text-[13px] font-medium text-espresso">
              {count} ürün · {formatTL(sub)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-burgundy px-4 py-2 font-sans text-[13px] font-semibold text-cream-light">
              Sepete Git <span aria-hidden>→</span>
            </span>
          </Link>
        </div>
      )}
    </>
  );
}
