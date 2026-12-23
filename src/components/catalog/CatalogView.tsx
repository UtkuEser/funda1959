"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Container } from "@/components/shared/Container";
import { ProductGridCard } from "./ProductGridCard";
import { useDelivery } from "@/lib/delivery/context";
import { useIncrementalCatalogVerdicts } from "@/lib/delivery/use-catalog-verdicts";
import { usePricedProducts } from "@/lib/pricing/prices-context";
import { CategoryNav } from "./CategoryNav";
import { categoryTree } from "@/lib/catalog/taxonomy";
import { resolveCatalogListing, catalogVersion, type CatalogProduct } from "@/lib/data";

type SortKey = "recommended" | "bestsellers" | "new" | "price-asc" | "price-desc";

const SORTS: { value: SortKey; label: string }[] = [
  { value: "recommended", label: "Önerilen" },
  { value: "bestsellers", label: "Çok Satanlar" },
  { value: "new", label: "Yeni Ürünler" },
  { value: "price-asc", label: "Fiyat: Artan" },
  { value: "price-desc", label: "Fiyat: Azalan" },
];

const PAGE_SIZE = 12;
/** a listing this small is shown whole (no "Daha Fazla" for a last few products, e.g. Dünya Lezzetleri's 13) */
const SHOW_ALL_UP_TO = 16;
const firstPage = (total: number) => (total <= SHOW_ALL_UP_TO ? Math.max(total, PAGE_SIZE) : PAGE_SIZE);

/**
 * The one product listing: /lezzetlerimiz ("tumu") and every
 * /lezzetlerimiz/[kategori] render this with their slug.
 *
 * Filters (2026-12-22 revize): category navigation, sorting and one filter —
 * "Bugün Teslim". The size, occasion and "Kişiye Özel" filters are gone (a
 * product's sizes stay on its own page).
 *
 * "Bugün Teslim" asks the central availability engine (/api/availability,
 * kind "catalog": the branch serving the saved address, or the chosen store
 * for pickup; that branch's stock, today's remaining delivery windows, lead
 * times) — the same verdict as each card's delivery label, read fresh from
 * the panel's stock and slot changes. No address or store yet: it never
 * assumes a branch, it opens the address / store picker and applies once one
 * is chosen. Off: the listing and its earliest-delivery labels are as before.
 */
export function CatalogView({ slug = "tumu", visible: visibleListings = null }: { slug?: string; visible?: string[] | null }) {
  const version = catalogVersion();
  // the category menu: the taxonomy's categories that have products (the
  // server knows the whole catalog; this page holds only its listing's products)
  const tree = useMemo(() => categoryTree(visibleListings ? new Set(visibleListings) : null), [visibleListings]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the catalog changes with `version`
  const listing = useMemo(() => resolveCatalogListing(slug) ?? resolveCatalogListing("tumu")!, [slug, version]);
  const [todayOn, setTodayOn] = useState(false);
  // bumped each time "Bugün Teslim" is switched on: the filter reads fresh stock / slot state
  const [todayEpoch, setTodayEpoch] = useState(0);

  // "Bugün Teslim" uses the engine's verdict for the saved address / store — the
  // same source as each card's delivery label — so filter and label always agree
  const { isResolved, isHydrated, context, branchName, openSelector } = useDelivery();
  const [sort, setSort] = useState<SortKey>("recommended");
  const [visible, setVisible] = useState(() => firstPage(listing.products.length));

  const mainLabel = tree.find((m) => m.slug === listing.mainSlug)?.label ?? listing.mainSlug;

  // current prices (D5), so "price" sorting follows what the cards show
  const listingProducts = usePricedProducts(listing.products);

  // sorted (sorting needs no verdict)
  const filtered = useMemo(() => {
    const sorted: CatalogProduct[] = [...listingProducts];
    if (sort === "price-asc") sorted.sort((a, b) => a.cardPrice - b.cardPrice);
    else if (sort === "price-desc") sorted.sort((a, b) => b.cardPrice - a.cardPrice);
    else if (sort === "bestsellers") sorted.sort((a, b) => Number(!!b.isBestSeller) - Number(!!a.isBestSeller));
    else if (sort === "new") sorted.sort((a, b) => Number(!!b.isNew) - Number(!!a.isNew));
    else sorted.sort((a, b) => Number(!!b.isFeatured) - Number(!!a.isFeatured));

    return sorted;
  }, [listingProducts, sort]);

  // verdicts for the cards on screen; for the whole listing only while
  // "Bugün Teslim" filters by them (gathered once per location, then kept)
  const todayActive = todayOn && isResolved;
  const verdictIds = useMemo(
    () => (todayActive ? listing.products.map((p) => p.id) : filtered.slice(0, visible).map((p) => p.id)),
    [todayActive, listing, filtered, visible],
  );
  const { verdicts, pending } = useIncrementalCatalogVerdicts(verdictIds, todayEpoch);
  // the filter decides only once every product of the listing was answered for this location
  const todayPending = todayActive && pending;

  const results = useMemo(
    () => (todayActive ? filtered.filter((p) => verdicts[p.id]?.available === true) : filtered),
    [filtered, todayActive, verdicts],
  );

  // Reset pagination when the result set changes (render-phase state adjust).
  const signature = `${listing.slug}|${todayActive ? `today:${JSON.stringify(context)}` : ""}|${sort}`;
  const [prevSignature, setPrevSignature] = useState(signature);
  if (signature !== prevSignature) {
    setPrevSignature(signature);
    setVisible(firstPage(listing.products.length));
  }

  // no address or store yet: never a default branch — ask for one; the filter applies once chosen
  const toggleToday = () => {
    if (todayOn) {
      setTodayOn(false);
      return;
    }
    setTodayOn(true);
    setTodayEpoch((n) => n + 1);
    if (!isResolved) openSelector();
  };
  const where =
    context.fulfillmentType === "pickup"
      ? branchName
        ? `${branchName} mağazasından teslim`
        : null
      : context.neighborhood
        ? `${context.neighborhood}, ${context.district}${branchName ? ` · ${branchName} şubesi` : ""}`
        : null;

  return (
    <>
      {/* Compact header — offset clears the fixed site header */}
      <section className="border-b border-sand-light bg-cream-light">
        <Container className="pt-24 pb-7 md:pt-28 md:pb-9">
          {listing.slug !== "tumu" && (
            <nav aria-label="Sayfa konumu" className="mb-4 flex flex-wrap items-center gap-1.5 font-sans text-[12.5px] text-taupe">
              <Link href="/" className="hover:text-burgundy">Anasayfa</Link>
              <span aria-hidden>/</span>
              <Link href="/lezzetlerimiz" className="hover:text-burgundy">Lezzetlerimiz</Link>
              {listing.subSlug && (
                <>
                  <span aria-hidden>/</span>
                  <Link href={`/lezzetlerimiz/${listing.mainSlug}`} className="hover:text-burgundy">{mainLabel}</Link>
                </>
              )}
              <span aria-hidden>/</span>
              <span className="text-warm-brown">{listing.title}</span>
            </nav>
          )}
          <h1 className="font-serif text-[32px] font-semibold leading-[1.1] text-burgundy md:text-[40px]">
            {listing.title}
          </h1>
          {listing.description && (
            <p className="mt-3 max-w-2xl font-sans text-[15px] leading-relaxed text-warm-brown">
              {listing.description}
            </p>
          )}
        </Container>
      </section>

      {/* Category nav (phones, tablets): main categories, then the selected one's sub-categories */}
      <div className="border-b border-sand-light bg-cream-light lg:hidden">
        <Container className="py-3">
          <CategoryNav variant="bar" tree={tree} activeMain={listing.mainSlug} activeSub={listing.subSlug} />
        </Container>
      </div>

      <Container className="py-8 md:py-12">
        <div className="lg:grid lg:grid-cols-[228px_minmax(0,1fr)] lg:gap-10 xl:gap-12">
          {/* Category nav (desktop): the two-level side list */}
          <aside className="hidden lg:block">
            <div className="sticky top-28">
              <CategoryNav variant="side" tree={tree} activeMain={listing.mainSlug} activeSub={listing.subSlug} />
            </div>
          </aside>
          <div className="min-w-0">
        {/* Toolbar */}
        <div className="mb-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-sand-light pb-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="font-sans text-[14px] text-warm-brown" aria-live="polite">
              {todayPending ? (
                "Bugün teslim edilebilen ürünler hesaplanıyor…"
              ) : (
                <>
                  <span className="font-semibold text-espresso">{results.length}</span> ürün
                </>
              )}
            </p>
            {isHydrated && (
              <button
                type="button"
                onClick={toggleToday}
                aria-pressed={todayOn}
                className={`rounded-md px-2.5 py-1 font-sans text-[13px] transition-colors ${
                  todayOn ? "bg-burgundy/[0.07] font-semibold text-burgundy" : "font-medium text-taupe hover:text-burgundy"
                }`}
              >
                Bugün Teslim
              </button>
            )}
          </div>

          <label className="flex items-center gap-2">
            <span className="hidden font-sans text-[13px] text-taupe sm:inline">Sırala</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              className="rounded-md border border-sand bg-cream-light px-3 py-2 font-sans text-[13px] font-medium text-espresso focus:border-burgundy focus:outline-none"
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>


        {/* "Bugün Teslim": for which address / store, or a request to choose one */}
        {todayOn && (
          <div className="-mt-3 mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-[13px] text-warm-brown">
            {isResolved && where ? (
              <span>
                Bugün teslim için: <span className="font-semibold text-espresso">{where}</span>
              </span>
            ) : (
              <span>Bugün teslim edilebilen ürünleri görmek için adresinizi veya teslim alacağınız mağazayı seçin.</span>
            )}
            <button
              type="button"
              onClick={() => openSelector()}
              className="font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-4 hover:decoration-burgundy"
            >
              {isResolved ? "Değiştir" : "Adres veya mağaza seç"}
            </button>
          </div>
        )}

        {/* Grid */}
        {todayPending ? (
          <div className="rounded-lg border border-sand-light bg-cream-light px-6 py-16 text-center" aria-busy="true">
            <p className="font-sans text-[14.5px] text-warm-brown">Bugün teslim edilebilen ürünler hesaplanıyor…</p>
          </div>
        ) : results.length === 0 ? (
          <div className="rounded-lg border border-sand-light bg-cream-light px-6 py-16 text-center">
            <p className="font-serif text-[20px] font-medium text-burgundy">
              {todayActive
                ? context.fulfillmentType === "pickup"
                  ? "Seçtiğiniz mağazada bugün teslim edilebilecek ürün kalmadı."
                  : "Seçtiğiniz adrese bugün teslim edilebilecek ürün kalmadı."
                : "Bu kategoride şu an ürün bulunmuyor."}
            </p>
            {todayActive && (
              <p className="mx-auto mt-2 max-w-md font-sans text-[14px] leading-relaxed text-warm-brown">
                Ürünlerin en erken teslim tarihlerini görmek için filtreyi kaldırabilir ya da başka bir adres veya mağaza seçebilirsiniz.
              </p>
            )}
            {todayActive && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setTodayOn(false)}
                  className="inline-flex rounded-md bg-burgundy px-5 py-2.5 font-sans text-[13px] font-semibold text-cream-light hover:bg-chocolate-light"
                >
                  Filtreyi Kaldır
                </button>
                <button
                  type="button"
                  onClick={() => openSelector()}
                  className="inline-flex rounded-md border border-burgundy/30 px-5 py-2.5 font-sans text-[13px] font-semibold text-burgundy hover:border-burgundy"
                >
                  Adres veya Mağaza Değiştir
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-5 md:grid-cols-3 md:gap-x-6">
              {results.slice(0, visible).map((p, i) => (
                <ProductGridCard key={p.id} product={p} verdict={verdicts[p.id]} headingLevel={2} rank={i} />
              ))}
            </div>

            {visible < results.length && (
              <div className="mt-12 text-center">
                <button
                  type="button"
                  onClick={() => setVisible((v) => v + PAGE_SIZE)}
                  className="inline-flex rounded-md border border-burgundy/30 px-8 py-3 font-sans text-[14px] font-semibold text-burgundy transition-colors hover:bg-burgundy hover:text-cream-light"
                >
                  Daha Fazla Göster
                </button>
                <p className="mt-3 font-sans text-[12px] text-taupe">
                  {Math.min(visible, results.length)} / {results.length}
                </p>
              </div>
            )}

            {todayOn && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  onClick={() => setTodayOn(false)}
                  className="font-sans text-[13px] font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-4 hover:decoration-burgundy"
                >
                  Filtreyi Kaldır
                </button>
              </div>
            )}
          </>
        )}
          </div>
        </div>
      </Container>
    </>
  );
}
