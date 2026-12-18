import Link from "next/link";
import type { ReactNode } from "react";
import type { StoredOrder } from "@/lib/orders";
import { getBranch } from "@/lib/branch";
import { orderStatusLabel } from "@/lib/order-status";
import { formatCartDate, formatTL } from "@/lib/cart-utils";
import { dayTime } from "@/lib/admin/format";
import { Badge, Panel } from "./ui";
import { OrderStatusActions } from "./OrderStatusActions";
import { PrintSlipButton } from "./PrintSlipButton";
import { PAYMENT_METHOD_LABEL } from "@/lib/order";

/**
 * One order as the branch prepares and hands it over: who ordered, who
 * receives it, every line with its size / weight, extras and notes, the
 * delivery, the invoice, the amounts and the status history. Two printable
 * slips (preparation, delivery) are rendered here too, hidden on screen.
 * Server-safe; the caller checked that this account may see the order.
 */

const PAYMENT_LABEL: Record<StoredOrder["paymentStatus"], string> = {
  pending: "Ödeme bekleniyor",
  paid: "Ödendi",
  failed: "Ödeme başarısız",
  refunded: "İade edildi",
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-neutral-500">{label}</dt>
      <dd className="mt-0.5 break-words text-[13.5px] text-neutral-900">{children}</dd>
    </div>
  );
}

function addressLines(o: StoredOrder): string[] {
  const a = o.address;
  if (!a) return [];
  const extra = [a.building && `Bina ${a.building}`, a.floor && `Kat ${a.floor}`, a.apartment && `Daire ${a.apartment}`].filter(Boolean).join(" · ");
  return [`${a.neighborhood}, ${a.district}`, a.addressLine, extra].filter(Boolean) as string[];
}

const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

function itemDetails(i: StoredOrder["items"][number]): string[] {
  return [
    i.extras && i.extras.length > 0 ? `Ek: ${i.extras.join(", ")}` : null,
    i.note ? `Not: ${i.note}` : null,
    i.cakeMessage ? `Pasta yazısı: “${i.cakeMessage}”` : null,
  ].filter(Boolean) as string[];
}

export function AdminOrderDetail({ order: o, backHref }: { order: StoredOrder; backHref: string }) {
  const branch = getBranch(o.branchId);
  const isDelivery = o.fulfillmentType === "delivery";
  const receiver = o.recipient ?? { fullName: o.customer.fullName, phone: o.customer.phone };
  const lines = addressLines(o);
  const units = o.items.reduce((n, i) => n + i.quantity, 0);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={backHref} className="text-[12.5px] font-semibold text-neutral-600 hover:text-neutral-900">
          ← Siparişler
        </Link>
        <div className="flex flex-wrap gap-2">
          <PrintSlipButton kind="hazirlik">Hazırlık Fişi</PrintSlipButton>
          <PrintSlipButton kind="teslimat">{isDelivery ? "Teslimat Fişi" : "Teslim Fişi"}</PrintSlipButton>
        </div>
      </div>

      {/* header */}
      <section className="mb-4 rounded-lg border border-neutral-200 bg-white px-4 py-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-[22px] font-semibold tabular-nums tracking-[0.01em] text-neutral-900">{o.orderNumber}</h1>
          <Badge strong>{orderStatusLabel(o.orderStatus)}</Badge>
          {o.isDemo && <Badge>Demo</Badge>}
          {o.recipient && <Badge strong>Başkasına gönderiliyor</Badge>}
        </div>
        <p className="mt-1.5 text-[13px] text-neutral-600">
          {branch?.name ?? "Şube yok"} · {isDelivery ? "Adrese teslim" : "Mağazadan teslim"} ·{" "}
          <span className="font-semibold text-neutral-900">
            {formatCartDate(o.deliveryDate)} · {o.deliverySlot}
          </span>{" "}
          · oluşturma {dayTime(o.createdAt)}
        </p>
        <div className="mt-3">
          <OrderStatusActions orderNumber={o.orderNumber} status={o.orderStatus} deliveryType={o.fulfillmentType} />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="space-y-4">
          <Panel title={`Ürünler (${units} adet)`}>
            <ul className="divide-y divide-neutral-100">
              {o.items.map((i, n) => (
                <li key={n} className="flex items-start justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-neutral-900">
                      <span className="tabular-nums">{i.quantity} ×</span> {i.productName}
                    </p>
                    {i.variantLabel && <p className="text-[13px] font-medium text-neutral-700">{i.variantLabel}</p>}
                    {itemDetails(i).map((t) => (
                      <p key={t} className="mt-0.5 text-[12.5px] text-neutral-700">
                        {t}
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

          {o.orderNote && (
            <Panel title="Sipariş Notu">
              <p className="whitespace-pre-line px-4 py-3 text-[13.5px] text-neutral-900">{o.orderNote}</p>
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
                <a href={telHref(o.customer.phone)} className="underline underline-offset-2">
                  {o.customer.phone}
                </a>
              </Field>
              <Field label="E-posta">{o.customer.email}</Field>
              <Field label="Hesap">{o.customerUserId ? "Üye" : "Misafir"}</Field>
            </dl>
          </Panel>

          <Panel title={o.recipient ? "Alıcı (teslim alacak kişi)" : "Alıcı"}>
            <dl className="grid gap-3 px-4 py-3">
              {o.recipient ? (
                <>
                  <Field label="Ad Soyad">{o.recipient.fullName}</Field>
                  <Field label="Telefon">
                    <a href={telHref(o.recipient.phone)} className="underline underline-offset-2">
                      {o.recipient.phone}
                    </a>
                  </Field>
                </>
              ) : (
                <p className="text-[13px] text-neutral-600">Siparişi veren kişi teslim alacak.</p>
              )}
              {o.giftNote && <Field label="Hediye kartı notu">“{o.giftNote}”</Field>}
              {o.deliveryNote && <Field label="Teslimat notu">{o.deliveryNote}</Field>}
            </dl>
          </Panel>

          <Panel title="Teslimat">
            <dl className="grid gap-3 px-4 py-3">
              <Field label="Tür">{isDelivery ? "Adrese teslim" : `Mağazadan teslim · ${branch?.shortName ?? "—"}`}</Field>
              <Field label="Gün ve saat">
                {formatCartDate(o.deliveryDate)} · {o.deliverySlot}
              </Field>
              {isDelivery && (
                <Field label="Adres">
                  {lines.length ? lines.map((l) => <span key={l} className="block">{l}</span>) : "—"}
                  {o.address?.note && <span className="mt-1 block text-neutral-600">Adres tarifi: {o.address.note}</span>}
                </Field>
              )}
            </dl>
          </Panel>

          <Panel title="Tutar">
            <dl className="grid gap-1.5 px-4 py-3 text-[13px]">
              <div className="flex justify-between"><dt className="text-neutral-600">Ara toplam</dt><dd className="tabular-nums">{formatTL(o.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-neutral-600">Teslimat</dt><dd className="tabular-nums">{formatTL(o.deliveryFee)}</dd></div>
              {o.discount > 0 && (
                <div className="flex justify-between"><dt className="text-neutral-600">İndirim</dt><dd className="tabular-nums">− {formatTL(o.discount)}</dd></div>
              )}
              <div className="mt-1 flex justify-between border-t border-neutral-200 pt-1.5 font-semibold"><dt>Toplam</dt><dd className="tabular-nums">{formatTL(o.total)}</dd></div>
              <div className="mt-1 flex justify-between gap-3 text-[12.5px]">
                <dt className="text-neutral-600">Ödeme yöntemi</dt>
                <dd className="text-right font-medium">{o.paymentMethod ? PAYMENT_METHOD_LABEL[o.paymentMethod] : <span className="font-normal text-neutral-500">Kayıtlı değil</span>}</dd>
              </div>
              <p className="text-[12px] text-neutral-500">{PAYMENT_LABEL[o.paymentStatus]}</p>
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
                </>
              ) : (
                <p className="text-[13px] text-neutral-600">Bireysel · sipariş verenin adına</p>
              )}
            </dl>
          </Panel>
        </div>
      </div>

      {/* printable slips — hidden on screen, see globals.css @media print */}
      <PreparationSlip order={o} />
      <DeliverySlip order={o} lines={lines} receiver={receiver} />
    </>
  );
}

function SlipHead({ o, title }: { o: StoredOrder; title: string }) {
  const branch = getBranch(o.branchId);
  return (
    <>
      <p className="fnd-slip-brand">FUNDA 1959 · {branch?.name.replace("Funda 1959 ", "") ?? ""}</p>
      <p className="fnd-slip-title">{title}</p>
      <p className="fnd-slip-code">{o.orderNumber}</p>
      <p className="fnd-slip-when">
        {o.fulfillmentType === "delivery" ? "ADRESE TESLİM" : "MAĞAZADAN TESLİM"} · {formatCartDate(o.deliveryDate)} · {o.deliverySlot}
      </p>
    </>
  );
}

function PreparationSlip({ order: o }: { order: StoredOrder }) {
  return (
    <div className="fnd-slip" data-slip-kind="hazirlik" aria-hidden>
      <SlipHead o={o} title="HAZIRLIK FİŞİ" />
      <ol className="fnd-slip-items">
        {o.items.map((i, n) => (
          <li key={n}>
            <p className="fnd-slip-item">
              <b>{i.quantity} ×</b> {i.productName}
              {i.variantLabel ? ` — ${i.variantLabel}` : ""}
            </p>
            {itemDetails(i).map((t) => (
              <p key={t} className="fnd-slip-sub">
                {t}
              </p>
            ))}
          </li>
        ))}
      </ol>
      {o.orderNote && <p className="fnd-slip-note">Sipariş notu: {o.orderNote}</p>}
      {o.giftNote && <p className="fnd-slip-note">Hediye kartı: “{o.giftNote}”</p>}
      <p className="fnd-slip-foot">Hazırlayan: ____________ · Kontrol: ____________</p>
    </div>
  );
}

function DeliverySlip({
  order: o,
  lines,
  receiver,
}: {
  order: StoredOrder;
  lines: string[];
  receiver: { fullName: string; phone: string };
}) {
  const units = o.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <div className="fnd-slip" data-slip-kind="teslimat" aria-hidden>
      <SlipHead o={o} title={o.fulfillmentType === "delivery" ? "TESLİMAT FİŞİ" : "TESLİM FİŞİ"} />
      <p className="fnd-slip-label">Teslim alacak</p>
      <p className="fnd-slip-big">{receiver.fullName}</p>
      <p className="fnd-slip-big">{receiver.phone}</p>
      {o.recipient && (
        <p className="fnd-slip-sub">
          Sipariş veren: {o.customer.fullName} · {o.customer.phone}
        </p>
      )}
      {o.fulfillmentType === "delivery" && (
        <>
          <p className="fnd-slip-label">Adres</p>
          {lines.map((l) => (
            <p key={l} className="fnd-slip-item">
              {l}
            </p>
          ))}
          {o.address?.note && <p className="fnd-slip-sub">Adres tarifi: {o.address.note}</p>}
        </>
      )}
      {o.deliveryNote && <p className="fnd-slip-note">Teslimat notu: {o.deliveryNote}</p>}
      <p className="fnd-slip-label">Paket</p>
      <p className="fnd-slip-item">
        {o.items.length} kalem · {units} adet · Toplam {formatTL(o.total)}
        {o.paymentMethod ? ` · ${PAYMENT_METHOD_LABEL[o.paymentMethod]}` : ""}
        {o.paymentStatus !== "paid" ? " · ödeme: bekleniyor" : ""}
      </p>
      <p className="fnd-slip-foot">Teslim eden: ____________ · Teslim alan imza: ____________</p>
    </div>
  );
}
