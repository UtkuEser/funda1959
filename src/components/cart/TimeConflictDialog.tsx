"use client";

import { useId } from "react";
import type { DeliveryTime, TimeFit } from "@/lib/cart-time";
import { compactSlot, dateSlotText, dayWord } from "@/lib/delivery/labels";
import { istanbulInstant } from "@/lib/time/istanbul";
import { Sheet, SheetClose } from "@/components/shared/Sheet";

export type ConflictChoice = { time: DeliveryTime; moveAll: boolean } | "pick" | null;

type Conflict = Extract<TimeFit, { kind: "conflict" }>;

const at = (t: DeliveryTime) => istanbulInstant(t.date, t.slotLabel.match(/\d{2}:\d{2}/)?.[0] ?? "00:00").getTime();
const short = (t: DeliveryTime) => `${dayWord(t.date)} ${compactSlot(t.slotLabel)}`;

/**
 * The order's shipping time would change (2026-12 brief): adding this
 * product means the whole order goes out at another time. Nothing changes
 * until the customer picks an option; "Vazgeç" adds nothing.
 */
export function TimeConflictDialog({ fit, productName, onChoose }: { fit: Conflict; productName: string; onChoose: (c: ConflictChoice) => void }) {
  const titleId = useId();
  const { chosen, cartTime, chosenWorksForAll, cartTimeWorks, earliest } = fit;

  let message: string;
  let change: DeliveryTime | null = null;
  if (!chosenWorksForAll) {
    change = earliest;
    message = cartTimeWorks
      ? `${productName}, seçtiğiniz zamanda sepetinizdeki ürünlerle birlikte gönderilemiyor. Siparişinizin gönderim zamanı ${dateSlotText(cartTime!.date, cartTime!.slotLabel)}.`
      : earliest
        ? `Bu ürünü eklediğinizde siparişinizin tamamı en erken ${short(earliest)} teslim edilebilir.`
        : `${productName} sepetinizdeki ürünlerle birlikte gönderilemiyor.`;
  } else if (cartTime) {
    change = chosen;
    message =
      at(chosen) > at(cartTime)
        ? `Bu ürünü eklediğinizde siparişinizin tamamı en erken ${short(chosen)} teslim edilebilir. Sepetinizdeki ürünler şu an ${short(cartTime)} için seçili.`
        : `Sepetinizdeki ürünler ${short(cartTime)} gönderilecek. Bu ürün için ${short(chosen)} seçtiniz; sipariş tek seferde gönderilir.`;
  } else {
    change = chosen;
    message = `Sepetinizdeki ürünlerin teslimat zamanı geçmiş veya seçilmemiş. Siparişinizin tamamı ${short(chosen)} gönderilsin mi?`;
  }

  const options: { label: string; choice: ConflictChoice; primary?: boolean }[] = [];
  if (cartTimeWorks && cartTime) options.push({ label: `${short(cartTime)} ile Ekle`, choice: { time: cartTime, moveAll: false }, primary: true });
  if (change) options.push({ label: "Teslimat Zamanını Değiştir", choice: { time: change, moveAll: true }, primary: !(cartTimeWorks && cartTime) });

  return (
    <Sheet onClose={() => onChoose(null)} labelledBy={titleId}>
      <div className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:pb-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="font-serif text-[21px] font-semibold leading-tight text-burgundy">
            Teslimat zamanınız değişecek
          </h2>
          <SheetClose onClose={() => onChoose(null)} />
        </div>
        <p className="mt-2 font-sans text-[14px] leading-relaxed text-warm-brown">{message}</p>
        {change && (
          <p className="mt-3 rounded-md bg-cream px-3 py-2 font-sans text-[13px] text-warm-brown">
            “Teslimat Zamanını Değiştir” ile tüm siparişiniz{" "}
            <span className="font-semibold text-burgundy">{dateSlotText(change.date, change.slotLabel)}</span> gönderilir.
          </p>
        )}
        <div className="mt-4 grid gap-2">
          {options.map((o) => (
            <button
              key={o.label}
              type="button"
              onClick={() => onChoose(o.choice)}
              className={`flex h-12 w-full items-center justify-center rounded-md px-4 font-sans text-[14.5px] font-semibold transition-colors ${
                o.primary ? "bg-burgundy text-cream-light hover:bg-chocolate-light" : "border border-burgundy text-burgundy hover:bg-burgundy/[0.05]"
              }`}
            >
              {o.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChoose(null)}
            className="flex h-11 w-full items-center justify-center rounded-md font-sans text-[14px] font-semibold text-warm-brown transition-colors hover:text-burgundy"
          >
            Vazgeç
          </button>
        </div>
        <button
          type="button"
          onClick={() => onChoose("pick")}
          className="mt-1 w-full text-center font-sans text-[12.5px] font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2 hover:decoration-burgundy"
        >
          Başka bir gün ve saat seç
        </button>
      </div>
    </Sheet>
  );
}
