import type { StoredOrder } from "@/lib/orders";
import { getBranch } from "@/lib/branch";
import { formatCartDate, formatTL } from "@/lib/cart-utils";
import { dayTime } from "@/lib/admin/format";
import { addressLines, branchShortName, paymentMethodText, paymentStatusText, receiverOf } from "@/lib/admin/order-view";
import { currentExtras } from "@/lib/birthday-card";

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

/**
 * Print text: a thermal head has no emoji (it prints a blank box), so they
 * are dropped here — the slips are print-only; the panel still shows them.
 * A text that was only emoji says so instead of printing nothing.
 */
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0e\ufe0f\u20e3]/gu;
export function slipText(text: string | null | undefined): string {
  if (!text) return "";
  const clean = text.replace(EMOJI, "").replace(/[ \t]{2,}/g, " ").replace(/ *\n */g, "\n").trim();
  return clean || (text.trim() ? "(yalnızca emoji — panelde görün)" : "");
}

/** a quoted customer text: the quotes stay on the words (a word joiner), never alone on a line */
const WJ = "\u2060";
const quoted = (text: string) => `“${WJ}${text}${WJ}”`;

/** each preparation detail of a line, in the order the kitchen reads it (print form of itemDetails) */
function slipDetails(i: StoredOrder["items"][number]): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  const extras = currentExtras(i.extras);
  if (extras.length > 0) out.push({ label: "Ek", text: extras.join(", ") });
  const cake = slipText(i.cakeMessage);
  if (cake) out.push({ label: "Pasta yazısı", text: quoted(cake) });
  const card = slipText(i.cardMessage);
  if (card) out.push({ label: "Kart mesajı", text: quoted(card) });
  const note = slipText(i.note);
  if (note) out.push({ label: "Ürün notu", text: note });
  return out;
}

/** a phone number is one unbreakable piece */
const Phone = ({ value }: { value: string }) => <span className="fnd-slip-nowrap">{value}</span>;

/** a long address line splits at its commas (street / site / door), each part kept whole where it fits */
function addressParts(line: string): string[] {
  if (line.length <= 30) return [line];
  return line
    .split(/,\s*/)
    .map((x) => x.trim())
    .filter(Boolean);
}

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
        Ürünler · <span className="fnd-slip-nowrap">{o.items.length} kalem</span> · <span className="fnd-slip-nowrap">{units} adet</span>
      </p>
      <ol className="fnd-slip-items">
        {o.items.map((i, n) => (
          <li key={n}>
            <p className="fnd-slip-item">
              <b>{i.quantity} ×</b> {i.productName}
            </p>
            {i.variantLabel && <p className="fnd-slip-sub fnd-slip-strong">{i.variantLabel}</p>}
            {slipDetails(i).map((d) => (
              <p key={d.label} className="fnd-slip-sub">
                <b>{d.label}:</b> {d.text}
              </p>
            ))}
          </li>
        ))}
      </ol>
      {slipText(o.giftNote) && (
        <p className="fnd-slip-note">
          <b>Hediye notu:</b> {quoted(slipText(o.giftNote))}
        </p>
      )}
      {slipText(o.orderNote) && (
        <p className="fnd-slip-note">
          <b>Sipariş notu:</b> {slipText(o.orderNote)}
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
          {branch.phone && (
            <p className="fnd-slip-center">
              Tel: <Phone value={branch.phone} />
            </p>
          )}
        </>
      )}
      <p className="fnd-slip-code">{o.orderNumber}</p>
      <When o={o} />

      <p className="fnd-slip-label">{isDelivery ? "Alıcı" : "Teslim alacak"}</p>
      <p className="fnd-slip-big">{slipText(receiver.fullName)}</p>
      <p className="fnd-slip-big">
        <Phone value={receiver.phone} />
      </p>
      {o.recipient && (
        <p className="fnd-slip-sub">
          Sipariş veren: {slipText(o.customer.fullName)} · <Phone value={o.customer.phone} />
        </p>
      )}

      {isDelivery && (
        <>
          <p className="fnd-slip-label">Adres</p>
          <div className="fnd-slip-addr">
            {lines.map((l, n) =>
              (n === 1 ? addressParts(slipText(l)) : [slipText(l)]).map((part, k) => (
                <p key={`${n}-${k}`} className={n === 0 ? "fnd-slip-strong" : undefined}>
                  {part}
                </p>
              )),
            )}
          </div>
          {slipText(o.address?.note) && (
            <p className="fnd-slip-sub">
              <b>Adres tarifi:</b> {slipText(o.address?.note)}
            </p>
          )}
        </>
      )}
      {slipText(o.deliveryNote) && (
        <p className="fnd-slip-note">
          <b>Teslimat notu:</b> {slipText(o.deliveryNote)}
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
