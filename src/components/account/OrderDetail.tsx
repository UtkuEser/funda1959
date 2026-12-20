import Image from "next/image";
import Link from "next/link";
import type { AccountOrder } from "@/lib/account-service";
import { formatCartDate, formatTL } from "@/lib/cart-utils";
import { StatusBadge } from "./StatusBadge";
import { OrderTimeline } from "./OrderTimeline";
import { ReorderButton } from "./ReorderButton";
import { OrderCode } from "@/components/shared/OrderCode";
import { PAYMENT_METHOD_LABEL, type PaymentStatus } from "@/lib/order";
import { currentExtras } from "@/lib/birthday-card";

const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: "Ödeme bekleniyor",
  paid: "Ödendi",
  failed: "Ödeme alınamadı",
  refunded: "İade edildi",
};

const placedText = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="border-t border-sand-light pt-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-serif text-[17px] font-semibold text-burgundy">{title}</h2>
        {aside}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-0.5">
      <dt className={`font-sans text-[13.5px] ${strong ? "font-semibold text-espresso" : "text-warm-brown"}`}>{label}</dt>
      <dd className={`min-w-0 text-right font-sans text-[13.5px] ${strong ? "font-semibold text-burgundy" : "text-espresso"}`}>{value}</dd>
    </div>
  );
}

/**
 * One of the member's own orders, as it was placed: the prices and products
 * stored with the order (never today's), its real progress, delivery, payment
 * and invoice. Anything the order doesn't hold is left out, never guessed.
 */
export function OrderDetail({ order }: { order: AccountOrder }) {
  const { address } = order;
  const addressExtra = [
    address?.building && `No ${address.building}`,
    address?.floor && `Kat ${address.floor}`,
    address?.apartment && `Daire ${address.apartment}`,
  ].filter(Boolean);
  const pickup = order.deliveryType === "pickup";
  const invoice = order.invoice;

  return (
    <div>
      <Link href="/hesabim/siparislerim" className="font-sans text-[13px] font-semibold text-burgundy hover:text-chocolate-light">
        ← Siparişlerim
      </Link>

      {/* A — order */}
      <div className="mt-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <p className="font-sans text-[18px]">
            <OrderCode code={order.orderNumber} />
          </p>
          <dl className="mt-1 space-y-0.5 font-sans text-[13px] text-warm-brown">
            <div>
              <dt className="inline">Sipariş tarihi: </dt>
              <dd className="inline tabular-nums text-espresso">{placedText(order.placedAt)}</dd>
            </div>
            {order.branchName && (
              <div>
                <dt className="inline">Hazırlayan şube: </dt>
                <dd className="inline text-espresso">{order.branchName}</dd>
              </div>
            )}
          </dl>
        </div>
        <StatusBadge status={order.status} />
      </div>

      <div className="mt-6 space-y-6">
        {/* B — progress */}
        <Section title="Sipariş Durumu">
          <OrderTimeline status={order.status} deliveryType={order.deliveryType} placedAt={order.placedAt} events={order.statusEvents} />
          {order.status === "cancelled" && order.cancelReason && (
            <p className="mt-3 font-sans text-[13.5px] leading-relaxed text-warm-brown">
              <span className="font-semibold text-espresso">İptal gerekçesi:</span> {order.cancelReason}
            </p>
          )}
        </Section>

        {/* C — products */}
        <Section
          title="Sipariş Edilen Ürünler"
          aside={<span className="font-sans text-[12.5px] text-taupe">{order.items.reduce((n, i) => n + i.quantity, 0)} ürün</span>}
        >
          <ul className="divide-y divide-sand-light">
            {order.items.map((item, i) => {
              const unit = item.unitPrice ?? (item.quantity > 0 ? item.lineTotal / item.quantity : null);
              return (
                <li key={i} className="flex gap-3 py-3">
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md border border-sand-light bg-cream">
                    {item.image ? (
                      <Image src={item.image} alt={item.productName} fill sizes="56px" className="object-cover" />
                    ) : (
                      <span aria-hidden className="flex h-full items-center justify-center font-serif text-[18px] text-burgundy/35">
                        {item.productName.charAt(0)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 break-words font-sans text-[14px] font-medium leading-snug text-espresso">{item.productName}</p>
                      <span className="shrink-0 font-sans text-[14px] font-semibold tabular-nums text-burgundy">{formatTL(item.lineTotal)}</span>
                    </div>
                    {item.variantLabel && <p className="font-sans text-[12.5px] text-warm-brown">{item.variantLabel}</p>}
                    <p className="mt-0.5 font-sans text-[12.5px] tabular-nums text-taupe">
                      {item.quantity} adet{unit !== null ? ` × ${formatTL(unit)}` : ""}
                    </p>
                    {item.cakeMessage && (
                      <p className="mt-0.5 break-words font-sans text-[12.5px] text-warm-brown">Pasta yazısı: &ldquo;{item.cakeMessage}&rdquo;</p>
                    )}
                    {item.extras && item.extras.length > 0 && (
                      <p className="font-sans text-[12.5px] text-warm-brown">Ek seçenekler: {currentExtras(item.extras).join(", ")}</p>
                    )}
                    {item.note && <p className="break-words font-sans text-[12.5px] text-taupe">Ürün notu: {item.note}</p>}
                    {item.cardMessage && (
                      <p className="whitespace-pre-line break-words font-sans text-[12.5px] text-warm-brown">
                        Kart mesajı: &ldquo;{item.cardMessage}&rdquo;
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <ReorderButton orderNumber={order.orderNumber} />
        </Section>

        {/* D — delivery */}
        <Section title="Teslimat Bilgileri">
          <dl className="space-y-1">
            <Row label="Teslimat yöntemi" value={pickup ? "Mağazadan Teslim" : "Adrese Teslim"} />
            <Row label="Tarih" value={formatCartDate(order.deliveryDate)} />
            {order.deliveryTimeSlot && <Row label="Saat aralığı" value={<span className="tabular-nums">{order.deliveryTimeSlot}</span>} />}
            {pickup && order.branchName && <Row label="Mağaza" value={order.branchName} />}
          </dl>
          {!pickup && address && (
            <div className="mt-3 rounded-md bg-cream px-3 py-2.5 font-sans text-[13.5px] leading-relaxed text-warm-brown">
              <p className="font-medium text-espresso">
                {address.neighborhood}, {address.district}
              </p>
              <p className="break-words">{address.addressLine}</p>
              {addressExtra.length > 0 && <p>{addressExtra.join(" · ")}</p>}
              {address.note && <p className="break-words text-taupe">Adres tarifi: {address.note}</p>}
            </div>
          )}
          <dl className="mt-3 space-y-1">
            {order.recipient ? (
              <>
                <Row label="Alıcı" value={order.recipient.fullName} />
                <Row label="Alıcı telefonu" value={<span className="tabular-nums">{order.recipient.phone}</span>} />
              </>
            ) : (
              <Row label="Alıcı" value="Siparişi veren (siz)" />
            )}
          </dl>
          {order.recipient?.giftNote && (
            <p className="mt-2 break-words font-sans text-[13.5px] text-warm-brown">Hediye notu: &ldquo;{order.recipient.giftNote}&rdquo;</p>
          )}
          {order.recipient?.deliveryNote && (
            <p className="mt-1 break-words font-sans text-[13.5px] text-warm-brown">Teslimat notu: {order.recipient.deliveryNote}</p>
          )}
          {order.orderNote && <p className="mt-1 break-words font-sans text-[13.5px] text-warm-brown">Sipariş notu: {order.orderNote}</p>}
        </Section>

        {/* E — payment and invoice */}
        <Section title="Ödeme ve Fatura">
          <dl className="space-y-1">
            {order.paymentMethod && <Row label="Ödeme yöntemi" value={PAYMENT_METHOD_LABEL[order.paymentMethod]} />}
            {order.paymentStatus && <Row label="Ödeme durumu" value={PAYMENT_STATUS_LABEL[order.paymentStatus]} />}
          </dl>
          <dl className="mt-3 space-y-1 rounded-md border border-sand-light px-3 py-2.5">
            <Row label="Ara toplam" value={formatTL(order.subtotal)} />
            <Row label="Teslimat ücreti" value={order.deliveryFee > 0 ? formatTL(order.deliveryFee) : pickup ? "—" : "Ücretsiz"} />
            {order.discount > 0 && <Row label="İndirim" value={`− ${formatTL(order.discount)}`} />}
            {order.pointsRedeemed ? <Row label="Kullanılan Funda Puan" value={`− ${formatTL(order.pointsRedeemed)}`} /> : null}
            <div className="mt-1 border-t border-sand-light pt-1.5">
              <Row label="Genel toplam" value={formatTL(order.total)} strong />
            </div>
          </dl>
          {invoice?.type === "corporate" && (
            <div className="mt-3 font-sans text-[13.5px] leading-relaxed text-warm-brown">
              <p className="font-medium text-espresso">Kurumsal fatura</p>
              <p className="break-words">{invoice.companyName}</p>
              <p className="tabular-nums">
                {invoice.taxOffice} V.D. · {invoice.taxNumber}
              </p>
              {invoice.address && <p className="break-words">{invoice.address}</p>}
            </div>
          )}
          {invoice?.type === "individual" && <p className="mt-3 font-sans text-[13.5px] text-warm-brown">Bireysel fatura (sipariş verenin adına)</p>}
        </Section>
      </div>
    </div>
  );
}
