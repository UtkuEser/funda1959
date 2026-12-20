import type { StoredOrder } from "@/lib/orders";
import { getBranch } from "@/lib/branch";
import { formatCartDate, formatTL } from "@/lib/cart-utils";
import { dayTime } from "@/lib/admin/format";
import {
  addressLines,
  branchShortName,
  itemDetails,
  paymentMethodText,
  paymentStatusText,
  receiverOf,
} from "@/lib/admin/order-view";

/**
 * The two 57 mm thermal slips of an order (2026-12): black on white, no grey,
 * the original FUNDA 1959 logo in one-bit black (public/logo/funda_logo_thermal.png,
 * made from funda_logo_transparent.png, same proportions). Hidden on screen;
 * PrintSlipButton sets html[data-print-slip] and the print stylesheet
 * (globals.css) shows only the chosen slip. Text wraps; the slip is as long
 * as its content. Neither slip is a receipt or an invoice.
 *
 * Hazırlık: what the kitchen needs — no address, phone or money.
 * Teslimat: who receives it, where, the products and the money as recorded;
 * a pickup order shows no address and no courier line.
 */

function Logo() {
  return (
    // a plain <img>: it loads with the page (eager), so it is there when the print dialog opens
    // eslint-disable-next-line @next/next/no-img-element
    <img className="fnd-slip-logo" src="/logo/funda_logo_thermal.png" alt="FUNDA 1959" width={768} height={261} loading="eager" />
  );
}

function When({ o }: { o: StoredOrder }) {
  return (
    <>
      <p className="fnd-slip-row">
        <span>Sipariş</span>
        <span>{dayTime(o.createdAt)}</span>
      </p>
      <p className="fnd-slip-when">
        {o.fulfillmentType === "delivery" ? "ADRESE TESLİM" : "MAĞAZADAN TESLİM"}
        <br />
        {formatCartDate(o.deliveryDate)}
        <br />
        <span className="fnd-slip-nowrap">{o.deliverySlot}</span>
      </p>
    </>
  );
}

export function PreparationSlip({ order: o }: { order: StoredOrder }) {
  const units = o.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <div className="fnd-slip" data-slip-kind="hazirlik" aria-hidden>
      <Logo />
      <p className="fnd-slip-title">HAZIRLIK FİŞİ</p>
      <p className="fnd-slip-center">Şube: {branchShortName(o.branchId)}</p>
      <p className="fnd-slip-code">{o.orderNumber}</p>
      <When o={o} />

      <p className="fnd-slip-label">
        Ürünler · {o.items.length} kalem · {units} adet
      </p>
      <ol className="fnd-slip-items">
        {o.items.map((i, n) => (
          <li key={n}>
            <p className="fnd-slip-item">
              <b>{i.quantity} ×</b> {i.productName}
            </p>
            {i.variantLabel && <p className="fnd-slip-sub fnd-slip-strong">{i.variantLabel}</p>}
            {itemDetails(i).map((d) => (
              <p key={d.label} className="fnd-slip-sub">
                <b>{d.label}:</b> {d.text}
              </p>
            ))}
          </li>
        ))}
      </ol>
      {o.giftNote && (
        <p className="fnd-slip-note">
          <b>Hediye notu:</b> “{o.giftNote}”
        </p>
      )}
      {o.orderNote && (
        <p className="fnd-slip-note">
          <b>Sipariş notu:</b> {o.orderNote}
        </p>
      )}
      <p className="fnd-slip-sign">Hazırlayan: ______________</p>
      <p className="fnd-slip-sign">Kontrol: ______________</p>
    </div>
  );
}

export function DeliverySlip({ order: o }: { order: StoredOrder }) {
  const branch = getBranch(o.branchId);
  const isDelivery = o.fulfillmentType === "delivery";
  const receiver = receiverOf(o);
  const lines = addressLines(o);
  // what the recorded figures leave over is the Funda Puan used (total = products − discount − points + fee)
  const points = Math.round((o.subtotal - o.discount + o.deliveryFee - o.total) * 100) / 100;
  return (
    <div className="fnd-slip" data-slip-kind="teslimat" aria-hidden>
      <Logo />
      <p className="fnd-slip-title">TESLİMAT FİŞİ</p>
      {branch && (
        <>
          <p className="fnd-slip-center fnd-slip-strong">{branch.name}</p>
          {branch.phone && <p className="fnd-slip-center">Tel: {branch.phone}</p>}
        </>
      )}
      <p className="fnd-slip-code">{o.orderNumber}</p>
      <When o={o} />

      <p className="fnd-slip-label">{isDelivery ? "Alıcı" : "Teslim alacak"}</p>
      <p className="fnd-slip-big">{receiver.fullName}</p>
      <p className="fnd-slip-big">{receiver.phone}</p>
      {o.recipient && (
        <p className="fnd-slip-sub">
          Sipariş veren: {o.customer.fullName} · {o.customer.phone}
        </p>
      )}

      {isDelivery && (
        <>
          <p className="fnd-slip-label">Adres</p>
          {lines.map((l, n) => (
            <p key={n} className={n === 0 ? "fnd-slip-item fnd-slip-strong" : "fnd-slip-item"}>
              {l}
            </p>
          ))}
          {o.address?.note && (
            <p className="fnd-slip-sub">
              <b>Adres tarifi:</b> {o.address.note}
            </p>
          )}
        </>
      )}
      {o.deliveryNote && (
        <p className="fnd-slip-note">
          <b>Teslimat notu:</b> {o.deliveryNote}
        </p>
      )}

      <p className="fnd-slip-label">Ürünler</p>
      <ol className="fnd-slip-items">
        {o.items.map((i, n) => (
          <li key={n}>
            <p className="fnd-slip-item">
              <b>{i.quantity} ×</b> {i.productName}
              {i.variantLabel ? ` · ${i.variantLabel}` : ""}
            </p>
          </li>
        ))}
      </ol>

      <p className="fnd-slip-label">Ödeme</p>
      <p className="fnd-slip-row">
        <span>Yöntem</span>
        <span>{paymentMethodText(o)}</span>
      </p>
      <p className="fnd-slip-row fnd-slip-strong">
        <span>Durum</span>
        <span>{paymentStatusText(o)}</span>
      </p>
      <p className="fnd-slip-row">
        <span>Ürünler</span>
        <span>{formatTL(o.subtotal)}</span>
      </p>
      {o.discount > 0 && (
        <p className="fnd-slip-row">
          <span>İndirim</span>
          <span>− {formatTL(o.discount)}</span>
        </p>
      )}
      {points > 0 && (
        <p className="fnd-slip-row">
          <span>Funda Puan</span>
          <span>− {formatTL(points)}</span>
        </p>
      )}
      <p className="fnd-slip-row">
        <span>{isDelivery ? "Teslimat ücreti" : "Mağazadan teslim"}</span>
        <span>{formatTL(o.deliveryFee)}</span>
      </p>
      <p className="fnd-slip-row fnd-slip-total">
        <span>Genel toplam</span>
        <span>{formatTL(o.total)}</span>
      </p>

      {isDelivery && <p className="fnd-slip-sign">Kurye: ______________</p>}
      <p className="fnd-slip-sign">İmza: ______________</p>
      <p className="fnd-slip-foot">Mali değeri yoktur; fatura veya mali fiş yerine geçmez.</p>
    </div>
  );
}
