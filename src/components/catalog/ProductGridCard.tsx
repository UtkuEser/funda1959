"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { canQuickAddToCart, showsOldPrice, type CatalogProduct } from "@/lib/data";
import { addToCart } from "@/lib/cart";
import { planCartLine } from "@/lib/cart-fulfillment";
import { useDelivery } from "@/lib/delivery/context";
import { deliveryLabel } from "@/lib/delivery/labels";
import type { CatalogAvailabilityVerdict } from "@/lib/availability";
import { DeliveryPill } from "@/components/delivery/DeliveryPill";
import { usePricedProduct } from "@/lib/pricing/prices-context";
import { PRODUCT_PLACEHOLDER_IMAGE } from "@/lib/product-images";
import { CardCartButton } from "./CardCartButton";

/** Merchandising label (one at most). Delivery timing lives in the delivery pill. */
function badgesFor(p: CatalogProduct): string[] {
  const out: string[] = [];
  if (p.isBestSeller) out.push("Çok Satan");
  if (p.isNew) out.push("Yeni");
  if (p.customizable) out.push("Kişiye Özel");
  return out.slice(0, 1); // one label at most — the card stays quiet
}

export function ProductGridCard({
  product: catalogProduct,
  showBadges = true,
  verdict,
}: {
  product: CatalogProduct;
  /** off where the section title already says it (e.g. "Çok Satanlar") */
  showBadges?: boolean;
  /** delivery verdict at the customer's branch (from useCatalogVerdicts) */
  verdict?: CatalogAvailabilityVerdict | null;
}) {
  // the page's current price (D5) — the card shows and adds that price
  const product = usePricedProduct(catalogProduct);
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { context, isResolved, openSelector } = useDelivery();
  const href = `/urunler/${product.slug}`;
  const quickAdd = canQuickAddToCart(product);
  const badges = showBadges ? badgesFor(product) : [];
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
    const plan = await planCartLine({
      productId: product.id,
      productSlug: product.slug,
      variantId: null,
      quantity: 1,
      context,
    });
    setBusy(false);
    if (!plan.ok) {
      setError(plan.message);
      return;
    }
    addToCart({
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
      deliveryType: plan.deliveryType,
      deliveryDate: plan.date,
      deliveryTime: plan.slotLabel,
      branch: plan.branchId,
      addedAt: Date.now(),
    });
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
              alt={product.name}
              fill
              sizes="(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 300px"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center opacity-[0.1] transition-opacity duration-500 group-hover:opacity-[0.16]">
              <span className="font-serif text-6xl leading-none text-espresso select-none">
                {product.name.charAt(0)}
              </span>
            </div>
          )}

          {/* top-right: the premium label (0018) if the product has one, else the
              older merchandising label — one mark at most; the cart mark is top-left */}
          {product.label ? (
            <ProductLabel label={product.label} />
          ) : (
            badges.length > 0 && (
              <div className="absolute right-2.5 top-2.5 flex max-w-[calc(100%-3.5rem)] flex-col items-end gap-1">
                {badges.map((b) => (
                  <span
                    key={b}
                    className="truncate rounded-sm bg-cream-light/95 px-2 py-0.5 font-sans text-[11px] font-semibold tracking-wide text-burgundy"
                  >
                    {b}
                  </span>
                ))}
              </div>
            )
          )}
        </div>

        <div className="pt-3">
          <h3 className="font-sans text-[15px] font-semibold leading-snug text-espresso transition-colors group-hover:text-burgundy">
            {product.name}
          </h3>
          <p className="mt-0.5 font-sans text-[12px] text-taupe">{product.categoryName}</p>

          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-sans text-[15px] font-semibold text-burgundy">
              {product.displayPrice}
            </span>
            {/* sold by weight: the option the price is for ("500 g") */}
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

      {/* top-left of the photo: add to cart (sizes: a quick picker) — the label is top-right */}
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
