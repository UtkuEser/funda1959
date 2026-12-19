"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import type { SlotCell, SlotRow, SlotView } from "@/lib/delivery/slot-admin";
import { AllBranchesSwitch, SLOT_WORDS, StatusSwitch } from "./StatusSwitch";

type BranchRef = { id: string; name: string };
type CellUpdate = { branchId: string; startTime: string; open: boolean };
const cellKey = (branchId: string, startTime: string) => `${branchId}|${startTime}`;

/** why a window can't be changed at a branch — shown instead of a switch */
function lockedReason(c: SlotCell): string {
  if (!c.offered) return "Bu saat tanımlı değil";
  if (!c.withinHours) return "Çalışma saati dışında";
  return "Başladı";
}

/**
 * Teslimat Slotları: a date's one-hour windows, one switch per window.
 * One branch chosen above (or a branch account): that branch only. "Tümü"
 * (Merkez): one "BÜTÜN ŞUBELER" switch per window for every branch where it
 * can change, the real state when they differ ("Kısmen Açık (2/3)"). Every
 * save is one all-or-nothing request; while it runs the switch is locked;
 * if it fails the screen keeps the confirmed state.
 */
export function DeliverySlotManager({ branches, initial }: { branches: BranchRef[]; initial: SlotView }) {
  const router = useRouter();
  const params = useSearchParams();
  const multi = branches.length > 1;
  const branchIds = branches.map((b) => b.id);
  const [view, setView] = useState<SlotView>(initial);
  const [pending, setPending] = useState<Map<string, boolean>>(new Map());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canSave = view.store === "database" || view.store === "file";

  const say = (tone: "ok" | "err", text: string) => {
    setNotice({ tone, text });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), tone === "ok" ? 2500 : 7000);
  };

  const cellOf = (row: SlotRow, b: string): SlotCell | undefined => {
    const c = row.byBranch[b];
    const want = pending.get(cellKey(b, row.startTime));
    return c && want !== undefined ? { ...c, open: want } : c;
  };

  const save = async (updates: CellUpdate[], okText: string) => {
    if (updates.length === 0) return;
    if (updates.some((u) => !branchIds.includes(u.branchId))) {
      say("err", "Şube belirlenemedi; değişiklik gönderilmedi.");
      return;
    }
    const keys = updates.map((u) => cellKey(u.branchId, u.startTime));
    setPending((cur) => new Map([...cur, ...updates.map((u) => [cellKey(u.branchId, u.startTime), u.open] as const)]));
    try {
      const res = await fetch("/api/admin/delivery-slots", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: view.date, updates, viewBranchIds: branchIds }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<SlotView> & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok || !data.rows || data.date !== view.date || data.branchIds?.join(",") !== branchIds.join(",")) {
        throw new Error(data.error ?? "Değişiklik kaydedilemedi.");
      }
      setView(data as SlotView);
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

  const editable = (row: SlotRow) => branches.filter((b) => row.byBranch[b.id]?.editable);
  const setRow = (row: SlotRow, open: boolean, only?: string) => {
    const targets = (only ? branches.filter((b) => b.id === only) : editable(row)).filter((b) => row.byBranch[b.id]?.editable);
    const updates = targets.filter((b) => cellOf(row, b.id)?.open !== open).map((b) => ({ branchId: b.id, startTime: row.startTime, open }));
    const where = only ? "" : multi ? " (bütün şubeler)" : "";
    void save(updates, `${row.label}${where}: ${open ? "açıldı" : "kapatıldı"}.`);
  };

  const selectable = view.rows.filter((r) => editable(r).length > 0).map((r) => r.startTime);
  const chosen = selectable.filter((t) => selected.has(t));
  const allChosen = selectable.length > 0 && chosen.length === selectable.length;
  const bulk = (open: boolean) => {
    const updates: CellUpdate[] = [];
    for (const row of view.rows) {
      if (!selected.has(row.startTime)) continue;
      for (const b of editable(row)) {
        if (pending.has(cellKey(b.id, row.startTime)) || cellOf(row, b.id)?.open === open) continue;
        updates.push({ branchId: b.id, startTime: row.startTime, open });
      }
    }
    const where = multi ? " (bütün şubeler)" : "";
    if (updates.length === 0) {
      say("ok", `Seçili saatler${where} zaten ${open ? "açık" : "kapalı"}.`);
      return;
    }
    const n = new Set(updates.map((u) => u.startTime)).size;
    void save(updates, `${n} saat${where} ${open ? "açıldı" : "kapatıldı"}.`).then(() => setSelected(new Set()));
  };

  const goDate = (date: string) => {
    const q = new URLSearchParams(params.toString());
    q.set("date", date);
    router.push(`/admin?${q.toString()}`);
  };

  const counts = branches.map((b) => {
    const cells = view.rows.map((r) => cellOf(r, b.id)).filter((c): c is SlotCell => Boolean(c?.editable));
    return { ...b, open: cells.filter((c) => c.open).length, closed: cells.filter((c) => !c.open).length };
  });

  return (
    <section className="rounded-lg border border-neutral-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3">
        <h2 className="text-[14px] font-semibold text-neutral-900">
          Teslimat Saatleri
          <span className="ml-2 font-normal text-neutral-500">{multi ? "Tüm şubeler" : branches[0]?.name}</span>
        </h2>
        <p className="flex flex-wrap gap-x-3 text-[12.5px] text-neutral-500">
          {counts.map((c) => (
            <span key={c.id}>
              {multi && <span className="font-semibold text-neutral-700">{c.name}: </span>}
              <span className="font-semibold text-neutral-900">{c.open}</span> açık · <span className="font-semibold text-neutral-900">{c.closed}</span> kapalı
            </span>
          ))}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-b border-neutral-200 px-4 py-3">
        <label className="inline-flex items-center gap-2 text-[12.5px] text-neutral-700">
          Tarih
          <input
            type="date"
            value={view.date}
            min={view.firstDate}
            max={view.lastDate}
            onChange={(e) => e.target.value && goDate(e.target.value)}
            className="h-10 rounded-md border border-neutral-300 bg-white px-2 text-[13px] text-neutral-900 focus:border-neutral-900 focus:outline-none"
          />
        </label>
        {view.date !== view.firstDate && (
          <button type="button" onClick={() => goDate(view.firstDate)} className="text-[12.5px] text-neutral-600 underline underline-offset-2 hover:text-neutral-900">
            Bugüne dön
          </button>
        )}
      </div>

      {!canSave && (
        <p role="alert" className="border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[12.5px] text-neutral-800">
          {view.store === "table-missing"
            ? "Teslimat saatleri tablosu bu veritabanında henüz kurulmadı (migration 0025). Saatler koddaki programa göre gösterilir ve hepsi açıktır; değişiklik kaydedilemez."
            : "Bu ortamda kayıt servisi yok; saatler gösterilir, değişiklik kaydedilemez."}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-neutral-200 bg-neutral-50 px-4 py-2">
        <label className="inline-flex min-h-[40px] items-center gap-2 text-[12.5px] text-neutral-700">
          <input
            type="checkbox"
            checked={allChosen}
            disabled={!canSave || selectable.length === 0}
            onChange={() => setSelected(allChosen ? new Set() : new Set(selectable))}
            className="h-4 w-4 accent-neutral-900"
          />
          Tüm saatleri seç
        </label>
        {chosen.length > 0 && (
          <>
            <span className="text-[12.5px] font-semibold text-neutral-900">{chosen.length} saat seçildi</span>
            <button type="button" onClick={() => bulk(true)} disabled={pending.size > 0} className="min-h-[36px] rounded-md bg-neutral-900 px-3 text-[12.5px] font-semibold text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-50">
              Seçilenleri aç
            </button>
            <button type="button" onClick={() => bulk(false)} disabled={pending.size > 0} className="min-h-[36px] rounded-md border border-neutral-300 bg-white px-3 text-[12.5px] font-semibold text-neutral-900 hover:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-50">
              Seçilenleri kapat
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

      <ul>
        {view.rows.length === 0 && <li className="px-4 py-10 text-center text-[13px] text-neutral-400">Bu gün için teslimat saati tanımlı değil.</li>}
        {view.rows.map((row) => {
          const can = editable(row);
          const busy = branchIds.some((b) => pending.has(cellKey(b, row.startTime)));
          const single = branches[0] ? cellOf(row, branches[0].id) : undefined;
          const notHere = branches.filter((b) => !row.byBranch[b.id]?.editable);
          return (
            <li key={row.startTime} className="flex items-center gap-3 border-b border-neutral-100 px-4 py-2 last:border-b-0 hover:bg-neutral-50">
              <input
                type="checkbox"
                aria-label={`${row.label} seç`}
                checked={selected.has(row.startTime)}
                disabled={!canSave || can.length === 0}
                onChange={() =>
                  setSelected((cur) => {
                    const s = new Set(cur);
                    if (s.has(row.startTime)) s.delete(row.startTime);
                    else s.add(row.startTime);
                    return s;
                  })
                }
                className="h-4 w-4 shrink-0 accent-neutral-900"
              />
              <span className="min-w-0 flex-1 text-[14px] font-medium tabular-nums text-neutral-900">{row.label}</span>
              {multi && can.length === 0 ? (
                <span className="text-[12.5px] text-neutral-500">{lockedReason(row.byBranch[branches[0].id] ?? ({ offered: false } as SlotCell))}</span>
              ) : multi ? (
                <AllBranchesSwitch
                  cells={can.map((b) => ({ name: b.name, on: cellOf(row, b.id)?.open !== false }))}
                  words={SLOT_WORDS}
                  busy={busy}
                  locked={!canSave}
                  onSet={(open) => setRow(row, open)}
                  label={row.label}
                  note={notHere.length > 0 ? `${notHere.map((b) => `${b.name}: ${lockedReason(row.byBranch[b.id] ?? ({ offered: false } as SlotCell)).toLocaleLowerCase("tr")}`).join(" · ")}` : undefined}
                />
              ) : single?.editable ? (
                <StatusSwitch
                  state={single.open ? "on" : "off"}
                  words={SLOT_WORDS}
                  saving={busy}
                  disabled={busy || !canSave}
                  onToggle={() => setRow(row, !single.open, branches[0].id)}
                  label={row.label}
                />
              ) : (
                <span className="text-[12.5px] text-neutral-500">{single ? lockedReason(single) : "Bu saat tanımlı değil"}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
