"use client";

import { useEffect, useRef, useState } from "react";
import { legalDoc, legalDocHref, type LegalDocSlug, type LegalDocView } from "@/lib/legal/documents";
import { LegalDocumentBody, LegalDocumentPending } from "./LegalDocumentBody";
import { useDialog } from "./use-dialog";

// texts read once per visit
const cache = new Map<LegalDocSlug, LegalDocView>();

type Load = { slug: LegalDocSlug; doc: LegalDocView | null; failed: boolean };

/** A legal text in a window over the page — the page (and any form) stays as it is. */
export function LegalDocumentDialog({ slug, onClose }: { slug: LegalDocSlug; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, onClose);
  const [load, setLoad] = useState<Load>(() => ({ slug, doc: cache.get(slug) ?? null, failed: false }));
  const current: Load = load.slug === slug ? load : { slug, doc: cache.get(slug) ?? null, failed: false };

  useEffect(() => {
    if (cache.has(slug)) return;
    const ctrl = new AbortController();
    fetch(`/api/legal/${slug}`, { signal: ctrl.signal })
      .then((res) => (res.ok ? (res.json() as Promise<LegalDocView>) : Promise.reject(new Error(String(res.status)))))
      .then((doc) => {
        cache.set(slug, doc);
        setLoad({ slug, doc, failed: false });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLoad({ slug, doc: null, failed: true });
      });
    return () => ctrl.abort();
  }, [slug]);

  const title = legalDoc(slug)?.title ?? "";
  const doc = current.doc;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden className="absolute inset-0 bg-espresso/45 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-doc-title"
        tabIndex={-1}
        className="relative flex max-h-[88vh] w-full flex-col rounded-t-2xl bg-cream-light shadow-[0_-20px_60px_-20px_rgba(42,35,32,0.35)] outline-none sm:max-h-[82vh] sm:max-w-[680px] sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-sand-light px-5 pb-4 pt-5 sm:px-8 sm:pt-6">
          <div className="min-w-0">
            <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.16em] text-burgundy/55">Yasal Bilgilendirme</p>
            <h2 id="legal-doc-title" className="mt-1 font-serif text-[22px] font-semibold leading-tight text-burgundy sm:text-[25px]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-warm-brown transition-colors hover:bg-cream hover:text-burgundy"
          >
            <svg aria-hidden className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeWidth={1.7} d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="min-h-[160px] flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-8 sm:py-6">
          {doc ? (
            doc.ready ? (
              <LegalDocumentBody blocks={doc.blocks} />
            ) : (
              <LegalDocumentPending />
            )
          ) : current.failed ? (
            <p role="alert" className="font-sans text-[13.5px] text-chocolate-light">
              Metin şu an yüklenemedi. Lütfen tekrar deneyin.
            </p>
          ) : (
            <div aria-busy className="space-y-3" aria-label="Metin yükleniyor">
              {[92, 100, 84, 96, 70].map((w, i) => (
                <div key={i} className="h-3 animate-pulse rounded bg-sand-light" style={{ width: `${w}%` }} />
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sand-light px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3.5 sm:px-8 sm:pb-5">
          <p className="font-sans text-[12px] text-taupe">
            {doc?.ready && (doc.version || doc.effectiveDate)
              ? [doc.version && `Sürüm ${doc.version}`, doc.effectiveDate && `Yürürlük: ${doc.effectiveDate}`].filter(Boolean).join(" · ")
              : null}
          </p>
          <div className="flex items-center gap-4">
            <a
              href={legalDocHref(slug)}
              target="_blank"
              rel="noopener"
              className="font-sans text-[13px] font-semibold text-burgundy/80 underline decoration-burgundy/30 underline-offset-[3px] transition-colors hover:text-burgundy"
            >
              Yeni sekmede aç
            </a>
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-md bg-burgundy px-6 font-sans text-[13.5px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light"
            >
              Kapat
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
