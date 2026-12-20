import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/shared/Container";
import { OrderStatusHero } from "@/components/account/OrderStatusHero";
import { getPublicOrder } from "@/lib/orders";
import { formatCartDate, formatTL } from "@/lib/cart-utils";
import { OrderCode } from "@/components/shared/OrderCode";

/** Look up by code — the form sends ?order=, the server reads it in any spelling. */
function TrackForm({ value }: { value?: string }) {
  return (
    <form method="get" action="/siparis-takip" className="mt-6 flex max-w-md gap-2">
      <label htmlFor="order-code" className="sr-only">
        Sipariş kodu
      </label>
      <input
        id="order-code"
        name="order"
        defaultValue={value ?? ""}
        placeholder="Sipariş kodu (ör. GOP-48291)"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        required
        className="h-11 min-w-0 flex-1 rounded-md border border-sand bg-cream-light px-3.5 font-sans text-[14px] uppercase text-espresso placeholder:normal-case placeholder:text-taupe/60 focus:border-burgundy focus:outline-none"
      />
      <button
        type="submit"
        className="h-11 shrink-0 rounded-md bg-burgundy px-5 font-sans text-[14px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light"
      >
        Sorgula
      </button>
    </form>
  );
}

export const metadata: Metadata = {
  title: "Sipariş Takibi",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ order?: string }> };

export default async function OrderTrackingPage({ searchParams }: Props) {
  const { order: orderNumber } = await searchParams;
  const summary = orderNumber ? await getPublicOrder(orderNumber).catch(() => null) : null;

  return (
    <Container size="narrow" className="pt-28 pb-24 md:pt-32">
      <h1 className="font-serif text-[28px] md:text-[32px] font-semibold leading-[1.12] text-burgundy">
        Sipariş Takibi
      </h1>

      {!summary ? (
        <>
          <p className="mt-3 max-w-md font-sans text-[15px] leading-relaxed text-warm-brown">
            {orderNumber
              ? "Bu sipariş koduna ait bir kayıt bulunamadı. Kodu kontrol edip tekrar deneyin."
              : "Sipariş durumunuzu görmek için sipariş kodunuzu girin."}
          </p>
          <TrackForm value={orderNumber} />
          <Link
            href="/lezzetlerimiz"
            className="mt-7 inline-flex font-sans text-[14px] font-semibold text-burgundy transition-colors hover:text-chocolate-light"
          >
            ← Alışverişe Dön
          </Link>
        </>
      ) : (
        <>
          <p className="mt-2 font-sans text-[14px] text-warm-brown">
            Sipariş Kodu: <OrderCode code={summary.orderNumber} />
          </p>

          <div className="mt-7 space-y-5 rounded-lg border border-sand-light bg-cream-light p-5 md:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className="font-sans text-[13px] font-semibold text-espresso">Teslimat</span>
              <span className="font-sans text-[14px] text-warm-brown">
                {formatCartDate(summary.deliveryDate)}
                {summary.deliveryTimeSlot ? ` · ${summary.deliveryTimeSlot}` : ""}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className="font-sans text-[13px] font-semibold text-espresso">
                {summary.deliveryType === "pickup" ? "Mağaza" : "Teslimat Türü"}
              </span>
              <span className="font-sans text-[14px] text-warm-brown">
                {summary.deliveryType === "pickup"
                  ? summary.branchName ?? "—"
                  : `Adrese Teslim${summary.branchName ? ` · ${summary.branchName}` : ""}`}
              </span>
            </div>
            <div className="border-t border-sand-light pt-4">
              <div className="flex items-baseline justify-between">
                <span className="font-sans text-[13px] font-semibold text-espresso">Toplam</span>
                <span className="font-sans text-[14px] font-semibold text-burgundy">
                  {formatTL(summary.total)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-8">
            <h2 className="font-serif text-[18px] font-medium text-burgundy">Sipariş Durumu</h2>
            <div className="mt-4 rounded-xl border border-sand-light bg-cream-light">
              <OrderStatusHero status={summary.status} deliveryType={summary.deliveryType} />
            </div>
          </div>

          <Link
            href="/lezzetlerimiz"
            className="mt-9 inline-flex font-sans text-[14px] font-semibold text-burgundy transition-colors hover:text-chocolate-light"
          >
            ← Alışverişe Dön
          </Link>
        </>
      )}
    </Container>
  );
}
