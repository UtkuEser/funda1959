"use client";

import { Fragment, useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatTL } from "@/lib/cart-utils";
import { dayTime } from "@/lib/admin/format";
import { priceKey, type ProductPriceRecord } from "@/lib/pricing/prices";
import type { ProductStatus } from "@/lib/catalog/types";
import type { TagMark } from "@/lib/catalog/tags";
import type { WorldCountry } from "@/lib/catalog/world-flavours";
import { BadgeIcons } from "./ProductBadges";
import { ProductPriceEditor, type EditorStatus } from "./ProductPriceEditor";
import { ProductPublishToggle } from "./ProductPublishToggle";
import { Badge, Panel, Th } from "./ui";
import { useUnsavedWarning } from "./useUnsavedWarning";
import { BADGE_FILTERS, hasBadge, hasState, passes, STATE_FILTERS, toggleState, useListFilters, type MissingInfo } from "./product-list-filters";
import { KG_KEY, weightPrice } from "@/lib/catalog/weight";

export type { MissingInfo };

/** One price of a product: its single price, or one of its sizes. */
export type ProductPriceEntry = {
  /** the size id, or '' for a product with a single price */
  variantKey: string;
  /** "8–10 Kişilik" … for a size, null for a single price */
  size: string | null;
  /** null: a draft without this price yet */
  catalogPrice: number | null;
  /** struck-through "old price" of this product or size (D18, D21), shown while above the price */
  oldPrice: string | null;
  /** Merkez's stored price in effect */
  stored: ProductPriceRecord | null;
  /** a gram option of a product sold by weight (500 g, 750 g): worked out from the 1 kg price, never edited */
  derivedGrams?: number;
};

export type ProductPriceProduct = {
  productId: string;
  name: string;
  category: string;
  /** the badges the shop shows on it, in their order, and the country of Dünya Lezzetleri */
  marks: TagMark[];
  country: WorldCountry | null;
  /** " / adet" … written after the amount in the catalog ('' for products with sizes) */
  unit: string;
  /** one entry with variantKey '' for a single price, else one per size (smallest first) */
  prices: ProductPriceEntry[];
  /** "Yayında" (D48): shown on the site */
  published: boolean;
  /** a product added in the panel (D45): its status and its editor */
  panel: { status: ProductStatus; editHref: string } | null;
  /** what Merkez hasn't filled in yet (without a photo the site shows the Funda logo) */
  missing: MissingInfo[];
  /** why this product's prices are not edited in this list (else null) */
  priceLock: string | null;
};

const PANEL_STATUS: Record<ProductStatus, string> = { draft: "Taslak", published: "Panelden eklendi", unpublished: "Yayından kaldırıldı" };

const at = (r: ProductPriceRecord | null | undefined) => (r?.updatedAt ? Date.parse(r.updatedAt) : Number.NEGATIVE_INFINITY);
const sizeRowId = (productId: string, variantKey: string) => `fiyat-${productId}-${variantKey}`;
const amount = (n: number | null, unit = "") => (n === null ? "—" : `${formatTL(n)}${unit}`);
const priceRange = (all: (number | null)[]) => {
  const values = all.filter((v): v is number => v !== null);
  if (values.length === 0) return "—";
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return lo === hi ? formatTL(lo) : `${formatTL(lo)} – ${formatTL(hi)}`;
};
const changedBy = (r: ProductPriceRecord) => (r.updatedBy ? `${r.updatedBy} · ${r.updatedAt ? dayTime(r.updatedAt) : ""}` : "—");

/** what a collapsed product says about its sizes, most urgent first */
const HINTS: [EditorStatus, string][] = [
  ["saving", "Kaydediliyor"],
  ["failed", "Kaydedilmedi"],
  ["unknown", "Kayıt durumu bilinmiyor"],
  ["dirty", "Kaydedilmemiş değişiklik"],
];

const MISSING_LABEL: Record<MissingInfo, string> = { photo: "Görsel eksik", ingredients: "İçindekiler eksik", allergens: "Alerjen girilmemiş", description: "Açıklama eksik" };

// a table from xl up; below that every row is a stacked block, so nothing is wider than the screen
const CELL = "border-b border-neutral-100 px-3 py-2.5 text-neutral-800 max-xl:border-0 max-xl:p-0";
const INFO = "max-xl:mr-3 max-xl:inline-block max-xl:align-middle max-xl:text-[12px]";
const ROW = "hover:bg-neutral-50 max-xl:block max-xl:border-b max-xl:border-neutral-100 max-xl:py-3";

/** the badge, and below it who changed the price last (none for a catalog price) */
function StatusCell({ strong, label, changed }: { strong: boolean; label: string; changed: string | null }) {
  return (
    <>
      <span className="whitespace-nowrap">
        <Badge strong={strong}>{label}</Badge>
      </span>
      {changed && <span className="text-[11.5px] text-neutral-500 max-xl:ml-2 xl:mt-1 xl:block">{changed}</span>}
    </>
  );
}

/** One filter of the list: a radio (one badge at a time) or a checkbox (any number together). On phones a row scrolls sideways. */
function FilterChip({ type, name, label, count, checked, onChange }: { type: "radio" | "checkbox"; name: string; label: string; count: number; checked: boolean; onChange: () => void }) {
  return (
    <label
      className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[12.5px] font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-neutral-900 ${
        checked ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400"
      }`}
    >
      <input type={type} name={name} className="sr-only" checked={checked} onChange={onChange} />
      {label}
      <span className={`tabular-nums ${checked ? "text-white/70" : "text-neutral-500"}`}>{count}</span>
    </label>
  );
}

const FILTER_ROW = "relative -mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden";

function Chevron({ open }: { open: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={`h-3.5 w-3.5 shrink-0 text-neutral-500 transition-transform ${open ? "rotate-90" : ""}`}>
      <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Admin "Ürün Bilgisi" list (SUPABASE_PLAN.md, D5, D20, D48). Every product is
 * one row with its "Yayında" tick. A single price is edited in that row; a
 * product with sizes opens (its name or the arrow, by mouse or keyboard) to
 * one row per size, each saved on its own. Size rows stay mounted while
 * closed, so a typed value, a message or a running save survives closing and
 * opening; a closed product says when one of its sizes is unsaved, saving or
 * refused. A save updates its row from the row the database returned
 * (checked by the editor), without a route refresh; of the server's row and
 * the saved one, the newer is shown. A panel product that is not on the site
 * (draft, unpublished) has its prices in its form instead.
 *
 * "Yayında" (D56) is not saved per tick: the ticks collect pending changes
 * (kept while scrolling or editing prices), "Yayın Durumlarını Kaydet" sends
 * them together and only what the server confirmed is shown as saved; a
 * product it refused stays pending with the reason. "Vazgeç" puts the ticks
 * back. Leaving the section with pending changes asks first. Prices are
 * saved on their own, as before.
 */
export function ProductPricesTable({
  products,
  readable,
  canEdit,
  publishLock,
}: {
  products: ProductPriceProduct[];
  readable: boolean;
  canEdit: boolean;
  /** why "Yayında" can't be changed on this deployment (null: it can) */
  publishLock: string | null;
}) {
  const [saved, setSaved] = useState<Record<string, ProductPriceRecord>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<Record<string, EditorStatus>>({});
  const [publishErrors, setPublishErrors] = useState<Record<string, string>>({});
  /** "Yayında" the server confirmed in this visit (wins over the page's data until it is reloaded) */
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  /** ticks changed on screen, not saved yet */
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [publishSaving, setPublishSaving] = useState(false);
  const [publishNote, setPublishNote] = useState<{ ok: boolean; text: string } | null>(null);
  const { filters, active: filtered, setFilters, clear: clearFilters } = useListFilters();
  const router = useRouter();
  const onSaved = useCallback((row: ProductPriceRecord) => setSaved((s) => ({ ...s, [priceKey(row.productId, row.variantKey)]: row })), []);
  const onStatusChange = useCallback((productId: string, variantKey: string, next: EditorStatus) => {
    const key = priceKey(productId, variantKey);
    setStatus((s) => ((s[key] ?? "idle") === next ? s : { ...s, [key]: next }));
  }, []);

  const savedPublished = (p: ProductPriceProduct) => confirmed[p.productId] ?? p.published;
  const pendingIds = Object.keys(pending);
  const toOff = pendingIds.filter((id) => pending[id] === false).length;
  const toOn = pendingIds.length - toOff;

  const togglePublished = (p: ProductPriceProduct, next: boolean) => {
    setPublishNote(null);
    setPublishErrors((e) => {
      if (!(p.productId in e)) return e;
      const rest = { ...e };
      delete rest[p.productId];
      return rest;
    });
    setPending((cur) => {
      const rest = { ...cur };
      if (next === savedPublished(p)) delete rest[p.productId];
      else rest[p.productId] = next;
      return rest;
    });
  };

  const discardPublished = () => {
    setPending({});
    setPublishErrors({});
    setPublishNote(null);
  };

  const savePublished = async () => {
    const items = Object.entries(pending).map(([productId, published]) => ({ productId, published }));
    if (items.length === 0 || publishSaving) return;
    setPublishSaving(true);
    setPublishNote(null);
    try {
      const res = await fetch("/api/admin/products/visibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      type Result = { productId: string; ok: boolean; published?: boolean; error?: string; fields?: Record<string, string> };
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; results?: Result[] } | null;
      if (!res.ok || !data?.ok || !Array.isArray(data.results)) {
        setPublishNote({ ok: false, text: data?.error ?? "Kaydedilemedi. Değişiklikler bekliyor; tekrar deneyin." });
        return;
      }
      const done: Record<string, boolean> = {};
      const failed: Record<string, string> = {};
      for (const r of data.results) {
        if (r.ok && typeof r.published === "boolean") {
          done[r.productId] = r.published;
          if (r.published !== pending[r.productId]) failed[r.productId] = "Sunucu farklı bir durum bildirdi; kontrol edin.";
        } else {
          const reasons = r.fields ? Object.values(r.fields).filter(Boolean) : [];
          failed[r.productId] = reasons.length > 0 ? `Yayınlanamadı: ${reasons.join(" ")}` : (r.error ?? "Kaydedilemedi.");
        }
      }
      // anything the answer did not mention stays pending
      for (const { productId } of items) if (!(productId in done) && !(productId in failed)) failed[productId] = "Kaydedilemedi; tekrar deneyin.";
      setConfirmed((c) => ({ ...c, ...done }));
      setPending((cur) => {
        const rest = { ...cur };
        for (const id of Object.keys(done)) if (done[id] === cur[id]) delete rest[id];
        return rest;
      });
      setPublishErrors(failed);
      const saved = Object.keys(done).filter((id) => !(id in failed)).length;
      const notSaved = Object.keys(failed).length;
      setPublishNote(
        notSaved === 0
          ? { ok: true, text: `Kaydedildi — ${saved} ürünün yayın durumu.` }
          : saved > 0
            ? { ok: false, text: `${saved} ürün kaydedildi; ${notSaved} ürün kaydedilemedi ve bekliyor (satırlarda nedeni yazıyor).` }
            : { ok: false, text: `Kaydedilemedi; ${notSaved} ürün bekliyor (satırlarda nedeni yazıyor).` },
      );
      // a panel product's status decides its price editing and its row: read the list again
      if (Object.keys(done).some((id) => products.find((p) => p.productId === id)?.panel)) router.refresh();
    } catch {
      setPublishNote({ ok: false, text: "Bağlantı kurulamadı; kaydedilip kaydedilmediği bilinmiyor. Değişiklikler bekliyor — sayfayı yenilemeden tekrar deneyin." });
    } finally {
      setPublishSaving(false);
    }
  };

  // leaving with pending ticks asks first: links in the panel, reloading or closing the page
  const hasPending = pendingIds.length > 0;
  useUnsavedWarning(hasPending, "Kaydedilmemiş yayın değişiklikleri var. Ayrılırsanız kaybolacak. Devam edilsin mi?");

  const storedOf = (productId: string, e: ProductPriceEntry) => {
    const key = priceKey(productId, e.variantKey);
    return at(saved[key]) > at(e.stored) ? saved[key] : e.stored;
  };

  const publishCell = (p: ProductPriceProduct) => (
    <td className={`${CELL} max-xl:float-right max-xl:ml-3 xl:w-[72px] xl:text-center`}>
      <ProductPublishToggle
        name={p.name}
        checked={pending[p.productId] ?? savedPublished(p)}
        pending={p.productId in pending}
        disabledReason={publishLock ?? (publishSaving ? "Kaydediliyor…" : null)}
        onChange={(next) => togglePublished(p, next)}
      />
    </td>
  );

  /** under the name: a panel product's status and form, off the site, the last tick refusal */
  const nameNotes = (p: ProductPriceProduct) => (
    <>
      {(p.panel || !savedPublished(p)) && (
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-neutral-500">
          {p.panel && <Badge strong={p.panel.status === "draft"}>{PANEL_STATUS[p.panel.status]}</Badge>}
          {p.missing.includes("photo") && <Badge strong>{MISSING_LABEL.photo}</Badge>}
          {/* the other gaps are named while the list is filtered by one of them */}
          {filters.states.some((s) => s in MISSING_LABEL) && p.missing.filter((m) => m !== "photo").map((m) => <Badge key={m}>{MISSING_LABEL[m]}</Badge>)}
          {!savedPublished(p) && <span>Sitede görünmüyor</span>}
          {p.panel && (
            <Link href={p.panel.editHref} className="font-semibold text-neutral-700 underline underline-offset-2 hover:text-neutral-900">
              Düzenle
            </Link>
          )}
        </span>
      )}
      {pending[p.productId] === false && (
        <span className="mt-1 block max-w-[420px] text-[12px] font-medium text-neutral-900">
          Bu ürün kaydedildiğinde sitede görünmeyecek ve yeni siparişe kapanacak.
        </span>
      )}
      {pending[p.productId] === true && (
        <span className="mt-1 block max-w-[420px] text-[12px] font-medium text-neutral-900">
          Kaydedildiğinde yayına açılacak{p.panel ? " (yayın koşulları sağlanıyorsa)" : ""}.
        </span>
      )}
      {publishErrors[p.productId] && (
        <span role="alert" className="mt-1 block max-w-[420px] text-[12px] font-medium text-neutral-900 underline decoration-neutral-400 underline-offset-2">
          {publishErrors[p.productId]}
        </span>
      )}
    </>
  );

  const lockCell = (p: ProductPriceProduct) =>
    canEdit && (
      <td className={`${CELL} max-xl:mt-2 max-xl:block`}>
        <span className="text-[12px] text-neutral-500">{p.priceLock}</span>
      </td>
    );

  /** catalog, current, last change, status and editor of one price (a size row of a locked product: no lock note again) */
  const priceCells = (p: ProductPriceProduct, e: ProductPriceEntry, sizeRow = false) => {
    if (e.derivedGrams !== undefined) return derivedCells(p, e, e.derivedGrams);
    const stored = storedOf(p.productId, e);
    const current = stored?.price ?? e.catalogPrice;
    return (
      <>
        <td className={`${CELL} ${INFO} whitespace-nowrap text-right tabular-nums`}>
          <span className="text-neutral-500 xl:hidden">Katalog: </span>
          {amount(e.catalogPrice, p.unit)}
          {e.oldPrice && <span className="ml-1 text-neutral-400 line-through">{e.oldPrice}</span>}
        </td>
        <td className={`${CELL} ${INFO} whitespace-nowrap text-right tabular-nums xl:font-medium`}>
          <span className="font-normal text-neutral-500 xl:hidden">Güncel: </span>
          {readable ? amount(current, p.unit) : "—"}
        </td>
        <td className={`${CELL} ${INFO}`}>
          <StatusCell strong={Boolean(stored)} label={stored ? "Merkez fiyatı" : "Katalog fiyatı"} changed={stored ? changedBy(stored) : null} />
        </td>
        {p.priceLock
          ? sizeRow
            ? canEdit && <td className={`${CELL} max-xl:hidden`} />
            : lockCell(p)
          : canEdit && (
              <td className={`${CELL} max-xl:mt-2 max-xl:block max-xl:empty:hidden`}>
                {current !== null && (
                  <ProductPriceEditor
                    productId={p.productId}
                    variantKey={e.variantKey}
                    price={current}
                    unit={p.unit}
                    updatedAt={stored?.updatedAt ?? null}
                    onSaved={onSaved}
                    onStatusChange={onStatusChange}
                  />
                )}
              </td>
            )}
      </>
    );
  };

  /** the current price of a gram option: from the product's current 1 kg price */
  const derivedCurrent = (p: ProductPriceProduct, grams: number): number | null => {
    const kg = p.prices.find((x) => x.variantKey === KG_KEY);
    const kgCurrent = kg ? (storedOf(p.productId, kg)?.price ?? kg.catalogPrice) : null;
    return kgCurrent === null ? null : weightPrice(kgCurrent, grams);
  };

  /** 500 g / 750 g: the 1 kg price (stored, else catalog) × grams — follows a 1 kg change at once */
  const derivedCells = (p: ProductPriceProduct, e: ProductPriceEntry, grams: number) => {
    const kg = p.prices.find((x) => x.variantKey === KG_KEY);
    const kgCatalog = kg?.catalogPrice ?? null;
    const current = derivedCurrent(p, grams);
    const factor = (grams / 1000).toLocaleString("tr-TR", { minimumFractionDigits: 2 });
    return (
      <>
        <td className={`${CELL} ${INFO} whitespace-nowrap text-right tabular-nums`}>
          <span className="text-neutral-500 xl:hidden">Katalog: </span>
          {amount(kgCatalog === null ? null : weightPrice(kgCatalog, grams))}
        </td>
        <td className={`${CELL} ${INFO} whitespace-nowrap text-right tabular-nums xl:font-medium`}>
          <span className="font-normal text-neutral-500 xl:hidden">Güncel: </span>
          {readable ? amount(current) : "—"}
        </td>
        <td className={`${CELL} ${INFO}`}>
          <StatusCell strong={false} label="1 kg fiyatından" changed={null} />
        </td>
        {canEdit && (
          <td className={`${CELL} max-xl:mt-2 max-xl:block`}>
            <span className="text-[12px] text-neutral-500">Otomatik · 1 kg × {factor}</span>
          </td>
        )}
      </>
    );
  };

  // a filtered-out product stays in the page, only hidden: a typed price or a running save is not lost
  const listed = products.map((p) => ({ marks: p.marks, missing: p.missing, published: savedPublished(p) }));
  const visible = listed.map((p) => passes(p, filters));
  const shown = visible.filter(Boolean).length;

  return (
    <Panel>
      <div className="space-y-2 border-b border-neutral-200 px-4 py-3">
        <div role="radiogroup" aria-label="Rozete göre filtrele" className={FILTER_ROW}>
          {BADGE_FILTERS.map((f) => (
            <FilterChip
              key={f.id}
              type="radio"
              name="rozet-filtresi"
              label={f.label}
              count={listed.filter((p) => hasBadge(p, f.id)).length}
              checked={filters.badge === f.id}
              onChange={() => setFilters({ ...filters, badge: f.id })}
            />
          ))}
        </div>
        <div role="group" aria-label="Yayın durumuna ve eksik bilgiye göre filtrele" className={FILTER_ROW}>
          {STATE_FILTERS.map((f) => (
            <FilterChip
              key={f.id}
              type="checkbox"
              name={`filtre-${f.id}`}
              label={f.label}
              count={listed.filter((p) => hasState(p, f.id)).length}
              checked={filters.states.includes(f.id)}
              onChange={() => setFilters(toggleState(filters, f.id))}
            />
          ))}
        </div>
        <div className="flex min-h-6 items-center gap-4 text-[12.5px]">
          <span role="status" className="font-medium tabular-nums text-neutral-900">
            {filtered ? `Filtrelere uyan ${shown} ürün` : `${shown} ürün`}
          </span>
          {filtered && (
            <button type="button" onClick={clearFilters} className="font-semibold text-neutral-700 underline underline-offset-2 hover:text-neutral-900">
              Filtreleri temizle
            </button>
          )}
        </div>
      </div>
      {shown === 0 && <p className="px-4 py-8 text-center text-[13px] text-neutral-500">Seçtiğiniz filtrelerin hepsine uyan ürün yok.</p>}
      <div className="xl:overflow-x-auto" hidden={shown === 0}>
        <table className="w-full border-collapse text-[13px] max-xl:block">
          <thead className="max-xl:hidden">
            <tr>
              <Th>Yayında</Th>
              <Th>Ürün</Th>
              <Th align="right">Katalog Fiyatı</Th>
              <Th align="right">Güncel Fiyat</Th>
              <Th>Durum</Th>
              {canEdit && <Th>Düzenle</Th>}
            </tr>
          </thead>
          <tbody className="max-xl:block">
            {products.map((p, i) => {
              const out = !visible[i];
              const single = p.prices.length === 1 && p.prices[0].variantKey === "";
              if (single || p.prices.length === 0) {
                return (
                  <tr key={p.productId} hidden={out} className={`${ROW} max-xl:px-4`}>
                    {publishCell(p)}
                    <td className={`${CELL} max-xl:mb-1 max-xl:block`}>
                      <div className="xl:pl-5">
                        <span className="font-medium text-neutral-900">{p.name}</span>
                        <BadgeIcons marks={p.marks} country={p.country} />
                        <span className="block text-[12px] text-neutral-500">{p.category}</span>
                        {nameNotes(p)}
                      </div>
                    </td>
                    {single ? (
                      priceCells(p, p.prices[0])
                    ) : (
                      <>
                        <td className={`${CELL} ${INFO} text-right text-neutral-400`}>—</td>
                        <td className={`${CELL} ${INFO} text-right text-neutral-400`}>—</td>
                        <td className={`${CELL} ${INFO} text-[12px] text-neutral-500`}>Fiyat girilmedi</td>
                        {lockCell(p)}
                      </>
                    )}
                  </tr>
                );
              }

              const isOpen = Boolean(open[p.productId]);
              const rows = p.prices.map((e) => storedOf(p.productId, e));
              const merkez = rows.filter(Boolean).length;
              const latest = rows.reduce<ProductPriceRecord | null>((a, r) => (at(r) > at(a) ? r : a), null);
              const notes = HINTS.map(([s, label]) => ({
                label,
                sizes: p.prices.filter((e) => status[priceKey(p.productId, e.variantKey)] === s).map((e) => e.size),
              })).filter((n) => n.sizes.length > 0);
              return (
                <Fragment key={p.productId}>
                  <tr hidden={out} className={`${ROW} max-xl:px-4`}>
                    {publishCell(p)}
                    <td className={`${CELL} max-xl:mb-1 max-xl:block`}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={p.prices.map((e) => sizeRowId(p.productId, e.variantKey)).join(" ")}
                        onClick={() => setOpen((o) => ({ ...o, [p.productId]: !o[p.productId] }))}
                        className="-mx-1 inline-flex min-h-[28px] items-center gap-1.5 rounded px-1 text-left font-medium text-neutral-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-neutral-900"
                      >
                        <Chevron open={isOpen} />
                        <span>{p.name}</span>
                      </button>
                      <BadgeIcons marks={p.marks} country={p.country} />
                      <div className="pl-5">
                        <span className="block text-[12px] text-neutral-500">
                          {p.category} · {p.prices.length} boyut
                        </span>
                        {nameNotes(p)}
                      </div>
                    </td>
                    <td className={`${CELL} ${INFO} whitespace-nowrap text-right tabular-nums text-neutral-500`}>
                      <span className="xl:hidden">Katalog: </span>
                      {priceRange(p.prices.map((e) => e.catalogPrice))}
                    </td>
                    <td className={`${CELL} ${INFO} whitespace-nowrap text-right tabular-nums xl:font-medium`}>
                      <span className="font-normal text-neutral-500 xl:hidden">Güncel: </span>
                      {readable ? priceRange(p.prices.map((e, i) => (e.derivedGrams !== undefined ? derivedCurrent(p, e.derivedGrams) : (rows[i]?.price ?? e.catalogPrice)))) : "—"}
                    </td>
                    <td className={`${CELL} ${INFO}`}>
                      <StatusCell
                        strong={merkez > 0}
                        label={merkez > 0 ? `Merkez fiyatı · ${merkez}/${p.prices.length}` : "Katalog fiyatı"}
                        changed={latest ? changedBy(latest) : null}
                      />
                    </td>
                    {canEdit && (
                      <td className={`${CELL} max-xl:block max-xl:empty:hidden`}>
                        {p.priceLock && <span className="text-[12px] text-neutral-500 max-xl:mt-2 max-xl:block">{p.priceLock}</span>}
                        {!isOpen && notes.length > 0 && (
                          <p role="status" className="text-[11.5px] font-medium text-neutral-800 max-xl:mt-2">
                            {notes.map((n) => `${n.label}: ${n.sizes.join(", ")}`).join(" · ")}
                          </p>
                        )}
                      </td>
                    )}
                  </tr>
                  {p.prices.map((e) => (
                    <tr
                      key={`${p.productId}|${e.variantKey}`}
                      id={sizeRowId(p.productId, e.variantKey)}
                      hidden={!isOpen || out}
                      className={`${ROW} bg-neutral-50/70 max-xl:pl-9 max-xl:pr-4`}
                    >
                      <td className={`${CELL} max-xl:hidden`} />
                      <td className={`${CELL} max-xl:mb-1 max-xl:block`}>
                        <div className="xl:pl-10">
                          <span className="sr-only">{p.name} </span>
                          <span className="font-medium text-neutral-900">{e.size}</span>
                        </div>
                      </td>
                      {priceCells(p, e, true)}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {publishNote && !hasPending && (
        <p role={publishNote.ok ? "status" : "alert"} className="border-t border-neutral-100 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
          {publishNote.text}
        </p>
      )}
      {/* pending "Yayında" changes: saved together, never per tick */}
      {hasPending && (
        <div data-save-bar className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-neutral-200 bg-white/95 px-3 py-3 backdrop-blur">
          <span className="text-[12.5px] text-neutral-700">
            {[toOff > 0 && `${toOff} ürün pasife alınacak`, toOn > 0 && `${toOn} ürün yayına açılacak`].filter(Boolean).join(" · ")}
          </span>
          {publishNote && (
            <span role={publishNote.ok ? "status" : "alert"} className="text-[12.5px] font-medium text-neutral-900">
              {publishNote.text}
            </span>
          )}
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={discardPublished}
              disabled={publishSaving}
              className="h-8 rounded-md border border-neutral-300 bg-white px-3 text-[12.5px] font-semibold text-neutral-800 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-400"
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => void savePublished()}
              disabled={publishSaving || publishLock !== null}
              className="h-8 rounded-md bg-neutral-900 px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
            >
              {publishSaving ? "Kaydediliyor…" : "Yayın Durumlarını Kaydet"}
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
}
