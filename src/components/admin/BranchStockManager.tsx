"use client";

import Image from "next/image";
import { useMemo, useRef, useState } from "react";
import type { StockRow } from "@/lib/inventory/stock-view";
import type { BranchStockStatus } from "@/lib/inventory/overrides";
import { PRODUCT_GROUPS, inProductGroup, type ProductGroup } from "@/lib/product-taxonomy";
import { NavIcon } from "@/components/layout/NavIcons";

type StatusFilter = "all" | BranchStockStatus;
type GroupKey = "all" | ProductGroup["id"];
type BranchRef = { id: string; name: string };
/** what a save changes: one product at one branch */
type CellUpdate = { branchId: string; productId: string; status: BranchStockStatus };

const cellKey = (branchId: string, productId: string) => `${branchId}:${productId}`;

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "Tümü" },
  { key: "active", label: "Aktif" },
  { key: "passive", label: "Pasif" },
];

/**
 * Accessible on/off switch with its state written out ("Aktif" / "Pasif").
 * "mixed" (the "Tümü" view, branches differ): the knob sits in the middle and
 * the text says how many branches are active, e.g. "Kısmen Aktif (2/3)".
 */
function StatusSwitch({
  status,
  saving,
  disabled,
  onToggle,
  label,
  caption,
  mixedText,
}: {
  status: BranchStockStatus | "mixed";
  saving: boolean;
  disabled: boolean;
  onToggle: () => void;
  label: string;
  /** small heading above the switch ("BÜTÜN ŞUBELER" in the "Tümü" view) */
  caption?: string;
  /** the written state when mixed */
  mixedText?: string;
}) {
  const on = status === "active";
  const mixed = status === "mixed";
  const text = mixed ? (mixedText ?? "Kısmen Aktif") : on ? "Aktif" : "Pasif";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={mixed ? "mixed" : on}
      aria-label={`${label}${caption ? ` · ${caption}` : ""}: ${text}`}
      disabled={disabled}
      onClick={onToggle}
      className={`inline-flex min-h-[44px] items-center gap-2.5 rounded-md px-1 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/30 disabled:cursor-not-allowed disabled:opacity-60 ${
        caption ? "flex-col items-start gap-1 py-1" : ""
      }`}
    >
      {caption && <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{caption}</span>}
      <span className="inline-flex items-center gap-2.5">
        <span
          aria-hidden
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-neutral-900" : mixed ? "bg-neutral-500" : "bg-neutral-300"}`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? "left-[22px]" : mixed ? "left-3" : "left-0.5"}`}
          />
        </span>
        <span className={`${mixed ? "whitespace-nowrap" : "w-12"} text-left ${on || mixed ? "text-neutral-900" : "text-neutral-500"}`}>
          {saving ? "…" : text}
        </span>
      </span>
    </button>
  );
}

/**
 * "Tümü" view: one switch for a product at every branch that carries it.
 * All active -> "Aktif", all passive -> "Pasif", otherwise the real state,
 * "Kısmen Aktif (2/3)", with which branches are passive and a choice to make
 * every branch active or passive.
 */
function AllBranchesSwitch({
  row,
  branches,
  busy,
  onSet,
}: {
  row: StockRow;
  branches: BranchRef[];
  busy: boolean;
  onSet: (status: BranchStockStatus) => void;
}) {
  const carried = branches.filter((b) => row.byBranch[b.id]);
  const activeCount = carried.filter((b) => row.byBranch[b.id].status === "active").length;
  const state: BranchStockStatus | "mixed" =
    activeCount === carried.length ? "active" : activeCount === 0 ? "passive" : "mixed";
  return (
    <span className="ml-auto flex flex-col items-end">
      <StatusSwitch
        caption="Bütün Şubeler"
        status={state}
        mixedText={`Kısmen Aktif (${activeCount}/${carried.length})`}
        saving={busy}
        disabled={busy || carried.length === 0}
        // on/off: every branch together; mixed: the switch makes every branch active, the choice below offers both
        onToggle={() => onSet(state === "active" ? "passive" : "active")}
        label={row.name}
      />
      {state === "mixed" && (
        <span className="flex flex-col items-end gap-0.5 text-[11.5px] text-neutral-500">
          <span>Pasif: {carried.filter((b) => row.byBranch[b.id].status === "passive").map((b) => b.name).join(", ")}</span>
          <span className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => onSet("active")} className="font-semibold text-neutral-900 underline underline-offset-2 disabled:opacity-50">
              Tümünü aktif yap
            </button>
            <button type="button" disabled={busy} onClick={() => onSet("passive")} className="font-semibold text-neutral-900 underline underline-offset-2 disabled:opacity-50">
              Tümünü pasif yap
            </button>
          </span>
        </span>
      )}
    </span>
  );
}

export function BranchStockManager({
  branches,
  locked,
  initialRows,
  notCarried,
}: {
  /** one branch, or every branch side by side ("Tümü", Merkez only) — each keeps its own status */
  branches: BranchRef[];
  locked: boolean;
  initialRows: StockRow[];
  notCarried: Record<string, number>;
}) {
  const multi = branches.length > 1;
  const branchIds = branches.map((b) => b.id);
  /** server-confirmed statuses — the counts read only these */
  const [rows, setRows] = useState<StockRow[]>(initialRows);
  const [group, setGroup] = useState<GroupKey>("all");
  const [category, setCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  /** saves in flight: "branch:product" -> requested status (shown on the locked switch until the server answers) */
  const [pending, setPending] = useState<Map<string, BranchStockStatus>>(new Map());
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = (tone: "ok" | "err", text: string) => {
    setNotice({ tone, text });
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), tone === "ok" ? 2500 : 6000);
  };

  const shown = useMemo(
    () =>
      pending.size === 0
        ? rows
        : rows.map((r) => {
            let byBranch = r.byBranch;
            for (const b of Object.keys(r.byBranch)) {
              const want = pending.get(cellKey(b, r.productId));
              if (want) byBranch = { ...byBranch, [b]: { ...byBranch[b], status: want } };
            }
            return byBranch === r.byBranch ? r : { ...r, byBranch };
          }),
    [rows, pending],
  );

  /** the row's statuses at the branches that carry it */
  const statusesOf = (r: StockRow) => branchIds.flatMap((b) => (r.byBranch[b] ? [r.byBranch[b].status] : []));

  const activeGroup = group === "all" ? null : PRODUCT_GROUPS.find((g) => g.id === group)!;
  const inGroup = (r: StockRow) => !activeGroup || inProductGroup(activeGroup, r.categorySlug, r.isGift);

  // sub-category chips: the categories present in the chosen group, in taxonomy order
  const subcategories = useMemo(() => {
    if (!activeGroup) return [];
    const present = new Map<string, { name: string; count: number }>();
    for (const r of rows) {
      if (!inProductGroup(activeGroup, r.categorySlug, r.isGift)) continue;
      const cur = present.get(r.categorySlug);
      present.set(r.categorySlug, { name: r.categoryName, count: (cur?.count ?? 0) + 1 });
    }
    const order = activeGroup.categories.length > 0 ? activeGroup.categories : [...present.keys()];
    return order.filter((slug) => present.has(slug)).map((slug) => ({ slug, ...present.get(slug)! }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, group]);

  const groupCounts = useMemo(
    () =>
      Object.fromEntries(
        PRODUCT_GROUPS.map((g) => [g.id, rows.filter((r) => inProductGroup(g, r.categorySlug, r.isGift)).length]),
      ) as Record<ProductGroup["id"], number>,
    [rows],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr");
    return shown.filter((r) => {
      if (!inGroup(r)) return false;
      if (category !== "all" && r.categorySlug !== category) return false;
      // "Aktif": active wherever it is carried; "Pasif": passive at any branch
      const st = statusesOf(r);
      if (statusFilter === "active" && st.some((x) => x === "passive")) return false;
      if (statusFilter === "passive" && !st.includes("passive")) return false;
      if (q && !`${r.name} ${r.categoryName}`.toLocaleLowerCase("tr").includes(q)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, group, category, statusFilter, search]);

  const counts = branches.map((b) => {
    const carried = rows.filter((r) => r.byBranch[b.id]);
    const active = carried.filter((r) => r.byBranch[b.id].status === "active").length;
    return { ...b, active, passive: carried.length - active };
  });
  const visibleIds = visible.map((r) => r.productId);
  const selectedVisible = visibleIds.filter((id) => selected.has(id));
  const allVisibleSelected = visibleIds.length > 0 && selectedVisible.length === visibleIds.length;

  /**
   * Switch shows the requested state and locks -> PATCH { updates: [{ branchId, productId, active }] }
   * -> success: the server's rows become the confirmed state (counts update);
   *    failure: nothing was saved (all or nothing, every branch), the switches fall back.
   * Every row names a real branch — never an empty / "Tümü" id.
   */
  const save = async (updates: CellUpdate[], okText: string) => {
    if (updates.some((u) => !branchIds.includes(u.branchId))) {
      say("err", "Şube belirlenemedi; değişiklik gönderilmedi.");
      return;
    }
    const keys = updates.map((u) => cellKey(u.branchId, u.productId));
    setPending((cur) => new Map([...cur, ...updates.map((u) => [cellKey(u.branchId, u.productId), u.status] as const)]));
    try {
      const res = await fetch("/api/admin/inventory", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updates: updates.map((u) => ({ branchId: u.branchId, productId: u.productId, active: u.status === "active" })),
          viewBranchIds: branchIds,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; branchIds?: string[]; rows?: StockRow[]; error?: string };
      if (!res.ok || !data.ok || !data.rows || data.branchIds?.join(",") !== branchIds.join(",")) {
        throw new Error(data.error ?? "Değişiklik kaydedilemedi.");
      }
      setRows(data.rows);
      say("ok", okText);
    } catch (err) {
      say("err", `${err instanceof Error ? err.message : "Değişiklik kaydedilemedi."} Önceki durum geri yüklendi.`);
    } finally {
      setPending((cur) => {
        const m = new Map(cur);
        keys.forEach((k) => m.delete(k));
        return m;
      });
    }
  };

  const toggle = (r: StockRow, branchId: string) => {
    const status: BranchStockStatus = r.byBranch[branchId]?.status === "active" ? "passive" : "active";
    void save([{ branchId, productId: r.productId, status }], `${r.name}: ${status === "active" ? "aktif" : "pasif"} olarak kaydedildi.`);
  };

  /** "Tümü": one product at every branch that carries it, in one all-or-nothing save */
  const setEverywhere = (r: StockRow, status: BranchStockStatus) => {
    const updates = branchIds
      .filter((b) => r.byBranch[b] && r.byBranch[b].status !== status)
      .map((branchId) => ({ branchId, productId: r.productId, status }));
    if (updates.length === 0) return;
    void save(updates, `${r.name}: bütün şubelerde ${status === "active" ? "aktif" : "pasif"} olarak kaydedildi.`);
  };

  /** "Tümü" view: every branch; one branch chosen above: that branch only */
  const bulk = (status: BranchStockStatus) => {
    const updates: CellUpdate[] = [];
    for (const productId of selectedVisible) {
      const r = shown.find((x) => x.productId === productId);
      for (const branchId of branchIds) {
        const cell = r?.byBranch[branchId];
        if (!cell || pending.has(cellKey(branchId, productId)) || cell.status === status) continue;
        updates.push({ branchId, productId, status });
      }
    }
    const where = multi ? " (bütün şubeler)" : "";
    if (updates.length === 0) {
      say("ok", `Seçili ürünler${where} zaten ${status === "active" ? "aktif" : "pasif"}.`);
      return;
    }
    const products = new Set(updates.map((u) => u.productId)).size;
    void save(updates, `${products} ürün${where} ${status === "active" ? "aktif" : "pasif"} yapıldı.`).then(() => setSelected(new Set()));
  };

  const toggleSelect = (id: string) =>
    setSelected((cur) => {
      const s = new Set(cur);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });

  const selectAllVisible = () =>
    setSelected((cur) => {
      const s = new Set(cur);
      if (allVisibleSelected) visibleIds.forEach((id) => s.delete(id));
      else visibleIds.forEach((id) => s.add(id));
      return s;
    });

  const tabBtn = (on: boolean) =>
    `inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-md border px-3 text-[13px] transition-colors ${
      on ? "border-neutral-900 bg-neutral-900 font-semibold text-white" : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400"
    }`;

  return (
    <section className="rounded-lg border border-neutral-200 bg-white">
      {/* header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3">
        <h2 className="text-[14px] font-semibold text-neutral-900">
          Şube Stokları
          <span className="ml-2 font-normal text-neutral-500">
            {multi ? "Tüm şubeler" : branches[0]?.name}
            {locked && " · yalnızca bu şube"}
          </span>
        </h2>
        <p className="flex flex-wrap gap-x-3 text-[12.5px] text-neutral-500">
          {counts.map((c) => (
            <span key={c.id}>
              {multi && <span className="font-semibold text-neutral-700">{c.name}: </span>}
              <span className="font-semibold text-neutral-900">{c.active}</span> aktif ·{" "}
              <span className="font-semibold text-neutral-900">{c.passive}</span> pasif
            </span>
          ))}
        </p>
      </div>

      {/* category tabs (same structure as the site's Ürünler menu) */}
      <div className="border-b border-neutral-200 px-4 pt-3">
        <div role="tablist" aria-label="Kategoriler" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button type="button" role="tab" aria-selected={group === "all"} onClick={() => { setGroup("all"); setCategory("all"); }} className={tabBtn(group === "all")}>
            Tümü <span className={group === "all" ? "text-white/70" : "text-neutral-400"}>{rows.length}</span>
          </button>
          {PRODUCT_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={group === g.id}
              onClick={() => {
                setGroup(g.id);
                setCategory("all");
              }}
              className={tabBtn(group === g.id)}
            >
              <NavIcon name={g.icon} className="h-5 w-5 shrink-0" />
              {g.label}
              <span className={group === g.id ? "text-white/70" : "text-neutral-400"}>{groupCounts[g.id]}</span>
            </button>
          ))}
        </div>

        {subcategories.length > 1 && (
          <div aria-label="Alt kategoriler" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[{ slug: "all", name: "Tümü", count: groupCounts[activeGroup!.id] }, ...subcategories].map((c) => (
              <button
                key={c.slug}
                type="button"
                aria-pressed={category === c.slug}
                onClick={() => setCategory(c.slug)}
                className={`min-h-[36px] shrink-0 rounded-full border px-3 text-[12.5px] transition-colors ${
                  category === c.slug ? "border-neutral-900 bg-neutral-100 font-semibold text-neutral-900" : "border-neutral-200 text-neutral-600 hover:border-neutral-400"
                }`}
              >
                {c.name} <span className="text-neutral-400">{c.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* search + status filter */}
      <div className="flex flex-col gap-2.5 border-b border-neutral-200 px-4 py-3 sm:flex-row sm:items-center">
        <label className="relative block flex-1 sm:max-w-sm">
          <span className="sr-only">Ürün ara</span>
          <svg aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M21 21l-4.3-4.3M11 18a7 7 0 100-14 7 7 0 000 14z" />
          </svg>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ürün ara…"
            className="h-11 w-full rounded-md border border-neutral-300 bg-white pl-9 pr-3 text-[14px] text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none"
          />
        </label>
        <div role="radiogroup" aria-label="Durum" className="inline-flex self-start rounded-md border border-neutral-300 p-0.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              role="radio"
              aria-checked={statusFilter === f.key}
              onClick={() => setStatusFilter(f.key)}
              className={`min-h-[40px] rounded px-3.5 text-[13px] transition-colors ${
                statusFilter === f.key ? "bg-neutral-900 font-semibold text-white" : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* bulk bar */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-neutral-200 bg-neutral-50 px-4 py-2">
        <label className="inline-flex min-h-[40px] items-center gap-2 text-[12.5px] text-neutral-700">
          <input type="checkbox" checked={allVisibleSelected} onChange={selectAllVisible} disabled={visibleIds.length === 0} className="h-4 w-4 accent-neutral-900" />
          Görünenleri seç
        </label>
        {selectedVisible.length > 0 && (
          <>
            <span className="text-[12.5px] font-semibold text-neutral-900">{selectedVisible.length} ürün seçildi</span>
            <button type="button" onClick={() => bulk("active")} disabled={pending.size > 0} className="disabled:cursor-not-allowed disabled:opacity-50 min-h-[36px] rounded-md bg-neutral-900 px-3 text-[12.5px] font-semibold text-white hover:bg-neutral-700">
              Seçilenleri aktif yap
            </button>
            <button type="button" onClick={() => bulk("passive")} disabled={pending.size > 0} className="disabled:cursor-not-allowed disabled:opacity-50 min-h-[36px] rounded-md border border-neutral-300 bg-white px-3 text-[12.5px] font-semibold text-neutral-900 hover:border-neutral-500">
              Seçilenleri pasif yap
            </button>
            <button type="button" onClick={() => setSelected(new Set())} className="text-[12.5px] text-neutral-500 underline underline-offset-2 hover:text-neutral-900">
              Seçimi temizle
            </button>
          </>
        )}
        <span role="status" aria-live="polite" className={`ml-auto text-[12.5px] ${notice?.tone === "err" ? "font-semibold text-red-700" : "text-neutral-600"}`}>
          {notice?.text}
        </span>
      </div>

      {/* rows */}
      <ul>
        {visible.length === 0 && (
          <li className="px-4 py-10 text-center text-[13px] text-neutral-400">
            {rows.length === 0 ? (multi ? "Şubelerde tanımlı ürün bulunamadı." : "Bu şubede tanımlı ürün bulunamadı.") : "Filtrelere uyan ürün yok."}
          </li>
        )}
        {visible.map((r) => (
          <li key={r.productId} className={`flex items-center gap-3 border-b border-neutral-100 px-4 py-2 last:border-b-0 hover:bg-neutral-50 ${multi ? "flex-wrap sm:flex-nowrap" : ""}`}>
            <input
              type="checkbox"
              aria-label={`${r.name} seç`}
              checked={selected.has(r.productId)}
              onChange={() => toggleSelect(r.productId)}
              className="h-4 w-4 shrink-0 accent-neutral-900"
            />
            <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-md bg-neutral-100 text-[15px] font-semibold text-neutral-400">
              {r.image ? <Image src={r.image} alt="" fill sizes="44px" className="object-cover" /> : r.name.charAt(0)}
            </span>
            <span className={`min-w-0 flex-1 ${multi ? "min-w-[7rem]" : ""}`}>
              <span className="line-clamp-2 block text-[14px] font-medium leading-snug text-neutral-900 sm:truncate">{r.name}</span>
              <span className="mt-0.5 block truncate text-[12px] text-neutral-500">
                {r.categoryName}
                {r.isGift && " · Hediyelik"}
              </span>
            </span>
            {multi ? (
              <AllBranchesSwitch
                row={r}
                branches={branches}
                busy={branchIds.some((b) => pending.has(cellKey(b, r.productId)))}
                onSet={(status) => setEverywhere(r, status)}
              />
            ) : (
              branches[0] &&
              r.byBranch[branches[0].id] && (
                <StatusSwitch
                  status={r.byBranch[branches[0].id].status}
                  saving={pending.has(cellKey(branches[0].id, r.productId))}
                  disabled={pending.has(cellKey(branches[0].id, r.productId))}
                  onToggle={() => toggle(r, branches[0].id)}
                  label={r.name}
                />
              )
            )}
          </li>
        ))}
      </ul>

      {branches.some((b) => (notCarried[b.id] ?? 0) > 0) && (
        <p className="border-t border-neutral-200 px-4 py-2.5 text-[12px] text-neutral-500">
          {multi
            ? `${branches
                .filter((b) => (notCarried[b.id] ?? 0) > 0)
                .map((b) => `${b.name}: ${notCarried[b.id]} ürün`)
                .join(" · ")} şubenin menüsünde yer almıyor; bu liste yalnızca şubelerde satılan ürünleri gösterir.`
            : `${notCarried[branches[0].id]} ürün bu şubenin menüsünde yer almıyor; bu liste yalnızca şubede satılan ürünleri gösterir.`}
        </p>
      )}
    </section>
  );
}
