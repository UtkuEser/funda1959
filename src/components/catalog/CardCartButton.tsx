"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatTL } from "@/lib/cart-utils";
import { useCartFlow } from "@/components/cart/CartFlowProvider";
import type { CatalogProduct } from "@/lib/data";
import { useDelivery } from "@/lib/delivery/context";
import { pricedSizes } from "@/lib/pricing/prices";
import { defaultOption } from "@/lib/catalog/weight";
import { usePriceMap } from "@/lib/pricing/prices-context";
import { PRODUCT_PLACEHOLDER_IMAGE } from "@/lib/product-images";
import { getQuickOrderMode } from "@/lib/quick-order-utils";

/**
 * The cart mark on a product card (top-right of the photo; the icon labels are top-left). Same rules as the
 * quick-order row — nothing is skipped:
 *   single price    -> added through the cart flow (CartFlowProvider: the
 *                      cart's / the remembered time, or the customer picks
 *                      one; the whole order is checked on the server);
 *   sizes / weights -> a small panel to pick one, then the same check;
 *   personalised    -> the product page (its fields are needed);
 *   no address / store yet -> the existing delivery picker opens first.
 */
export function CardCartButton({ product, onError }: { product: CatalogProduct; onError: (message: string | null) => void }) {
  const router = useRouter();
  const map = usePriceMap();
  const mode = useMemo(() => getQuickOrderMode(product), [product]);
  const sizes = useMemo(() => (mode.kind === "variant" ? pricedSizes(product.id, mode.variants, map) : []), [mode, product.id, map]);
  const { isResolved, openSelector } = useDelivery();
  const { requestAdd } = useCartFlow();
  const [open, setOpen] = useState(false);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);

  const add = async (variant: { id: string; label: string; price: number } | null): Promise<boolean> => {
    if (!isResolved) {
      setOpen(false);
      openSelector("cart");
      return false;
    }
    setBusy(true);
    // the size panel makes way for the time / conflict dialogs
    setOpen(false);
    const result = await requestAdd({
      line: {
        productId: product.id,
        slug: product.slug,
        productName: product.name,
        categoryName: product.categoryName,
        image: product.image ?? PRODUCT_PLACEHOLDER_IMAGE,
        selectedVariant: variant?.id ?? null,
        variantLabel: variant?.label ?? null,
        unitPrice: variant ? variant.price : product.priceValue,
        quantity: 1,
        quantityEnabled: true,
        customization: { extras: [] },
      },
    });
    setBusy(false);
    if (!result.ok) {
      if (result.message) onError(result.message);
      return false;
    }
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1600);
    return true;
  };

  const onClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    onError(null);
    if (mode.kind === "detailed") {
      router.push(`/urunler/${product.slug}`);
      return;
    }
    if (mode.kind === "variant") {
      setPanelError(null);
      // sold only by weight: 1 kg first; otherwise the first option
      setVariantId(defaultOption(sizes)?.id ?? null);
      setOpen(true);
      return;
    }
    await add(null);
  };

  const label = added
    ? "Sepete eklendi"
    : mode.kind === "variant"
      ? `${product.name}: seçenek seçip sepete ekle`
      : mode.kind === "detailed"
        ? `${product.name}: kişiselleştirip sepete ekle`
        : `${product.name}: sepete ekle`;

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-haspopup={mode.kind === "variant" ? "dialog" : undefined}
        disabled={busy}
        className="group/cart absolute right-0 top-0 z-[1] flex h-11 w-11 items-center justify-center disabled:cursor-wait"
      >
        <span
          className={`flex h-[34px] w-[34px] items-center justify-center rounded-full backdrop-blur-[2px] transition-colors duration-[180ms] ${
            added ? "bg-burgundy text-cream-light" : "bg-cream-light/75 text-espresso/70 group-hover/cart:text-burgundy group-focus-visible/cart:text-burgundy"
          }`}
        >
          {added ? (
            <svg aria-hidden className="h-[18px] w-[18px] animate-[cart-pop_220ms_ease-out]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.2 4.2L19 7" />
            </svg>
          ) : (
            <svg aria-hidden className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 4h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.1L20.4 8H6.1" />
              <circle cx="9.5" cy="19.3" r="1.2" />
              <circle cx="17" cy="19.3" r="1.2" />
            </svg>
          )}
        </span>
      </button>
      <span role="status" className="sr-only">
        {added ? `${product.name} sepete eklendi` : ""}
      </span>

      {open && mode.kind === "variant" && (
        <QuickPick
          product={product}
          title={mode.label}
          sizes={sizes}
          variantId={variantId}
          onPick={(id) => {
            setVariantId(id);
            setPanelError(null);
          }}
          busy={busy}
          error={panelError}
          onClose={() => setOpen(false)}
          onAdd={async () => {
            const v = sizes.find((s) => s.id === variantId);
            if (v && (await add(v))) setOpen(false);
          }}
        />
      )}
    </>
  );
}

/** The size panel: a sheet at the bottom on phones, a small dialog on larger screens. */
function QuickPick({
  product,
  title,
  sizes,
  variantId,
  onPick,
  busy,
  error,
  onClose,
  onAdd,
}: {
  product: CatalogProduct;
  title: string;
  sizes: { id: string; label: string; price: number }[];
  variantId: string | null;
  onPick: (id: string) => void;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onAdd: () => void;
}) {
  const titleId = useId();
  const first = useRef<HTMLButtonElement>(null);
  const selected = sizes.find((s) => s.id === variantId) ?? null;

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" onClick={onClose}>
      <div aria-hidden className="absolute inset-0 bg-espresso/30 animate-[fade-in_180ms_ease-out]" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[400px] rounded-t-xl border border-sand-light bg-cream-light p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] animate-[sheet-in_200ms_ease-out] sm:rounded-xl"
      >
        <div className="flex items-start gap-3">
          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-cream">
            <Image src={product.image ?? PRODUCT_PLACEHOLDER_IMAGE} alt="" fill sizes="56px" className="object-cover" />
          </div>
          <div className="min-w-0 flex-1">
            <p id={titleId} className="font-serif text-[17px] leading-snug text-burgundy">
              {product.name}
            </p>
            <p className="mt-0.5 font-sans text-[12px] text-taupe">{product.categoryName}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Kapat" className="-mr-2 -mt-2 flex h-11 w-11 items-center justify-center text-taupe hover:text-burgundy">
            <svg aria-hidden className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <p className="mt-4 font-sans text-[12px] font-semibold uppercase tracking-[0.06em] text-taupe">{title}</p>
        <div role="radiogroup" aria-label={title} className="mt-2 grid grid-cols-2 gap-2">
          {sizes.map((s, i) => {
            const on = s.id === variantId;
            return (
              <button
                key={s.id}
                ref={i === 0 ? first : undefined}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onPick(s.id)}
                className={`flex min-h-11 flex-col items-start justify-center rounded-md border px-3 py-2 text-left font-sans transition-colors duration-150 ${
                  on ? "border-burgundy bg-burgundy/[0.06] text-burgundy" : "border-sand text-espresso hover:border-burgundy/50"
                }`}
              >
                <span className="text-[13px] font-medium leading-tight">{s.label}</span>
                <span className="mt-0.5 text-[12.5px] font-semibold text-burgundy">{formatTL(s.price)}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <p role="alert" className="mt-3 font-sans text-[12.5px] text-chocolate-light">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={onAdd}
          disabled={!selected || busy}
          className="mt-4 flex h-12 w-full items-center justify-center rounded-md bg-burgundy font-sans text-[14px] font-semibold text-cream-light transition-colors duration-150 hover:bg-chocolate-light disabled:opacity-60"
        >
          {busy ? "Kontrol ediliyor…" : selected ? `Sepete Ekle · ${formatTL(selected.price)}` : "Seçenek seçin"}
        </button>
      </div>
    </div>
  );
}
