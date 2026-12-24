"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Image from "next/image";
import type { PickerProduct } from "@/lib/catalog/types";
import { MAIN_CATEGORIES, subCategoriesOf, subCategory } from "@/lib/catalog/taxonomy";
import { normalize } from "@/lib/search";

/* -------------------------------------------------------------------------- */
/* the product list: asked for when a picker opens, kept for a minute           */
/* -------------------------------------------------------------------------- */

const LIST_MAX_AGE_MS = 60_000;
let kept: { at: number; products: PickerProduct[] } | null = null;

async function loadProducts(): Promise<PickerProduct[]> {
  if (kept && Date.now() - kept.at < LIST_MAX_AGE_MS) return kept.products;
  const res = await fetch("/api/admin/products/picker", { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as { products?: PickerProduct[]; error?: string } | null;
  if (!res.ok || !Array.isArray(data?.products)) throw new Error(data?.error ?? "Ürün listesi alınamadı.");
  kept = { at: Date.now(), products: data.products };
  return data.products;
}

type ListState = { status: "loading" } | { status: "failed"; error: string } | { status: "ready"; products: PickerProduct[] };

/* -------------------------------------------------------------------------- */

/** "m:<main category>" or a sub-category id; "" = every product */
type CategoryFilter = string;

const inCategory = (p: PickerProduct, filter: CategoryFilter) =>
  filter === "" || (filter.startsWith("m:") ? p.categoryId !== null && subCategory(p.categoryId)?.mainId === filter.slice(2) : p.categoryId === filter);

const CONTROL =
  "h-11 w-full rounded-md border border-neutral-300 bg-white text-[16px] text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none sm:text-[13px]";
const TEXT_BUTTON = "min-h-[32px] text-left text-[12.5px] font-semibold text-neutral-700 underline underline-offset-2 hover:text-neutral-900 disabled:cursor-not-allowed disabled:text-neutral-300 disabled:no-underline";

/**
 * Which products? Search, category, one by one or a whole category at once.
 * Nothing is saved here: the choice goes to the form around it, which saves it
 * with its own "Kaydet". A product switched off while only the chosen ones are
 * listed stays in the list until the filter changes, so it can be put back.
 */
export function ProductPicker({
  label,
  selected,
  saved,
  onChange,
}: {
  label: string;
  /** product ids chosen now */
  selected: readonly string[];
  /** product ids chosen when the form was opened (what is stored) */
  saved: readonly string[];
  onChange: (ids: string[]) => void;
}) {
  const labelId = useId();
  const [list, setList] = useState<ListState>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("");
  /** "Yalnızca seçililer": the ids that were chosen when it was switched on */
  const [onlyChosen, setOnlyChosen] = useState<ReadonlySet<string> | null>(null);

  const load = useCallback(() => {
    loadProducts().then(
      (products) => setList({ status: "ready", products }),
      (err: unknown) => setList({ status: "failed", error: (err as Error).message || "Ürün listesi alınamadı." }),
    );
  }, []);
  useEffect(load, [load]);

  const products = useMemo(() => (list.status === "ready" ? list.products : []), [list]);
  const chosen = useMemo(() => new Set(selected), [selected]);
  const q = normalize(query);
  const listed = useMemo(
    () => products.filter((p) => inCategory(p, category) && (q === "" || normalize(p.name).includes(q)) && (onlyChosen === null || onlyChosen.has(p.id) || chosen.has(p.id))),
    [products, category, q, onlyChosen, chosen],
  );

  // only categories that have products, with how many
  const groups = useMemo(() => {
    const count = new Map<string, number>();
    for (const p of products) if (p.categoryId) count.set(p.categoryId, (count.get(p.categoryId) ?? 0) + 1);
    return MAIN_CATEGORIES.map((m) => ({ main: m, subs: subCategoriesOf(m.id).filter((s) => count.has(s.id)).map((s) => ({ id: s.id, label: s.label, count: count.get(s.id)! })) })).filter(
      (g) => g.subs.length > 0,
    );
  }, [products]);

  const set = (next: ReadonlySet<string>) => onChange([...next]);
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    set(next);
  };
  const allListedChosen = listed.length > 0 && listed.every((p) => chosen.has(p.id));
  const toggleListed = () => {
    const next = new Set(chosen);
    for (const p of listed) {
      if (allListedChosen) next.delete(p.id);
      else next.add(p.id);
    }
    set(next);
  };

  const before = new Set(saved);
  const added = selected.filter((id) => !before.has(id)).length;
  const removed = saved.filter((id) => !chosen.has(id)).length;
  const offSale = products.filter((p) => !p.onSale && chosen.has(p.id)).length;

  return (
    <div role="group" aria-labelledby={labelId}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span id={labelId} className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
          {label}
        </span>
        <span role="status" aria-live="polite" className="text-[13px] font-semibold tabular-nums text-neutral-900">
          {selected.length === 0 ? "Seçili ürün yok" : `${selected.length} ürün seçili`}
        </span>
      </div>

      <div className="rounded-md border border-neutral-300">
        <div className="space-y-2 border-b border-neutral-200 p-2.5">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="relative block">
              <span className="sr-only">Ürün adıyla ara</span>
              <svg aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M21 21l-4.3-4.3M11 18a7 7 0 100-14 7 7 0 000 14z" />
              </svg>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                // Enter must not submit or close the form around the list
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                placeholder="Ürün adıyla ara…"
                className={`${CONTROL} pl-9 pr-3`}
              />
            </label>
            <label className="block">
              <span className="sr-only">Kategoriye göre filtrele</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${CONTROL} px-2.5`}>
                <option value="">Tüm kategoriler</option>
                {groups.map((g) => (
                  <optgroup key={g.main.id} label={g.main.label}>
                    {g.subs.length > 1 && <option value={`m:${g.main.id}`}>{g.main.label} — hepsi ({g.subs.reduce((n, s) => n + s.count, 0)})</option>}
                    {g.subs.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({s.count})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-2 text-[12.5px] text-neutral-700">
              <input
                type="checkbox"
                checked={onlyChosen !== null}
                onChange={(e) => setOnlyChosen(e.target.checked ? new Set(selected) : null)}
                className="h-4 w-4 accent-neutral-900"
              />
              Yalnızca seçililer
            </label>
            {/* a whole category at once — never the whole shop with one tap */}
            {category !== "" && listed.length > 0 && (
              <button type="button" onClick={toggleListed} className={TEXT_BUTTON}>
                {q === "" && onlyChosen === null
                  ? allListedChosen
                    ? `Bu kategorinin seçimini kaldır (${listed.length})`
                    : `Bu kategorideki tüm ürünleri seç (${listed.length})`
                  : allListedChosen
                    ? `Listelenen ${listed.length} ürünün seçimini kaldır`
                    : `Listelenen ${listed.length} ürünü seç`}
              </button>
            )}
            <button type="button" onClick={() => set(new Set())} disabled={selected.length === 0} className={`${TEXT_BUTTON} ml-auto`}>
              Tüm seçimleri kaldır
            </button>
          </div>
        </div>

        {list.status === "loading" && (
          <p role="status" className="px-3 py-8 text-center text-[13px] text-neutral-400">
            Ürünler yükleniyor…
          </p>
        )}
        {list.status === "failed" && (
          <div className="px-3 py-6 text-center">
            <p role="alert" className="text-[13px] text-neutral-700">
              {list.error} Seçim değişmedi.
            </p>
            <button
              type="button"
              onClick={() => {
                setList({ status: "loading" });
                load();
              }}
              className={`${TEXT_BUTTON} mt-1`}
            >
              Tekrar dene
            </button>
          </div>
        )}
        {list.status === "ready" && (
          <ul className="max-h-[320px] overflow-y-auto overscroll-contain sm:max-h-[360px]" aria-label="Ürünler">
            {listed.length === 0 && (
              <li className="px-3 py-8 text-center text-[13px] text-neutral-400">{onlyChosen !== null && selected.length === 0 ? "Seçili ürün yok." : "Bu aramaya uyan ürün yok."}</li>
            )}
            {listed.map((p) => (
              <li key={p.id} className="border-b border-neutral-100 last:border-b-0">
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-neutral-50">
                  <input type="checkbox" checked={chosen.has(p.id)} onChange={() => toggle(p.id)} className="h-4 w-4 shrink-0 accent-neutral-900" />
                  <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-md bg-neutral-100 text-[15px] font-semibold text-neutral-400">
                    {p.imageUrl ? <Image src={p.imageUrl} alt="" fill sizes="44px" className="object-cover" /> : <span aria-hidden>{p.name.charAt(0)}</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[13.5px] font-medium leading-snug text-neutral-900">{p.name}</span>
                    <span className="mt-0.5 block text-[12px] text-neutral-500">
                      {p.category}
                      {!p.onSale && " · Yayında değil"}
                    </span>
                  </span>
                  <span className="max-w-[42%] shrink-0 text-right text-[12.5px] tabular-nums text-neutral-800">{p.price}</span>
                </label>
              </li>
            ))}
          </ul>
        )}

        {list.status === "ready" && (added > 0 || removed > 0 || offSale > 0) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 bg-neutral-50 px-3 py-2 text-[12px] text-neutral-600">
            {(added > 0 || removed > 0) && (
              <>
                <span className="font-medium text-neutral-900">
                  {[added > 0 && `${added} ürün eklenecek`, removed > 0 && `${removed} ürün çıkarılacak`].filter(Boolean).join(" · ")} (Kaydet ile)
                </span>
                <button type="button" onClick={() => onChange([...saved])} className="font-semibold text-neutral-700 underline underline-offset-2 hover:text-neutral-900">
                  Geri al
                </button>
              </>
            )}
            {offSale > 0 && <span>{offSale === selected.length ? "Seçili ürünlerin hiçbiri" : `Seçili ${offSale} ürün`} şu an yayında değil; yayına alındığında kampanyaya girer.</span>}
          </div>
        )}
      </div>
    </div>
  );
}
