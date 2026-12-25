"use client";

import { useState } from "react";
import { dayTime } from "@/lib/admin/format";
import type { ChangeLine } from "@/lib/catalog/editor-words";
import { Arrow, hintClass, linkButton, smallButton } from "./controls";

type Entry = ChangeLine & { id: number; by: string; at: string };
type State = { entries: Entry[]; more: boolean; ready: boolean };

/** "Değişiklik Geçmişi": who changed what and when, read when it is opened. Mounted anew after a save. */
export function ChangeHistory({ productId }: { productId: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (before?: number) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/products/history?id=${encodeURIComponent(productId)}${before ? `&before=${before}` : ""}`, { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as (State & { error?: string }) | null;
      if (!res.ok || !data?.entries) return setError(data?.error ?? "Değişiklik geçmişi alınamadı.");
      setState((cur) => ({ ...data, entries: before && cur ? [...cur.entries, ...data.entries] : data.entries }));
    } catch {
      setError("Değişiklik geçmişi alınamadı; bağlantıyı kontrol edin.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-lg border border-neutral-200 bg-white">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            if (!open && !state && !busy) void load();
          }}
          className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left text-[14px] font-semibold text-neutral-900 focus-visible:outline-2 focus-visible:outline-neutral-900"
        >
          Değişiklik Geçmişi
          <Arrow className={open ? "rotate-180" : ""} />
        </button>
      </h2>
      {open && (
        <div className="space-y-3 border-t border-neutral-200 p-4">
          {state && !state.ready && <p className={hintClass}>Kayıt tutma, veritabanı güncellemesinden (migration 0029) sonra başlar.</p>}
          {state?.ready && state.entries.length === 0 && <p className={hintClass}>Henüz kayıtlı bir değişiklik yok. Kayıtlar bu özelliğin açıldığı günden itibaren tutulur.</p>}
          {state && state.entries.length > 0 && (
            <ul className="divide-y divide-neutral-100">
              {state.entries.map((e) => (
                <li key={e.id} className="grid gap-x-4 gap-y-0.5 py-2.5 text-[13px] sm:grid-cols-[150px_minmax(0,1fr)]">
                  <span className="text-[12px] text-neutral-500">
                    {dayTime(e.at)}
                    <span className="sm:block"> {e.by}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-neutral-900">{e.what}</span>
                    <span className="block whitespace-pre-line break-words text-neutral-600">
                      <span className="line-through decoration-neutral-400">{e.before}</span> → <span className="text-neutral-900">{e.after}</span>
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {error && (
            <p role="alert" className="text-[12.5px] text-neutral-900">
              {error}{" "}
              <button type="button" className={linkButton} onClick={() => void load()}>
                Tekrar dene
              </button>
            </p>
          )}
          {busy && <p role="status" className={hintClass}>Yükleniyor…</p>}
          {state?.more && !busy && (
            <button type="button" className={smallButton} onClick={() => void load(state.entries.at(-1)?.id)}>
              Daha eski değişiklikler
            </button>
          )}
        </div>
      )}
    </section>
  );
}
