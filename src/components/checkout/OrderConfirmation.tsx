import Link from "next/link";
import { Container } from "@/components/shared/Container";
import { formatCartDate, formatTL } from "@/lib/cart-utils";
import type { OrderSummary } from "@/lib/order";
import { OrderCode } from "@/components/shared/OrderCode";

export function OrderConfirmation({ order }: { order: OrderSummary | null }) {
  if (!order) {
    return (
      <Container size="narrow" className="pt-28 pb-24 md:pt-32 text-center">
        <h1 className="font-serif text-[28px] md:text-[32px] font-semibold text-burgundy">
          Sipariş bilgisi bulunamadı.
        </h1>
        <p className="mx-auto mt-3 max-w-md font-sans text-[15px] leading-relaxed text-warm-brown">
          Bu sayfa yalnızca tamamlanmış bir siparişten sonra görüntülenebilir.
        </p>
        <Link
          href="/lezzetlerimiz"
          className="mt-7 inline-flex rounded-md bg-burgundy px-6 py-3 font-sans text-[14px] font-semibold text-cream-light hover:bg-chocolate-light"
        >
          Lezzetleri Keşfet
        </Link>
      </Container>
    );
  }

  const trackHref = `/siparis-takip?order=${encodeURIComponent(order.orderNumber)}`;

  return (
    <Container size="narrow" className="pt-24 pb-20 md:pt-28">
      <h1 className="font-serif text-[30px] md:text-[38px] font-semibold leading-[1.12] text-burgundy">
        Siparişiniz alındı.
      </h1>
      <p className="mt-3 max-w-lg font-sans text-[15px] leading-relaxed text-warm-brown">
        Teşekkür ederiz. Siparişinizi hazırlamaya başlamak için gerekli bilgiler tarafımıza ulaştı.
      </p>

      {/* the code first, large, with the way to follow the order right under it */}
      <div className="mt-8 rounded-xl border border-burgundy/20 bg-cream-light px-5 py-6 text-center md:px-8 md:py-7">
        <p className="font-sans text-[11.5px] font-semibold uppercase tracking-[0.16em] text-burgundy/75">Sipariş Kodunuz</p>
        <OrderCode code={order.orderNumber} className="mt-2 justify-center font-sans text-[28px] leading-none md:text-[32px]" />
        <p className="mx-auto mt-3 max-w-sm font-sans text-[13px] leading-relaxed text-warm-brown">
          Siparişinizi bu kodla takip edebilirsiniz; kodu not almanızı öneririz.
        </p>
        <Link
          href={trackHref}
          className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-md bg-burgundy px-7 font-sans text-[15px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light sm:w-auto"
        >
          Siparişimi Takip Et
        </Link>
      </div>

      <div className="mt-6 space-y-5 rounded-lg border border-sand-light bg-cream-light p-5 md:p-6">
        <Row
          label={order.deliveryType === "pickup" ? "Teslim Alma Zamanı" : "Teslimat Zamanı"}
          value={
            <span className="font-semibold text-espresso">
              {formatCartDate(order.deliveryDate)}
              {order.deliveryTimeSlot ? ` · ${order.deliveryTimeSlot}` : ""}
            </span>
          }
        />
        <Row
          label="Teslimat Yöntemi"
          value={
            order.deliveryType === "pickup"
              ? `Mağazadan Teslim${order.branchName ? ` · ${order.branchName}` : ""}`
              : `Adrese Teslim${order.branchName ? ` · ${order.branchName} şubesinden` : ""}`
          }
        />
        <div className="border-t border-sand-light pt-4">
          <Row label="Toplam" value={<span className="font-semibold text-burgundy">{formatTL(order.total)}</span>} />
        </div>
      </div>

      <div className="mt-7">
        <Link
          href="/lezzetlerimiz"
          className="inline-flex items-center font-sans text-[14px] font-semibold text-burgundy transition-colors hover:text-chocolate-light"
        >
          Alışverişe Dön
        </Link>
      </div>
    </Container>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <span className="font-sans text-[13px] font-semibold text-espresso">{label}</span>
      <span className="font-sans text-[14px] text-warm-brown">{value}</span>
    </div>
  );
}
