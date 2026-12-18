"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Container } from "@/components/shared/Container";
import { SampleDataNote } from "@/components/delivery/SampleDataNote";
import { ProductGridCard } from "./ProductGridCard";
import { useDelivery } from "@/lib/delivery/context";
import { useIncrementalCatalogVerdicts } from "@/lib/delivery/use-catalog-verdicts";
import { usePricedProducts } from "@/lib/pricing/prices-context";
import { CategoryNav } from "./CategoryNav";
import { categoryTree } from "@/lib/catalog/taxonomy";
import {
  catalogPastaOccasions,
  catalogServingOptions,
  cakeCatalogSlugs,
  resolveCatalogListing,
  catalogVersion,
  type CatalogProduct,
} from "@/lib/data";

type SortKey = "recommended" | "bestsellers" | "new" | "price-asc" | "price-desc";
type QuickKey = "today" | "customizable";

const SORTS: { value: SortKey; label: string }[] = [
  { value: "recommended", label: "Önerilen" },
  { value: "bestsellers", label: "Çok Satanlar" },
  { value: "new", label: "Yeni Ürünler" },
  { value: "price-asc", label: "Fiyat: Artan" },
  { value: "price-desc", label: "Fiyat: Azalan" },
];

const QUICK: { value: QuickKey; label: string }[] = [
  { value: "today", label: "Bugün Teslim" },
  { value: "customizable", label: "Kişiye Özel" },
];

const PAGE_SIZE = 12;

/**
 * The one product listing: /lezzetlerimiz ("tumu") and every
 * /lezzetlerimiz/[kategori] render this with their slug.
 */
export function CatalogView({ slug = "tumu", visible: visibleListings = null }: { slug?: string; visible?: string[] | null }) {
  const version = catalogVersion();
  // the category menu: the taxonomy's categories that have products (the
  // server knows the whole catalog; this page holds only its listing's products)
  const tree = useMemo(() => categoryTree(visibleListings ? new Set(visibleListings) : null), [visibleListings]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the catalog changes with `version`
  const listing = useMemo(() => resolveCatalogListing(slug) ?? resolveCatalogListing("tumu")!, [slug, version]);
  const [occasion, setOccasion] = useState("all");
  const [serving, setServing] = useState("all");
  const [quickState, setQuick] = useState<QuickKey[]>([]);

  // "Bugün Teslim" uses the engine's verdict for the saved address — the same
  // source as each card's delivery label — so filter and label always agree
  const { isResolved } = useDelivery();
  const [sort, setSort] = useState<SortKey>("recommended");
  const [visible, setVisible] = useState(PAGE_SIZE);

  const showPastaFilters = cakeCatalogSlugs.includes(listing.slug);
  const mainLabel = tree.find((m) => m.slug === listing.mainSlug)?.label ?? listing.mainSlug;

  // current prices (D5), so "price" sorting follows what the cards show
  const listingProducts = usePricedProducts(listing.products);

  // every filter but "Bugün Teslim", sorted — it needs no verdict
  const customizableOnly = quickState.includes("customizable");
  const filtered = useMemo(() => {
    let list: CatalogProduct[] = listingProducts;

    if (customizableOnly) list = list.filter((p) => p.customizable);

    if (showPastaFilters && occasion !== "all") {
      list = list.filter((p) => p.occasions?.includes(occasion));
    }
    if (showPastaFilters && serving !== "all") {
      list = list.filter((p) => p.servingOptions?.includes(serving));
    }

    const sorted = [...list];
    if (sort === "price-asc") sorted.sort((a, b) => a.cardPrice - b.cardPrice);
    else if (sort === "price-desc") sorted.sort((a, b) => b.cardPrice - a.cardPrice);
    else if (sort === "bestsellers") sorted.sort((a, b) => Number(!!b.isBestSeller) - Number(!!a.isBestSeller));
    else if (sort === "new") sorted.sort((a, b) => Number(!!b.isNew) - Number(!!a.isNew));
    else sorted.sort((a, b) => Number(!!b.isFeatured) - Number(!!a.isFeatured));

    return sorted;
  }, [listingProducts, occasion, serving, customizableOnly, sort, showPastaFilters]);

  // verdicts for the cards on screen; for the whole listing only while
  // "Bugün Teslim" filters by them (gathered once per location, then kept)
  const todayWanted = quickState.includes("today");
  const verdictIds = useMemo(
    () => (todayWanted ? listing.products.map((p) => p.id) : filtered.slice(0, visible).map((p) => p.id)),
    [todayWanted, listing, filtered, visible],
  );
  const verdicts = useIncrementalCatalogVerdicts(verdictIds);
  const canFilterToday = isResolved && Object.keys(verdicts).length > 0;
  const quick = useMemo(
    () => (canFilterToday ? quickState : quickState.filter((k) => k !== "today")),
    [quickState, canFilterToday],
  );

  const results = useMemo(
    () => (quick.includes("today") ? filtered.filter((p) => verdicts[p.id]?.available) : filtered),
    [filtered, quick, verdicts],
  );

  // Reset pagination when the result set changes (render-phase state adjust).
  const signature = `${listing.slug}|${occasion}|${serving}|${quick.join(",")}|${sort}`;
  const [prevSignature, setPrevSignature] = useState(signature);
  if (signature !== prevSignature) {
    setPrevSignature(signature);
    setVisible(PAGE_SIZE);
  }

  const toggleQuick = (value: QuickKey) =>
    setQuick((cur) => (cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]));

  const resetAll = () => {
    setOccasion("all");
    setServing("all");
    setQuick([]);
  };

  const hasActiveFilters = quick.length > 0 || occasion !== "all" || serving !== "all";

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
        {/* Contextual filters — pasta only */}
        {showPastaFilters && (
          <div className="mb-6 space-y-2">
            <ChipRow
              options={catalogPastaOccasions}
              value={occasion}
              onChange={setOccasion}
            />
            <ChipRow
              options={[{ value: "all", label: "Tüm boyutlar" }, ...catalogServingOptions.map((s) => ({ value: s, label: s }))]}
              value={serving}
              onChange={setServing}
              muted
            />
          </div>
        )}

        {/* Toolbar */}
        <div className="mb-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-sand-light pb-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="font-sans text-[14px] text-warm-brown">
              <span className="font-semibold text-espresso">{results.length}</span> ürün
            </p>
            <div className="flex items-center gap-1.5">
              {QUICK.filter((q) => q.value !== "today" || canFilterToday).map((q) => {
                const on = quick.includes(q.value);
                return (
                  <button
                    key={q.value}
                    type="button"
                    onClick={() => toggleQuick(q.value)}
                    aria-pressed={on}
                    className={`rounded-md px-2.5 py-1 font-sans text-[13px] transition-colors ${
                      on
                        ? "bg-burgundy/[0.07] font-semibold text-burgundy"
                        : "font-medium text-taupe hover:text-burgundy"
                    }`}
                  >
                    {q.label}
                  </button>
                );
              })}
            </div>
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

        <SampleDataNote className="-mt-4 mb-6" />

        {/* Grid */}
        {results.length === 0 ? (
          <div className="rounded-lg border border-sand-light bg-cream-light px-6 py-16 text-center">
            <p className="font-serif text-[20px] font-medium text-burgundy">
              Bu filtrelere uygun ürün bulunamadı.
            </p>
            <button
              type="button"
              onClick={resetAll}
              className="mt-4 inline-flex rounded-md bg-burgundy px-5 py-2.5 font-sans text-[13px] font-semibold text-cream-light hover:bg-chocolate-light"
            >
              Filtreleri Temizle
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-5 md:grid-cols-3 md:gap-x-6">
              {results.slice(0, visible).map((p) => (
                <ProductGridCard key={p.id} product={p} verdict={verdicts[p.id]} />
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

            {hasActiveFilters && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  onClick={resetAll}
                  className="font-sans text-[13px] font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-4 hover:decoration-burgundy"
                >
                  Filtreleri Temizle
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

function ChipRow({
  options,
  value,
  onChange,
  muted = false,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  muted?: boolean;
}) {
  return (
    <div className="-mx-1 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 font-sans transition-colors ${
              muted ? "text-[12.5px]" : "text-[13px]"
            } ${
              active
                ? "bg-burgundy/[0.07] font-semibold text-burgundy"
                : `font-medium ${muted ? "text-taupe" : "text-warm-brown"} hover:text-burgundy`
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
