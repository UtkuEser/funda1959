"use client";

import { useId, type ReactNode } from "react";
import { NEW_PRODUCT, UPDATE_FIELDS, type EditorField, type EditorFields } from "@/lib/catalog/editor-fields";
import { EDITOR_FIELD } from "@/lib/catalog/editor-words";
import { SLOT_WORDS, StatusSwitch } from "../StatusSwitch";
import { useEditor } from "./context";

/* 16 px on phones: iOS zooms into a smaller input */
export const inputClass =
  "h-10 w-full rounded border border-neutral-300 bg-white px-2.5 text-[16px] text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-500 sm:h-9 sm:text-[13px]";
export const areaClass = `${inputClass} h-auto py-2 leading-relaxed sm:h-auto`;
export const labelClass = "block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-neutral-500";
export const hintClass = "text-[11.5px] leading-relaxed text-neutral-500";
export const errorClass = "text-[12px] font-medium text-neutral-900 underline decoration-neutral-400 underline-offset-2";
export const smallButton =
  "min-h-9 rounded-md border border-neutral-300 bg-white px-3 text-[12.5px] font-semibold text-neutral-800 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-neutral-900 disabled:cursor-not-allowed disabled:text-neutral-400";
export const mainButton =
  "min-h-9 rounded-md bg-neutral-900 px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 disabled:cursor-not-allowed disabled:bg-neutral-300";
export const linkButton = "text-[12.5px] font-semibold text-neutral-700 underline underline-offset-2 hover:text-neutral-900 disabled:cursor-not-allowed disabled:text-neutral-400";

/** The arrow of a section that opens and closes. */
export function Arrow({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform ${className}`}>
      <path d="M3.5 6 8 10.5 12.5 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Below a field: what is wrong with it, else its hint; and why it can't be changed yet. */
export function FieldNotes({ field, id, hint, count }: { field: EditorField; id?: string; hint?: ReactNode; count?: string }) {
  const { errors, support } = useEditor();
  const error = errors[field];
  const waiting = !support.full && UPDATE_FIELDS.has(field);
  if (!error && !hint && !count && !waiting) return null;
  return (
    <div id={id} className="mt-1 space-y-0.5">
      {error && (
        <p role="alert" className={errorClass}>
          {error}
        </p>
      )}
      {(hint || count) && (
        <p className={`${hintClass} flex justify-between gap-3`}>
          <span>{hint}</span>
          {count && <span className="shrink-0 tabular-nums">{count}</span>}
        </p>
      )}
      {waiting && <p className={hintClass}>Bu alan veritabanı güncellemesinden (migration 0029) sonra açılır.</p>}
    </div>
  );
}

type TextKeys = { [K in EditorField]: EditorFields[K] extends string | null ? K : never }[EditorField];

/** One text of the product, on one line or several. Emptied, it goes back to "not filled in". */
export function TextField({
  field,
  max,
  rows,
  hint,
  placeholder,
  bare = false,
}: {
  field: TextKeys;
  max: number;
  /** several lines */
  rows?: number;
  hint?: ReactNode;
  placeholder?: string;
  /** the box around it has the same title: the label is only read out */
  bare?: boolean;
}) {
  const { draft, change, locked, errors } = useEditor();
  const id = useId();
  const value = draft[field] ?? "";
  const shared = {
    id,
    value,
    placeholder,
    disabled: locked(field),
    maxLength: max,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": `${id}-n`,
    onChange: (e: { target: { value: string } }) => change({ [field]: e.target.value === "" ? NEW_PRODUCT[field] : e.target.value }),
  };
  return (
    <div data-field={field}>
      <label htmlFor={id} className={bare ? "sr-only" : `${labelClass} mb-1`}>
        {EDITOR_FIELD[field].label}
      </label>
      {rows ? <textarea {...shared} rows={rows} className={areaClass} /> : <input {...shared} type="text" autoComplete="off" className={inputClass} />}
      <FieldNotes field={field} id={`${id}-n`} hint={hint} count={max >= 60 ? `${value.length}/${max}` : undefined} />
    </div>
  );
}

type FlagKeys = { [K in EditorField]: EditorFields[K] extends boolean ? K : never }[EditorField];

/** A yes or no of the product, saved with the rest. */
export function SwitchField({ field, label, hint }: { field: FlagKeys; label?: string; hint?: ReactNode }) {
  const { draft, change, locked } = useEditor();
  const name = label ?? EDITOR_FIELD[field].label;
  return (
    <div data-field={field} className="flex items-center gap-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold text-neutral-900">{name}</p>
        <FieldNotes field={field} hint={hint} />
      </div>
      <StatusSwitch state={draft[field] ? "on" : "off"} saving={false} disabled={locked(field)} onToggle={() => change({ [field]: !draft[field] })} label={name} words={SLOT_WORDS} />
    </div>
  );
}

/** One of a few answers, all in sight. */
export function Choice<T extends string>({
  name,
  value,
  options,
  onChange,
  disabled = false,
}: {
  name: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <label
          key={o.value}
          className={`inline-flex min-h-10 items-center rounded-md border px-3 text-[13px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-neutral-900 sm:min-h-9 ${
            value === o.value ? "border-neutral-900 bg-neutral-900 font-semibold text-white" : "border-neutral-300 bg-white font-medium text-neutral-700 hover:border-neutral-400"
          } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
        >
          <input type="radio" name={id} className="sr-only" checked={value === o.value} disabled={disabled} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

/** Something chosen from a list, on or off, as a chip. */
export function CheckChip({ checked, disabled, onChange, children }: { checked: boolean; disabled: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label
      className={`inline-flex min-h-10 items-center gap-2 rounded-md border px-3 text-[13px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-neutral-900 sm:min-h-9 ${
        checked ? "border-neutral-900 bg-neutral-900/[0.04] font-semibold text-neutral-900" : "border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400"
      } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
    >
      <input type="checkbox" className="h-4 w-4 accent-neutral-900" checked={checked} disabled={disabled} onChange={onChange} />
      {children}
    </label>
  );
}
