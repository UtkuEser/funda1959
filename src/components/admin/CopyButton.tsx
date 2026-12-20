"use client";

import { useState } from "react";

/**
 * Copies a short text (order code, address) and says so for two seconds.
 * Falls back to a hidden textarea where the Clipboard API is not allowed
 * (older Android WebViews, an http preview).
 */
export function CopyButton({ text, label, className = "" }: { text: string; label: string; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");

  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const t = document.createElement("textarea");
        t.value = text;
        t.setAttribute("readonly", "");
        t.style.position = "fixed";
        t.style.opacity = "0";
        document.body.appendChild(t);
        t.select();
        ok = document.execCommand("copy");
        t.remove();
      } catch {
        ok = false;
      }
    }
    setState(ok ? "done" : "failed");
    window.setTimeout(() => setState("idle"), 2000);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={`inline-flex min-h-[32px] items-center rounded-md border border-neutral-300 bg-white px-2.5 text-[12px] font-semibold text-neutral-900 hover:border-neutral-500 ${className}`}
    >
      <span aria-live="polite">{state === "done" ? "Kopyalandı" : state === "failed" ? "Kopyalanamadı" : label}</span>
    </button>
  );
}
