"use client";

import { useEffect, useRef, useState } from "react";

/** The words a switch writes out — stock: Aktif / Pasif, delivery windows: Açık / Kapalı. */
export type SwitchWords = {
  on: string;
  off: string;
  /** "Kısmen Aktif (2/3)" */
  mixed: (onCount: number, of: number) => string;
  allOn: string;
  allOff: string;
  /** heading of the list of branches that are off: "Pasif" / "Kapalı" */
  offList: string;
};

export const STOCK_WORDS: SwitchWords = {
  on: "Aktif",
  off: "Pasif",
  mixed: (n, of) => `Kısmen Aktif (${n}/${of})`,
  allOn: "Tümünü Aktif Yap",
  allOff: "Tümünü Pasif Yap",
  offList: "Pasif",
};

export const SLOT_WORDS: SwitchWords = {
  on: "Açık",
  off: "Kapalı",
  mixed: (n, of) => `Kısmen Açık (${n}/${of})`,
  allOn: "Tümünü Aç",
  allOff: "Tümünü Kapat",
  offList: "Kapalı",
};

/**
 * Accessible on/off switch with its state written out. "mixed" (the "Tümü"
 * view, branches differ): the knob sits in the middle and the text gives the
 * real state, e.g. "Kısmen Aktif (2/3)" — never shown as on or off.
 */
export function StatusSwitch({
  state,
  saving,
  disabled,
  onToggle,
  label,
  caption,
  words,
  mixedText,
  expanded,
}: {
  state: "on" | "off" | "mixed";
  saving: boolean;
  disabled: boolean;
  onToggle: () => void;
  label: string;
  /** small heading above the switch ("BÜTÜN ŞUBELER") */
  caption?: string;
  words: SwitchWords;
  mixedText?: string;
  /** mixed: the choice menu is open */
  expanded?: boolean;
}) {
  const on = state === "on";
  const mixed = state === "mixed";
  const text = mixed ? (mixedText ?? words.mixed(0, 0)) : on ? words.on : words.off;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={mixed ? "mixed" : on}
      aria-label={`${label}${caption ? ` · ${caption}` : ""}: ${text}`}
      // mixed: a click opens the "Tümünü …" menu (role="menu", right below)
      data-menu-open={mixed && expanded ? "" : undefined}
      disabled={disabled}
      onClick={onToggle}
      className={`inline-flex min-h-[44px] items-center gap-2.5 rounded-md px-1 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/30 disabled:cursor-not-allowed disabled:opacity-60 ${
        caption ? "flex-col items-end gap-1 py-1" : ""
      }`}
    >
      {caption && <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{caption}</span>}
      <span className="inline-flex items-center gap-2.5">
        <span aria-hidden className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-neutral-900" : mixed ? "bg-neutral-500" : "bg-neutral-300"}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? "left-[22px]" : mixed ? "left-3" : "left-0.5"}`} />
        </span>
        <span className={`${mixed ? "whitespace-nowrap" : "w-12"} text-left ${on || mixed ? "text-neutral-900" : "text-neutral-500"}`}>{saving ? "…" : text}</span>
      </span>
    </button>
  );
}

/**
 * "Tümü" view: one switch for a row at every branch where it can change.
 * All on -> on, all off -> off, otherwise the real state ("Kısmen Aktif
 * (2/3)") and, from the same switch, a choice: everything on or everything
 * off. `onSet` saves every branch in one all-or-nothing request.
 */
export function AllBranchesSwitch({
  cells,
  busy,
  locked = false,
  onSet,
  label,
  words,
  caption = "Bütün Şubeler",
  note,
}: {
  /** the branches where this row can change, with their state */
  cells: { name: string; on: boolean }[];
  /** a save of this row is running */
  busy: boolean;
  /** can't be changed here (e.g. nothing to save to) — shown as is, not as saving */
  locked?: boolean;
  onSet: (on: boolean) => void;
  label: string;
  words: SwitchWords;
  caption?: string;
  /** extra line under the switch (e.g. branches where the row doesn't apply) */
  note?: string;
}) {
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const onCount = cells.filter((c) => c.on).length;
  const state: "on" | "off" | "mixed" = onCount === cells.length ? "on" : onCount === 0 ? "off" : "mixed";

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  const choose = (on: boolean) => {
    setMenu(false);
    onSet(on);
  };
  const offNames = cells.filter((c) => !c.on).map((c) => c.name);

  return (
    <span ref={box} className="relative ml-auto flex flex-col items-end">
      <StatusSwitch
        caption={caption}
        state={cells.length === 0 ? "off" : state}
        mixedText={words.mixed(onCount, cells.length)}
        words={words}
        saving={busy}
        disabled={busy || locked || cells.length === 0}
        expanded={menu}
        // on / off: every branch together; mixed: the choice below, from this same switch
        onToggle={() => (state === "mixed" ? setMenu((m) => !m) : onSet(state !== "on"))}
        label={label}
      />
      {state === "mixed" && (
        <span className="text-[11.5px] text-neutral-500">
          {words.offList}: {offNames.join(", ")}
        </span>
      )}
      {note && <span className="text-[11.5px] text-neutral-500">{note}</span>}
      {menu && state === "mixed" && (
        <span role="menu" aria-label={`${label}: bütün şubeler`} className="absolute right-0 top-full z-20 mt-1 flex w-max flex-col rounded-md border border-neutral-200 bg-white p-1 shadow-lg">
          <button type="button" role="menuitem" disabled={busy} onClick={() => choose(true)} className="min-h-[40px] rounded px-3 text-left text-[13px] font-semibold text-neutral-900 hover:bg-neutral-100 disabled:opacity-50">
            {words.allOn}
          </button>
          <button type="button" role="menuitem" disabled={busy} onClick={() => choose(false)} className="min-h-[40px] rounded px-3 text-left text-[13px] font-semibold text-neutral-900 hover:bg-neutral-100 disabled:opacity-50">
            {words.allOff}
          </button>
        </span>
      )}
    </span>
  );
}
