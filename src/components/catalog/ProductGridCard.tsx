"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { canQuickAddToCart, showsOldPrice, type CatalogProduct } from "@/lib/data";
import { useCartFlow } from "@/components/cart/CartFlowProvider";
import { useDelivery } from "@/lib/delivery/context";
import { deliveryLabel } from "@/lib/delivery/labels";
import type { CatalogAvailabilityVerdict } from "@/lib/availability";
import { DeliveryPill } from "@/components/delivery/DeliveryPill";
import { usePricedProduct } from "@/lib/pricing/prices-context";
import { PRODUCT_PLACEHOLDER_IMAGE } from "@/lib/product-images";
import { CardCartButton } from "./CardCartButton";
import { ProductMarks } from "./ProductMarks";
import { worldCountryFor } from "@/lib/catalog/world-flavours";

/** Merchandising label (one at most; Çok Satanlar is an icon mark). Delivery timing lives in the delivery pill. */
function badgesFor(p: CatalogProduct): string[] {
  const out: string[] = [];
  if (p.isNew) out.push("Yeni");
  if (p.customizable) out.push("Kişiye Özel");
  return out.slice(0, 1); // one label at most — the card stays quiet
}

export function ProductGridCard({
  product: catalogProduct,
  showBadges = true,
  verdict,
  headingLevel = 3,
  rank,
}: {
  product: CatalogProduct;
  /** off where the section title already says it (e.g. "Çok Satanlar") */
  showBadges?: boolean;
  /** delivery verdict at the customer's branch (from useCatalogVerdicts) */
  verdict?: CatalogAvailabilityVerdict | null;
  /** the name's heading level: 3 under a section title, 2 where the cards follow the page title directly (same look either way) */
  headingLevel?: 2 | 3;
  /**
   * Position in a listing's first screen (0 = first card). The first cards are above the fold: they load at
   * once instead of lazily, the first two with high priority (the picture the page is measured by).
   * Left out where the cards sit further down the page.
   */
  rank?: number;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  // the page's current price (D5) — the card shows and adds that price
  const product = usePricedProduct(catalogProduct);
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { isResolved, openSelector } = useDelivery();
  const { requestAdd } = useCartFlow();
  const href = `/urunler/${product.slug}`;
  const quickAdd = canQuickAddToCart(product);
  const badges = showBadges ? badgesFor(product) : [];
  // marks: always (they are the product's own labels); Çok Satanlar only where the section isn't already "Çok Satanlar"
  const marks = (product.marks ?? []).filter((m) => showBadges || m !== "bestseller");
  const textLabel = product.label ?? badges[0] ?? null;
  const delivery = isResolved ? deliveryLabel(verdict) : null;

  const handleQuickAdd = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError(null);
    if (!isResolved) {
      openSelector("cart");
      return;
    }
    setBusy(true);
    const result = await requestAdd({
      line: {
        productId: product.id,
        slug: product.slug,
        productName: product.name,
        categoryName: product.categoryName,
        image: product.image ?? PRODUCT_PLACEHOLDER_IMAGE,
        selectedVariant: null,
        variantLabel: null,
        unitPrice: product.priceValue,
        quantity: 1,
        quantityEnabled: true,
        customization: { extras: [] },
      },
    });
    setBusy(false);
    if (!result.ok) {
      if (result.message) setError(result.message);
      return;
    }
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1800);
  };

  return (
    <article className="group relative flex flex-col">
      <Link href={href} className="flex flex-1 flex-col">
        <div
          className={`relative w-full aspect-square overflow-hidden rounded-lg bg-gradient-to-br sm:aspect-[4/5] ${product.gradient}`}
        >
          {product.image ? (
            <Image
              src={product.image}
              alt={product.imageAlt ?? product.name}
              fill
              sizes="(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 300px"
              loading={rank !== undefined && rank < 4 ? "eager" : undefined}
              fetchPriority={rank !== undefined && rank < 2 ? "high" : undefined}
              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center opacity-[0.1] transition-opacity duration-500 group-hover:opacity-[0.16]">
              <span className="font-serif text-6xl leading-none text-espresso select-none">
                {product.name.charAt(0)}
              </span>
            </div>
          )}

        </div>

        <div className="pt-3">
          <Heading className="font-sans text-[15px] font-semibold leading-snug text-espresso transition-colors group-hover:text-burgundy">
            {product.name}
          </Heading>
          <p className="mt-0.5 font-sans text-[12px] text-taupe">{product.categoryName}</p>

          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-sans text-[15px] font-semibold text-burgundy">
              {product.displayPrice}
            </span>
            {/* what the price is for: the option of a product sold by weight ("1 kg"), or the panel's unit ("1 Kutu") */}
            {product.cardUnit && <span className="font-sans text-[12.5px] text-warm-brown">{product.cardUnit}</span>}
            {showsOldPrice(product) && (
              <span className="font-sans text-[12px] text-taupe line-through">
                {product.oldPrice}
              </span>
            )}
          </div>
          {delivery && <DeliveryPill label={delivery} className="mt-2" />}
        </div>
      </Link>

      {/* top-left of the photo: the icon marks, then the premium label (0018) or the
          older merchandising label as text; top-right: add to cart (sizes: a quick picker) */}
      {(marks.length > 0 || textLabel) && (
        <div className="pointer-events-none absolute left-2.5 right-11 top-2.5 z-[2] flex min-w-0 items-start gap-1.5 sm:left-3 sm:top-3">
          <ProductMarks marks={marks} country={worldCountryFor(product)} className="pointer-events-auto relative max-w-full shrink-0" />
          {textLabel && (
            <span
              className={`min-w-0 truncate rounded-[3px] border border-burgundy/20 bg-cream-light/90 px-[7px] py-[3px] font-sans text-[10.5px] font-medium leading-[1.25] tracking-[0.02em] text-burgundy backdrop-blur-[2px] sm:text-[11px] ${
                marks.length > 0 ? "mt-2 sm:mt-[9px]" : ""
              }`}
            >
              {textLabel}
            </span>
          )}
        </div>
      )}
      <CardCartButton product={product} onError={setError} />

      {/* Single action */}
      {!quickAdd ? (
        <Link
          href={href}
          className="mt-2.5 inline-flex items-center gap-1 self-start font-sans text-[13px] font-semibold text-burgundy transition-colors hover:text-chocolate-light"
        >
          Seçenekleri Gör
          <span aria-hidden>→</span>
        </Link>
      ) : (
        <>
          <button
            type="button"
            onClick={handleQuickAdd}
            disabled={busy}
            className="mt-2.5 inline-flex self-start rounded-md bg-burgundy px-4 py-2 font-sans text-[13px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light disabled:opacity-60"
          >
            {added ? "Sepete Eklendi ✓" : busy ? "Kontrol ediliyor…" : "Sepete Ekle"}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="mt-1.5 font-sans text-[12px] text-chocolate-light">
          {error}
        </p>
      )}
    </article>
  );
}

/**
 * The premium label on a card image: small, editorial — cream, a hairline
 * border, burgundy letters. Kept inside the image (never over the cart mark,
 * which is top-left) and cut with an ellipsis rather than overflowing.
 */
export function ProductLabel({ label, className = "" }: { label: string; className?: string }) {
  return (
    <span
      className={`absolute right-2.5 top-2.5 max-w-[calc(100%-3.5rem)] truncate rounded-[3px] border border-burgundy/20 bg-cream-light/90 px-[7px] py-[3px] font-sans text-[10.5px] font-medium leading-[1.25] tracking-[0.02em] text-burgundy backdrop-blur-[2px] sm:text-[11px] ${className}`}
    >
      {label}
    </span>
  );
}
