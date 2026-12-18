import Image from "next/image";
import Link from "next/link";
import type { AccountOrder } from "@/lib/account-service";
import { formatCartDate, formatTL } from "@/lib/cart-utils";
import { ACTIVE_STATUSES } from "@/lib/order-status";
import { StatusBadge } from "./StatusBadge";
import { OrderCode } from "@/components/shared/OrderCode";

/**
 * Hesabım › Siparişlerim — the member's own orders, newest first (the server
 * reads them that way): those still in progress first, then the past ones.
 * Each row is compact: code, date, status, small product photos, how many
 * items, the total, delivery or pickup, and the way into the detail.
 */
export function OrdersList({ orders }: { orders: AccountOrder[] }) {
  if (orders.length === 0) {
    return (
      <div className="rounded-lg border border-sand-light px-6 py-10 text-center md:py-14">
        <span aria-hidden className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-burgundy/[0.06] text-burgundy">
          <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
            <path d="M3 6h18" />
            <path d="M16 10a4 4 0 0 1-8 0" />
          </svg>
        </span>
        <p className="mt-4 font-serif text-[19px] font-semibold text-burgundy">Henüz siparişiniz yok</p>
        <p className="mx-auto mt-2 max-w-sm font-sans text-[14px] leading-relaxed text-warm-brown">
          Verdiğiniz siparişler burada, durumları ve ayrıntılarıyla birlikte görünür.
        </p>
        <Link
          href="/lezzetlerimiz"
          className="mt-6 inline-flex rounded-md bg-burgundy px-5 py-2.5 font-sans text-[13.5px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light"
        >
          Alışverişe Başla
        </Link>
      </div>
    );
  }

  const active = orders.filter((o) => ACTIVE_STATUSES.includes(o.status));
  const past = orders.filter((o) => !ACTIVE_STATUSES.includes(o.status));

  return (
    <div className="space-y-9">
      {active.length > 0 && <Group title="Devam Eden Siparişler" orders={active} />}
      {past.length > 0 && <Group title="Geçmiş Siparişler" orders={past} muted />}
    </div>
  );
}

function Group({ title, orders, muted = false }: { title: string; orders: AccountOrder[]; muted?: boolean }) {
  return (
    <section aria-label={title}>
      <h2 className="flex items-baseline gap-2 font-sans text-[12px] font-semibold uppercase tracking-[0.12em] text-burgundy/70">
        {title}
        <span className="font-medium tracking-normal text-taupe">{orders.length}</span>
      </h2>
      <ul className="mt-3 space-y-3">
        {orders.map((o) => (
          <OrderRow key={o.orderNumber} order={o} muted={muted} />
        ))}
      </ul>
    </section>
  );
}

const THUMBS = 4;

function OrderRow({ order: o, muted }: { order: AccountOrder; muted: boolean }) {
  const count = o.items.reduce((n, i) => n + i.quantity, 0);
  const href = `/hesabim/siparislerim/${encodeURIComponent(o.orderNumber)}`;
  const extra = o.items.length - THUMBS;
  return (
    <li className={`rounded-lg border p-4 ${muted ? "border-sand-light" : "border-burgundy/20 bg-burgundy/[0.015]"}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
        <div className="min-w-0">
          <p className="font-sans text-[14.5px]">
            <OrderCode code={o.orderNumber} />
          </p>
          <p className="mt-0.5 font-sans text-[12.5px] text-taupe">
            {formatCartDate(o.createdAt)} · {o.deliveryType === "pickup" ? "Mağazadan Teslim" : "Adrese Teslim"}
          </p>
        </div>
        <StatusBadge status={o.status} />
      </div>

      <div className="mt-3 flex items-center gap-2">
        <ul className="flex min-w-0 items-center gap-1.5" aria-label="Ürünler">
          {o.items.slice(0, THUMBS).map((i, k) => (
            <li
              key={k}
              title={i.productName}
              className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-sand-light bg-cream"
            >
              {i.image ? (
                <Image src={i.image} alt={i.productName} fill sizes="40px" className="object-cover" />
              ) : (
                <span aria-label={i.productName} className="flex h-full items-center justify-center font-serif text-[15px] text-burgundy/40">
                  {i.productName.charAt(0)}
                </span>
              )}
            </li>
          ))}
          {extra > 0 && (
            <li className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-sand-light font-sans text-[12px] font-semibold text-warm-brown">
              +{extra}
            </li>
          )}
        </ul>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-sand-light/70 pt-3">
        <p className="font-sans text-[13px] text-warm-brown">
          {count} ürün · <span className="font-semibold text-burgundy">{formatTL(o.total)}</span>
        </p>
        <Link
          href={href}
          className="inline-flex min-h-9 items-center rounded-md border border-burgundy/30 px-3.5 font-sans text-[13px] font-semibold text-burgundy transition-colors hover:border-burgundy hover:bg-burgundy/[0.04]"
        >
          Sipariş Detayı
        </Link>
      </div>
    </li>
  );
}
