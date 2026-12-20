/**
 * How the admin panel and the printed slips read one order — shared by the
 * order list, the order detail and the 57 mm slips, so all three say the
 * same thing. Server-safe, no hooks.
 */
import type { StoredOrder } from "@/lib/orders";
import { getBranch } from "@/lib/branch";
import { PAYMENT_METHOD_LABEL } from "@/lib/order";
import { currentExtras } from "@/lib/birthday-card";

type Item = StoredOrder["items"][number];

/** "Bina 4 · Kat 2 · Daire 7" — the parts the customer filled in */
export function buildingLine(o: StoredOrder): string {
  const a = o.address;
  if (!a) return "";
  return [a.building && `Bina ${a.building}`, a.floor && `Kat ${a.floor}`, a.apartment && `Daire ${a.apartment}`]
    .filter(Boolean)
    .join(" · ");
}

/** neighbourhood + district, then the street line, then building / floor / flat */
export function addressLines(o: StoredOrder): string[] {
  const a = o.address;
  if (!a) return [];
  return [[a.neighborhood, a.district].filter(Boolean).join(", "), a.addressLine, buildingLine(o)].filter(Boolean) as string[];
}

/** one line to copy or to search on a map */
export function addressText(o: StoredOrder): string {
  const a = o.address;
  if (!a) return "";
  return [a.addressLine, buildingLine(o), a.neighborhood, a.district, "Ankara"].filter(Boolean).join(", ");
}

/** Google Maps search for the address (no key, no tracking parameters) */
export function mapsHref(o: StoredOrder): string | null {
  const text = addressText(o);
  return text ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}` : null;
}

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** who receives it: the recipient ("başkasına gönderiyorum") or the customer */
export function receiverOf(o: StoredOrder): { fullName: string; phone: string } {
  return o.recipient ?? { fullName: o.customer.fullName, phone: o.customer.phone };
}

export const branchShortName = (id: string | null | undefined) =>
  getBranch(id)?.name.replace("Funda 1959 ", "") ?? "—";

/** each preparation detail of a line, in the order the kitchen reads it */
export function itemDetails(i: Item): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  const extras = currentExtras(i.extras);
  if (extras.length > 0) out.push({ label: "Ek", text: extras.join(", ") });
  if (i.cakeMessage) out.push({ label: "Pasta yazısı", text: `“${i.cakeMessage}”` });
  if (i.cardMessage) out.push({ label: "Kart mesajı", text: `“${i.cardMessage}”` });
  if (i.note) out.push({ label: "Ürün notu", text: i.note });
  return out;
}

const PAYMENT_STATUS: Record<StoredOrder["paymentStatus"], string> = {
  pending: "Ödeme bekleniyor",
  paid: "Ödendi",
  failed: "Ödeme başarısız",
  refunded: "İade edildi",
};

/**
 * The payment as it really is. A demo order is never paid (orders_demo_never_paid,
 * 0006) and is labelled as such, so no slip or screen suggests money was taken.
 */
export function paymentStatusText(o: StoredOrder): string {
  if (o.isDemo) return "Demo sipariş · ödeme alınmadı";
  return PAYMENT_STATUS[o.paymentStatus];
}

export function paymentMethodText(o: StoredOrder): string {
  return o.paymentMethod ? PAYMENT_METHOD_LABEL[o.paymentMethod] : "Kayıtlı değil";
}
