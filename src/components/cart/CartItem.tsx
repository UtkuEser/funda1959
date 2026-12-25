import Link from "next/link";
import Image from "next/image";
import type { CartItem as CartItemType } from "@/lib/cart";
import { deliverySummary, formatTL, itemTotal } from "@/lib/cart-utils";
import { deliveryLabel, deliverySummary as deliveryLine } from "@/lib/delivery/labels";
import type { CatalogAvailabilityVerdict } from "@/lib/availability";
import { DeliveryPill } from "@/components/delivery/DeliveryPill";
import { isPhotoSrc as isPhoto } from "@/lib/product-images";
import { isRetiredSize } from "@/lib/catalog/weight";
import { setCardMessage } from "@/lib/cart";
import {
  CARD_OPTION,
  CARD_MESSAGE_MAX,
  cardMessageCategoryName,
  cardMessageLength,
  normalizeCardMessage,
} from "@/lib/birthday-card";
import { useId, useState } from "react";

function QtyControl({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="inline-flex items-center rounded-md border border-sand">
      <button
        type="button"
        aria-label="Adedi azalt"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
        className="flex h-9 w-9 items-center justify-center text-[16px] text-burgundy transition-colors hover:bg-cream disabled:cursor-not-allowed disabled:opacity-35"
      >
        −
      </button>
      <span className="w-8 text-center font-sans text-[14px] font-semibold text-espresso">
        {value}
      </span>
      <button
        type="button"
        aria-label="Adedi artır"
        disabled={value >= 20}
        onClick={() => onChange(value + 1)}
        className="flex h-9 w-9 items-center justify-center text-[16px] text-burgundy transition-colors hover:bg-cream disabled:cursor-not-allowed disabled:opacity-35"
      >
        +
      </button>
    </div>
  );
}

/** the line's own "Kutlama Kartı" message — shown, and editable in place */
function CardMessageEditor({ id, value }: { id: string; value: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const fieldId = useId();
  if (!open) {
    return (
      <div className="mt-1 font-sans text-[13px] text-warm-brown">
        {value ? (
          <p className="whitespace-pre-line break-words">
            Kart mesajı: <span className="text-espresso">&ldquo;{value}&rdquo;</span>
          </p>
        ) : (
          <p className="text-taupe">Kart mesajı eklenmedi.</p>
        )}
        <button
          type="button"
          onClick={() => {
            setDraft(value);
            setOpen(true);
          }}
          className="mt-0.5 font-semibold text-burgundy underline-offset-2 hover:underline"
        >
          {value ? "Kart mesajını düzenle" : "Kart mesajı ekle"}
        </button>
      </div>
    );
  }
  return (
    <div className="mt-2 max-w-[420px]">
      <label htmlFor={fieldId} className="mb-1 block font-sans text-[13px] font-semibold text-espresso">
        Kutlama Kartı Mesajınız
      </label>
      <textarea
        id={fieldId}
        rows={3}
        value={draft}
        maxLength={CARD_MESSAGE_MAX * 2}
        onChange={(e) => {
          const chars = [...e.target.value.replace(/\r\n?/g, "\n")];
          setDraft(chars.slice(0, CARD_MESSAGE_MAX).join(""));
        }}
        placeholder="Karta yazılmasını istediğiniz mesajı giriniz."
        className="w-full resize-none break-words rounded-md border border-sand bg-cream-light px-3 py-2 font-sans text-[13.5px] text-espresso placeholder:text-taupe/60 focus:border-burgundy focus:outline-none"
      />
      <div className="flex items-center justify-between font-sans text-[12px]">
        <span className="text-taupe" aria-live="polite">
          {cardMessageLength(draft)} / {CARD_MESSAGE_MAX}
        </span>
        <span className="flex gap-3">
          <button type="button" onClick={() => setOpen(false)} className="text-taupe hover:text-burgundy">
            Vazgeç
          </button>
          <button
            type="button"
            onClick={() => {
              setCardMessage(id, normalizeCardMessage(draft));
              setOpen(false);
            }}
            className="font-semibold text-burgundy hover:text-chocolate-light"
          >
            Kaydet
          </button>
        </span>
      </div>
    </div>
  );
}

/** "Düzenle" opens the product page with this line's choices; saving there updates this same line */
function Actions({ slug, lineId, onRemove }: { slug: string; lineId: string; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-3 font-sans text-[13px]">
      <Link
        href={`/urunler/${slug}?duzenle=${encodeURIComponent(lineId)}`}
        className="font-semibold text-burgundy transition-colors hover:text-chocolate-light"
      >
        Düzenle
      </Link>
      <span className="text-sand" aria-hidden>
        ·
      </span>
      <button
        type="button"
        onClick={onRemove}
        className="text-taupe transition-colors hover:text-burgundy"
      >
        Kaldır
      </button>
    </div>
  );
}

export function CartItemRow({
  item,
  verdict,
  onQuantity,
  onRemove,
}: {
  item: CartItemType;
  /** engine verdict at the current branch — same source as the product page label */
  verdict?: CatalogAvailabilityVerdict | null;
  onQuantity: (next: number) => void;
  onRemove: () => void;
}) {
  const total = itemTotal(item);
  // delivery type (+ store for pickup); the date/slot line is rendered below in the product-page format
  const delivery = deliverySummary({ ...item, deliveryDate: null, deliveryTime: null });
  const earliest = deliveryLabel(verdict);
  const { message, note, extras = [], cardMessage } = item.customization ?? {};
  // the editor shows for a line with "Kutlama Kartı" ticked whose product takes a message: Pastalar, or one added with the message field
  const cardOn = extras.includes(CARD_OPTION) && (cardMessageCategoryName(item.categoryName) || cardMessage !== undefined);

  return (
    <div className="flex gap-4 border-b border-sand-light py-6">
      {/* Image */}
      <Link href={`/urunler/${item.slug}`} className="shrink-0">
        <div
          className={`relative h-[104px] w-[86px] overflow-hidden rounded-md bg-gradient-to-br sm:h-[130px] sm:w-[108px] ${
            isPhoto(item.image) ? "bg-cream-dark" : item.image
          }`}
        >
          {isPhoto(item.image) ? (
            <Image
              src={item.image}
              alt={item.productName}
              fill
              sizes="108px"
              className="object-cover"
            />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center font-serif text-3xl text-espresso/15 select-none">
              {item.productName.charAt(0)}
            </span>
          )}
        </div>
      </Link>

      {/* Details */}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <Link href={`/urunler/${item.slug}`}>
              <h3 className="font-sans text-[15px] font-semibold leading-snug text-espresso transition-colors hover:text-burgundy">
                {item.productName}
              </h3>
            </Link>
            {item.variantLabel && (
              <p className="mt-0.5 font-sans text-[13px] text-warm-brown">{item.variantLabel}</p>
            )}
            {isRetiredSize(item.selectedVariant) && (
              <p className="mt-1.5 font-sans text-[12.5px] leading-relaxed text-burgundy">
                Bu gramaj artık sunulmuyor.{" "}
                <Link href={`/urunler/${item.slug}`} className="font-semibold underline underline-offset-2">
                  Gramajı yeniden seçin
                </Link>
                , ardından bu satırı kaldırın.
              </p>
            )}
          </div>

          {/* Desktop price */}
          <span className="hidden shrink-0 font-sans text-[15px] font-semibold text-burgundy lg:block">
            {formatTL(total)}
          </span>
        </div>

        {/* Customization */}
        {(message || (extras && extras.length > 0) || note) && (
          <div className="mt-2 space-y-0.5 font-sans text-[13px] text-warm-brown">
            {message && (
              <p>
                Pasta yazısı: <span className="text-espresso">&ldquo;{message}&rdquo;</span>
              </p>
            )}
            {extras && extras.length > 0 && <p>Ek: {extras.join(", ")}</p>}
            {note && <p className="text-taupe">Ürün notu: {note}</p>}
          </div>
        )}
        {cardOn && <CardMessageEditor id={item.id} value={cardMessage ?? ""} />}

        {/* Delivery — earliest-date label from the engine, then the chosen date/slot */}
        {earliest && <DeliveryPill label={earliest} className="mt-2" />}
        {(delivery.length > 0 || item.deliveryDate) && (
          <div className="mt-2 font-sans text-[12.5px] leading-relaxed text-taupe">
            {delivery.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            {item.deliveryDate && <p className="font-medium text-espresso">{deliveryLine(item.deliveryDate, item.deliveryTime)}</p>}
          </div>
        )}

        {/* Controls — desktop */}
        <div className="mt-3 hidden items-center gap-5 lg:flex">
          {item.quantityEnabled ? (
            <QtyControl value={item.quantity} onChange={onQuantity} />
          ) : (
            <span className="font-sans text-[13px] text-taupe">Adet: {item.quantity}</span>
          )}
          <Actions slug={item.slug} lineId={item.id} onRemove={onRemove} />
        </div>

        {/* Controls — mobile */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 lg:hidden">
          {item.quantityEnabled ? (
            <QtyControl value={item.quantity} onChange={onQuantity} />
          ) : (
            <span className="font-sans text-[13px] text-taupe">Adet: {item.quantity}</span>
          )}
          <span className="font-sans text-[14px] font-semibold text-burgundy">{formatTL(total)}</span>
          <Actions slug={item.slug} lineId={item.id} onRemove={onRemove} />
        </div>
      </div>
    </div>
  );
}
