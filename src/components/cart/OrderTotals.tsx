import { formatTL } from "@/lib/cart-utils";
import { roundMoney } from "@/lib/order-rules";
import { feeAmount, type DeliveryFeeView } from "@/lib/delivery/use-delivery-fee";
import { FOUR_FOR_THREE_TEXT } from "@/lib/campaigns/four-for-three";

/**
 * Products, delivery fee and total as separate lines — the cart, quick order
 * and checkout use the fee the server gave for the selected address
 * (`useDeliveryFee`), the same rows the payment step shows from its quote.
 * Without a known fee there is no total: "—" plus the reason. Pickup: no fee.
 */
function Row({ label, value, compact }: { label: string; value: React.ReactNode; compact: boolean }) {
  const text = compact ? "text-[13px]" : "text-[14px]";
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={`font-sans ${text} text-warm-brown`}>{label}</dt>
      <dd className={`font-sans ${text} text-espresso`}>{value}</dd>
    </div>
  );
}

export function OrderTotals({
  subtotal,
  fee,
  compact = false,
  pricesUnverified = false,
  pointsRedeemed = 0,
  discount = 0,
}: {
  subtotal: number;
  fee: DeliveryFeeView;
  compact?: boolean;
  /** the current product prices could not be confirmed (useCartPriceSync "failed") */
  pricesUnverified?: boolean;
  /** Funda Puan the member chose to use on the products (1 puan = 1 TL); 0 = no line */
  pointsRedeemed?: number;
  /** the "4 Al 3 Öde" discount on the products (lib/campaigns/four-for-three); 0 = no line */
  discount?: number;
}) {
  const amount = feeAmount(fee);
  const muted = (t: string) => <span className="text-[13px] text-taupe">{t}</span>;
  const feeValue =
    fee.status === "pickup"
      ? "₺0 · Mağazadan teslim"
      : fee.status === "ready"
        ? fee.state === "free"
          ? "Ücretsiz"
          : formatTL(fee.fee)
        : fee.status === "loading"
          ? muted("Hesaplanıyor…")
          : fee.status === "no_address"
            ? muted("Adres seçiminize göre hesaplanacaktır")
            : muted(fee.reason === "DELIVERY_FEE_NOT_SET" ? "Belirlenmedi" : "—");

  return (
    <div data-order-totals>
      <dl className={compact ? "space-y-2" : "space-y-3"}>
        <Row compact={compact} label="Ürün Toplamı" value={formatTL(subtotal)} />
        {/* the only discount today is "4 Al 3 Öde" (Kase Tatlıları) — a line appears only while a group of four is complete */}
        {discount > 0 && <Row compact={compact} label={FOUR_FOR_THREE_TEXT.totalsLabel} value={`− ${formatTL(discount)}`} />}
        <Row compact={compact} label="Teslimat Ücreti" value={feeValue} />
        {pointsRedeemed > 0 && <Row compact={compact} label="Funda Puan" value={`− ${formatTL(pointsRedeemed)}`} />}
      </dl>

      <div className={`${compact ? "my-3" : "my-4"} border-t border-sand-light`} />

      <div className="flex items-baseline justify-between">
        <span className={`font-sans ${compact ? "text-[14px]" : "text-[15px]"} font-semibold text-espresso`}>Toplam</span>
        <span className={`font-sans ${compact ? "text-[17px]" : "text-[19px]"} font-semibold text-burgundy`}>
          {amount === null ? muted(fee.status === "loading" ? "Hesaplanıyor…" : "—") : formatTL(roundMoney(subtotal - discount - pointsRedeemed + amount))}
        </span>
      </div>

      {pricesUnverified && (
        <p role="status" className="mt-3 font-sans text-[12px] leading-relaxed text-chocolate-light">
          Güncel ürün fiyatları şu an doğrulanamadı; tutar ödeme adımında kesinleşir.
        </p>
      )}
      {fee.status === "refused" && (
        <p role="alert" className="mt-3 font-sans text-[12.5px] leading-relaxed text-chocolate-light">
          {fee.message}
        </p>
      )}
    </div>
  );
}
