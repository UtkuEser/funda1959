"use client";

import type { ReactNode } from "react";
import { CONSENT_PREVIEW_NOTE, LEGAL_CONSENT_ACTIVE } from "@/lib/legal/consent";

/**
 * A small consent box: a 17px square with a fine border, burgundy when
 * ticked. Never ticked in advance — the caller starts every box unticked.
 */
export function ConsentCheckbox({
  id,
  checked,
  onChange,
  error,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-start gap-2.5">
        <span className="relative mt-[2px] inline-flex h-[17px] w-[17px] shrink-0">
          <input
            id={id}
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className={`peer h-full w-full cursor-pointer appearance-none rounded-[4px] border bg-white transition-colors checked:border-burgundy checked:bg-burgundy hover:border-burgundy/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/30 focus-visible:ring-offset-1 focus-visible:ring-offset-cream-light ${
              error ? "border-chocolate-light" : "border-taupe/70"
            }`}
          />
          <svg
            aria-hidden
            viewBox="0 0 12 12"
            className="pointer-events-none absolute inset-0 m-auto h-[11px] w-[11px] text-cream-light opacity-0 transition-opacity peer-checked:opacity-100"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M2.4 6.3 4.9 8.7 9.6 3.4" />
          </svg>
        </span>
        <label htmlFor={id} className="cursor-pointer font-sans text-[13px] leading-[1.55] text-warm-brown">
          {children}
        </label>
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1 pl-[27px] font-sans text-[12.5px] text-chocolate-light">
          {error}
        </p>
      )}
    </div>
  );
}

/** An information line aligned with the boxes' text (e.g. the KVKK notice). */
export function ConsentInfo({ children, inset = true }: { children: ReactNode; inset?: boolean }) {
  return (
    <p className={`font-sans text-[12.5px] leading-[1.55] text-warm-brown/90 ${inset ? "pl-[27px]" : ""}`}>{children}</p>
  );
}

/** While consents are in preview: says that nothing here is required or stored. */
export function ConsentPreviewNote({ inset = true }: { inset?: boolean }) {
  if (LEGAL_CONSENT_ACTIVE) return null;
  return (
    <p className={`font-sans text-[11.5px] leading-snug text-taupe ${inset ? "pl-[27px]" : ""}`}>{CONSENT_PREVIEW_NOTE}</p>
  );
}

/** An on/off switch (cookie categories, campaign permissions). */
export function ConsentSwitch({
  id,
  checked,
  onChange,
  disabled = false,
  label,
}: {
  id: string;
  checked: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  /** accessible name, when the visible title is elsewhere */
  label: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative inline-flex h-6 w-[42px] shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/30 focus-visible:ring-offset-2 focus-visible:ring-offset-cream-light disabled:cursor-not-allowed ${
        checked ? (disabled ? "bg-burgundy/45" : "bg-burgundy") : "bg-sand"
      }`}
    >
      <span
        aria-hidden
        className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_2px_rgba(42,35,32,0.25)] transition-transform duration-200 ${
          checked ? "translate-x-[21px]" : "translate-x-[3px]"
        }`}
      />
    </button>
  );
}
