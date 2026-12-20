"use client";

import Link from "next/link";
import { useState } from "react";
import { useCartFlow } from "@/components/cart/CartFlowProvider";
import { useDelivery } from "@/lib/delivery/context";
import { formatTL } from "@/lib/cart-utils";

type Line = {
  productId: string;
  slug: string;
  productName: string;
  categoryName: string;
  image: string;
  selectedVariant: string | null;
  variantLabel: string | null;
  unitPrice: number;
  quantity: number;
  quantityEnabled: boolean;
  customization: { message?: string; note?: string; extras: string[] };
  /** the old order's cake writing / product note — added only when the customer ticks it */
  previous: { message?: string; note?: string } | null;
  previousUnitPrice: number | null;
};
type Notice = { productName: string; variantLabel: string | null; kind: "removed" | "variant_missing"; href: string | null };

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "review"; lines: Line[]; notices: Notice[] }
  | { kind: "adding"; lines: Line[]; notices: Notice[] }
  | { kind: "done"; added: number; failed: { name: string; message: string }[]; notices: Notice[] }
  | { kind: "error"; message: string };

/**
 * "Tekrar Sipariş Ver": the past order's products at today's prices, shown
 * first for review — what changed in price, what is no longer sold, which size
 * is gone (never swapped). "Sepete Ekle" adds them one by one through the
 * normal cart flow: the customer's current address or store and a current
 * delivery time (asked when none is chosen; the old order's day and time are
 * never used), with the usual stock and availability check. The cart keeps
 * what was already in it; nothing is ordered or paid here.
 */
export function ReorderButton({ orderNumber }: { orderNumber: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [withTexts, setWithTexts] = useState(false);
  const { requestAdd } = useCartFlow();
  const { isResolved, openSelector } = useDelivery();

  const load = async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch("/api/account/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; lines?: Line[]; notices?: Notice[]; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setState({ kind: "error", message: data?.error ?? "Ürünler şu an hazırlanamadı. Lütfen tekrar deneyin." });
        return;
      }
      setWithTexts(false);
      setState({ kind: "review", lines: data.lines ?? [], notices: data.notices ?? [] });
    } catch {
      setState({ kind: "error", message: "Bağlantı kurulamadı. Lütfen tekrar deneyin." });
    }
  };

  const addAll = async (lines: Line[], notices: Notice[]) => {
    if (!isResolved) {
      openSelector("cart");
      return;
    }
    setState({ kind: "adding", lines, notices });
    let added = 0;
    const failed: { name: string; message: string }[] = [];
    for (const l of lines) {
      const { previousUnitPrice: _ignored, previous, ...rest } = l;
      void _ignored;
      // the old texts only on the customer's choice
      const line = withTexts && previous ? { ...rest, customization: { ...rest.customization, ...previous } } : rest;
      const r = await requestAdd({ line });
      if (r.ok) added++;
      else {
        failed.push({ name: l.productName, message: r.message ?? "Eklenmedi." });
        // the customer closed the time picker: stop, don't ask again for each product
        if (!r.message) break;
      }
    }
    setState({ kind: "done", added, failed, notices });
  };

  if (state.kind === "idle" || state.kind === "loading" || state.kind === "error") {
    return (
      <div className="mt-4">
        <button
          type="button"
          onClick={load}
          disabled={state.kind === "loading"}
          className="inline-flex min-h-10 items-center gap-2 rounded-md border border-burgundy px-4 font-sans text-[13.5px] font-semibold text-burgundy transition-colors hover:bg-burgundy hover:text-cream-light disabled:opacity-60"
        >
          <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 12a9 9 0 0 1 15.3-6.4L21 8" />
            <path d="M21 3v5h-5" />
            <path d="M21 12a9 9 0 0 1-15.3 6.4L3 16" />
            <path d="M3 21v-5h5" />
          </svg>
          {state.kind === "loading" ? "Hazırlanıyor…" : "Tekrar Sipariş Ver"}
        </button>
        {state.kind === "error" && (
          <p role="alert" className="mt-2 font-sans text-[13px] text-chocolate-light">
            {state.message}
          </p>
        )}
      </div>
    );
  }

  const notices = state.notices;
  const noticeList = notices.length > 0 && (
    <ul className="mt-3 space-y-1.5">
      {notices.map((n, i) => (
        <li key={i} className="font-sans text-[13px] leading-snug text-chocolate-light">
          <span className="font-medium">{n.productName}</span>
          {n.variantLabel ? ` (${n.variantLabel})` : ""}:{" "}
          {n.kind === "removed" ? "artık satışta değil, eklenmedi." : "bu seçenek artık sunulmuyor, eklenmedi."}
          {n.href && (
            <>
              {" "}
              <Link href={n.href} className="font-semibold underline underline-offset-2">
                Ürün sayfasında seçin
              </Link>
            </>
          )}
        </li>
      ))}
    </ul>
  );

  if (state.kind === "done") {
    return (
      <div role="status" className="mt-4 rounded-lg border border-sand-light bg-cream px-4 py-3.5">
        <p className="font-sans text-[14px] font-semibold text-espresso">
          {state.added > 0 ? `${state.added} ürün sepetinize eklendi.` : "Sepete ürün eklenmedi."}
        </p>
        {state.failed.length > 0 && (
          <ul className="mt-2 space-y-1">
            {state.failed.map((f, i) => (
              <li key={i} className="font-sans text-[13px] text-chocolate-light">
                {f.name}: {f.message}
              </li>
            ))}
          </ul>
        )}
        {noticeList}
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/sepet" className="inline-flex min-h-10 items-center rounded-md bg-burgundy px-4 font-sans text-[13.5px] font-semibold text-cream-light hover:bg-chocolate-light">
            Sepete Git
          </Link>
          <button type="button" onClick={() => setState({ kind: "idle" })} className="inline-flex min-h-10 items-center px-2 font-sans text-[13px] font-semibold text-warm-brown hover:text-burgundy">
            Kapat
          </button>
        </div>
      </div>
    );
  }

  const { lines } = state;
  const adding = state.kind === "adding";
  return (
    <div className="mt-4 rounded-lg border border-sand-light bg-cream px-4 py-3.5">
      <p className="font-sans text-[14px] font-semibold text-espresso">Tekrar sipariş</p>
      <p className="mt-1 font-sans text-[12.5px] leading-relaxed text-warm-brown">
        Ürünler bugünkü fiyatlarıyla eklenir; stok ve teslimat yeniden kontrol edilir, sepetinizdeki ürünler korunur. Teslimat gününü ve
        saatini yeniden seçersiniz; kart mesajı ve kişisel yazılar kendiliğinden taşınmaz.
      </p>
      {lines.length > 0 && (
        <ul className="mt-3 divide-y divide-sand-light/80">
          {lines.map((l, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 py-2">
              <span className="min-w-0 font-sans text-[13.5px] text-espresso">
                {l.productName}
                {l.variantLabel && <span className="text-warm-brown"> · {l.variantLabel}</span>}
                <span className="text-taupe"> · {l.quantity} adet</span>
                {l.previous && (
                  <span className="block font-sans text-[12px] text-taupe">
                    {l.previous.message && <>Önceki pasta yazısı: “{l.previous.message}”</>}
                    {l.previous.message && l.previous.note && " · "}
                    {l.previous.note && <>Önceki ürün notu: “{l.previous.note}”</>}
                  </span>
                )}
                {l.previousUnitPrice !== null && (
                  <span className="block font-sans text-[12px] text-chocolate-light">
                    Fiyat değişti: {formatTL(l.previousUnitPrice)} → {formatTL(l.unitPrice)}
                  </span>
                )}
              </span>
              <span className="shrink-0 font-sans text-[13.5px] font-semibold tabular-nums text-burgundy">{formatTL(l.unitPrice * l.quantity)}</span>
            </li>
          ))}
        </ul>
      )}
      {lines.some((l) => l.previous) && (
        <label className="mt-3 flex cursor-pointer items-start gap-2.5 font-sans text-[13px] leading-snug text-espresso">
          <input
            type="checkbox"
            checked={withTexts}
            disabled={adding}
            onChange={(e) => setWithTexts(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-burgundy"
          />
          <span>
            Önceki pasta yazısı ve ürün notlarını da ekle
            <span className="block text-[12px] text-taupe">İşaretlemezseniz bu yazılar eklenmez; sepette yeniden yazabilirsiniz.</span>
          </span>
        </label>
      )}
      {noticeList}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {lines.length > 0 && (
          <button
            type="button"
            disabled={adding}
            onClick={() => addAll(lines, notices)}
            className="inline-flex min-h-10 items-center rounded-md bg-burgundy px-4 font-sans text-[13.5px] font-semibold text-cream-light hover:bg-chocolate-light disabled:opacity-60"
          >
            {adding ? "Ekleniyor…" : `Sepete Ekle (${lines.length} ürün)`}
          </button>
        )}
        <button
          type="button"
          disabled={adding}
          onClick={() => setState({ kind: "idle" })}
          className="inline-flex min-h-10 items-center px-2 font-sans text-[13px] font-semibold text-warm-brown hover:text-burgundy"
        >
          Vazgeç
        </button>
      </div>
      {!isResolved && lines.length > 0 && (
        <p className="mt-2 font-sans text-[12.5px] text-taupe">Eklerken önce teslimat adresinizi veya mağazayı seçmeniz istenir.</p>
      )}
    </div>
  );
}
