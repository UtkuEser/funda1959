import Link from "next/link";
import Image from "next/image";
import { InlineLabel } from "@/components/catalog/InlineLabel";
import { InlineMarks } from "@/components/catalog/ProductMarks";
import type { CatalogProduct } from "@/lib/data";

/** Compact autocomplete row — image, name, category, price. */
export function SearchResultItem({
  product,
  showPrice = true,
  onSelect,
}: {
  product: CatalogProduct;
  /** false until the current prices are known — never a catalog price in their place */
  showPrice?: boolean;
  onSelect: () => void;
}) {
  return (
    <Link
      href={`/urunler/${product.slug}`}
      onClick={onSelect}
      className="flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-cream"
    >
      <div
        className={`relative h-14 w-12 shrink-0 overflow-hidden rounded-md bg-gradient-to-br ${product.gradient}`}
      >
        {product.image ? (
          <Image src={product.image} alt={product.imageAlt ?? product.name} fill sizes="48px" className="object-cover" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center font-serif text-lg text-espresso/15">
            {product.name.charAt(0)}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-sans text-[14px] font-medium text-espresso">{product.name}</p>
        <p className="flex min-w-0 items-center gap-1.5 font-sans text-[12px] text-taupe">
          <span className="shrink-0">{product.categoryName}</span>
          <InlineMarks marks={product.marks} />
          {product.label && <InlineLabel label={product.label} />}
        </p>
      </div>
      {showPrice && (
        <span className="shrink-0 font-sans text-[13px] font-semibold text-burgundy">
          {product.displayPrice}
          {product.cardUnit && <span className="ml-1 font-normal text-[12px] text-warm-brown">· {product.cardUnit}</span>}
        </span>
      )}
    </Link>
  );
}
