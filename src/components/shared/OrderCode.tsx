"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The order code with a quiet copy icon — the same everywhere a customer sees
 * it (success page, order tracking, Hesabım). Copies the code exactly as shown.
 */
export function OrderCode({ code, className = "" }: { code: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(code);
      ok = true;
    } catch {
      // older browsers / no permission: select-and-copy fallback
      const t = document.createElement("textarea");
      t.value = code;
      t.setAttribute("readonly", "");
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      t.remove();
    }
    if (!ok) return;
    setCopied(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <span className="font-semibold tabular-nums tracking-[0.02em] text-espresso">{code}</span>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Sipariş kodu kopyalandı" : `Sipariş kodunu kopyala: ${code}`}
        title={copied ? "Kopyalandı" : "Kopyala"}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-taupe transition-colors hover:bg-burgundy/[0.06] hover:text-burgundy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40"
      >
        {copied ? (
          <svg aria-hidden className="h-4 w-4 text-burgundy" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        ) : (
          <svg aria-hidden className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <rect x="8.5" y="8.5" width="11" height="11" rx="2" strokeWidth={1.6} />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M15.5 8.5V6a1.5 1.5 0 00-1.5-1.5H6A1.5 1.5 0 004.5 6v8A1.5 1.5 0 006 15.5h2.5" />
          </svg>
        )}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? "Kopyalandı" : ""}
      </span>
    </span>
  );
}
