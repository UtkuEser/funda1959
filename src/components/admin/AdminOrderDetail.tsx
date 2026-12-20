import Link from "next/link";
import type { ReactNode } from "react";
import type { StoredOrder } from "@/lib/orders";
import { getBranch } from "@/lib/branch";
import { orderStatusLabel, type OrderFlow } from "@/lib/order-status";
import { formatCartDate, formatTL } from "@/lib/cart-utils";
import { dayTime } from "@/lib/admin/format";
import {
  addressLines,
  addressText,
  itemDetails,
  mapsHref,
  paymentMethodText,
  paymentStatusText,
  receiverOf,
  telHref,
} from "@/lib/admin/order-view";
import { Badge, Panel } from "./ui";
import { OrderStatusActions } from "./OrderStatusActions";
import { PrintSlipButton } from "./PrintSlipButton";
import { CopyButton } from "./CopyButton";
import { DeliverySlip, PreparationSlip } from "./OrderSlips";

/**
 * One order as the branch prepares and hands it over: the delivery first
 * (day, time, address with call / copy / map), then every line with its
 * size, extras, cake writing and card message, the notes, the people, the
 * money and the history. The two 57 mm slips are on the page too, hidden on
 * screen. Server-safe; the caller checked that this account may see it.
 */

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-neutral-500">{label}</dt>
      <dd className="mt-0.5 break-words text-[13.5px] text-neutral-900">{children}</dd>
    </div>
  );
}

const actionClass =
  "inline-flex min-h-[32px] items-center rounded-md border border-neutral-300 bg-white px-2.5 text-[12px] font-semibold text-neutral-900 hover:border-neutral-500";

function Phone({ phone }: { phone: string }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <a href={telHref(phone)} className="font-semibold tabular-nums underline underline-offset-2">
        {phone}
      </a>
      <a href={telHref(phone)} className={actionClass}>
        Ara
      </a>
    </span>
  );
}

export function AdminOrderDetail({
  order: o,
  backHref,
  flow = "short",
}: {
  order: StoredOrder;
  backHref: string;
  /** "legacy" until migration 0026 (orderFlowV2Supported) */
  flow?: OrderFlow;
}) {
  const branch = getBranch(o.branchId);
  const isDelivery = o.fulfillmentType === "delivery";
  const receiver = receiverOf(o);
  const lines = addressLines(o);
  const maps = isDelivery ? mapsHref(o) : null;
  const units = o.items.reduce((n, i) => n + i.quantity, 0);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="-ml-2 inline-flex min-h-[44px] items-center gap-2 rounded-md px-2 font-sans text-[18px] font-semibold text-neutral-800 hover:bg-neutral-100 hover:text-neutral-950"
        >
          <span aria-hidden className="text-[22px] leading-none">←</span>
          Siparişler
        </Link>
        <div className="flex flex-wrap gap-2">
          <PrintSlipButton kind="hazirlik">Hazırlık Fişi</PrintSlipButton>
          <PrintSlipButton kind="teslimat">Teslimat Fişi</PrintSlipButton>
        </div>
      </div>

      {/* header: code, status, when, next step */}
      <section className="mb-4 rounded-lg border border-neutral-200 bg-white px-4 py-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="font-sans! text-[24px] font-semibold tabular-nums tracking-[0.01em] text-neutral-900">{o.orderNumber}</h1>
          <CopyButton text={o.orderNumber} label="Kodu kopyala" />
          <Badge strong>{orderStatusLabel(o.orderStatus)}</Badge>
          {o.isDemo && <Badge>Demo</Badge>}
          {o.recipient && <Badge strong>Başkasına gönderiliyor</Badge>}
        </div>
        <p className="mt-2 text-[15px] font-semibold text-neutral-900">
          {formatCartDate(o.deliveryDate)} · {o.deliverySlot}
        </p>
        <p className="mt-0.5 text-[13px] text-neutral-600">
          {branch?.name ?? "Şube yok"} · {isDelivery ? "Adrese teslim" : "Mağazadan teslim"} · oluşturma {dayTime(o.createdAt)}
        </p>
        <div className="mt-3">
          <OrderStatusActions orderNumber={o.orderNumber} status={o.orderStatus} deliveryType={o.fulfillmentType} flow={flow} />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="space-y-4">
          {/* delivery first: where and to whom */}
          <Panel title={isDelivery ? "Teslimat Adresi" : "Mağazadan Teslim"}>
            <div className="space-y-3 px-4 py-3">
              {isDelivery ? (
                <>
                  <div className="text-[14px] leading-relaxed text-neutral-900">
                    {lines.length ? (
                      lines.map((l, n) => (
                        <p key={n} className={n === 0 ? "font-semibold" : ""}>
                          {l}
                        </p>
                      ))
                    ) : (
                      <p className="text-neutral-500">Adres kayıtlı değil.</p>
                    )}
                    {o.address?.note && <p className="mt-1 text-neutral-700">Adres tarifi: {o.address.note}</p>}
                  </div>
                  {lines.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      <CopyButton text={addressText(o)} label="Adresi kopyala" />
                      {maps && (
                        <a href={maps} target="_blank" rel="noopener noreferrer" className={actionClass}>
                          Google Haritalar&apos;da aç
                        </a>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-[13.5px] text-neutral-900">{branch ? `${branch.name} · ${branch.address}` : "—"}</p>
              )}
              <dl className="grid gap-3 border-t border-neutral-100 pt-3 sm:grid-cols-2">
                <Field label={o.recipient ? "Alıcı" : "Teslim alacak"}>
                  <span className="block font-semibold">{receiver.fullName}</span>
                  <Phone phone={receiver.phone} />
                </Field>
                {o.deliveryNote && <Field label="Teslimat notu">{o.deliveryNote}</Field>}
              </dl>
            </div>
          </Panel>

          <Panel title={`Ürünler · ${o.items.length} kalem · ${units} adet`}>
            <ul className="divide-y divide-neutral-100">
              {o.items.map((i, n) => (
                <li key={n} className="flex items-start justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-semibold text-neutral-900">
                      <span className="tabular-nums">{i.quantity} ×</span> {i.productName}
                    </p>
                    {i.variantLabel && <p className="text-[13px] font-semibold text-neutral-800">{i.variantLabel}</p>}
                    {itemDetails(i).map((d) => (
                      <p key={d.label} className="mt-0.5 whitespace-pre-line break-words text-[13px] text-neutral-800">
                        <span className="font-semibold">{d.label}:</span> {d.text}
                      </p>
                    ))}
                  </div>
                  <div className="shrink-0 text-right text-[12.5px] tabular-nums text-neutral-600">
                    <p>{formatTL(i.unitPrice)}</p>
                    <p className="font-semibold text-neutral-900">{formatTL(i.lineTotal)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>

          {(o.orderNote || o.giftNote) && (
            <Panel title="Notlar">
              <dl className="grid gap-3 px-4 py-3">
                {o.giftNote && <Field label="Hediye notu">“{o.giftNote}”</Field>}
                {o.orderNote && (
                  <Field label="Sipariş notu">
                    <span className="whitespace-pre-line">{o.orderNote}</span>
                  </Field>
                )}
              </dl>
            </Panel>
          )}

          <Panel title="Durum Geçmişi">
            {o.statusHistory.length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-neutral-500">Henüz durum değişikliği yok.</p>
            ) : (
              <ol className="divide-y divide-neutral-100">
                {o.statusHistory.map((e, n) => (
                  <li key={n} className="flex flex-wrap justify-between gap-2 px-4 py-2.5 text-[13px]">
                    <span>
                      {orderStatusLabel(e.fromStatus)} → <span className="font-semibold">{orderStatusLabel(e.toStatus)}</span>
                      {e.reason && <span className="text-neutral-600"> · Gerekçe: {e.reason}</span>}
                    </span>
                    <span className="text-neutral-500">
                      {e.actorName} · {dayTime(e.at)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="Sipariş Veren">
            <dl className="grid gap-3 px-4 py-3">
              <Field label="Ad Soyad">{o.customer.fullName}</Field>
              <Field label="Telefon">
                <Phone phone={o.customer.phone} />
              </Field>
              <Field label="E-posta">{o.customer.email}</Field>
              <Field label="Hesap">{o.customerUserId ? "Üye" : "Misafir"}</Field>
            </dl>
          </Panel>

          <Panel title="Ödeme">
            <dl className="grid gap-1.5 px-4 py-3 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-neutral-600">Yöntem</dt>
                <dd className="text-right font-medium">{paymentMethodText(o)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-neutral-600">Durum</dt>
                <dd className="text-right font-semibold">{paymentStatusText(o)}</dd>
              </div>
              <div className="mt-1.5 flex justify-between border-t border-neutral-100 pt-1.5"><dt className="text-neutral-600">Ürünler</dt><dd className="tabular-nums">{formatTL(o.subtotal)}</dd></div>
              {o.discount > 0 && (
                <div className="flex justify-between"><dt className="text-neutral-600">İndirim</dt><dd className="tabular-nums">− {formatTL(o.discount)}</dd></div>
              )}
              <div className="flex justify-between"><dt className="text-neutral-600">Teslimat ücreti</dt><dd className="tabular-nums">{formatTL(o.deliveryFee)}</dd></div>
              <div className="mt-1 flex justify-between border-t border-neutral-200 pt-1.5 font-semibold"><dt>Toplam</dt><dd className="tabular-nums">{formatTL(o.total)}</dd></div>
            </dl>
          </Panel>

          <Panel title="Fatura">
            <dl className="grid gap-3 px-4 py-3">
              {o.invoice?.type === "corporate" ? (
                <>
                  <Field label="Tür">Kurumsal</Field>
                  <Field label="Unvan">{o.invoice.companyName}</Field>
                  <Field label="Vergi dairesi / no">
                    {o.invoice.taxOffice} · {o.invoice.taxNumber}
                  </Field>
                  {o.invoice.address && <Field label="Fatura adresi">{o.invoice.address}</Field>}
                  <Field label="E-posta">{o.customer.email}</Field>
                </>
              ) : (
                <p className="text-[13px] text-neutral-600">Bireysel · sipariş verenin adına</p>
              )}
            </dl>
          </Panel>
        </div>
      </div>

      {/* 57 mm slips — hidden on screen, see globals.css @media print */}
      <PreparationSlip order={o} />
      <DeliverySlip order={o} />
    </>
  );
}
