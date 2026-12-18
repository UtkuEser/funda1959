"use client";

import type { ReactNode } from "react";
import type { AccountAddress, AccountProfile } from "@/lib/account-service";
import { isServiceArea } from "@/lib/customers/validation";
import { useDelivery } from "@/lib/delivery/context";
import { ShippingTimeCard } from "@/components/delivery/ShippingTimeCard";
import { Field, RadioCard, TextAreaField, TextField } from "./fields";

/* One page, in this order (2026-12 brief): contact, delivery summary, address,
   "başkasına gönderiyorum", invoice, payment, agreements, summary, the button. */

export type ContactInfo = { fullName: string; phone: string; email: string };
export type ContactErrors = Partial<Record<keyof ContactInfo, string>>;

export type AddressFields = { addressLine: string; building: string; floor: string; apartment: string; note: string };
export type AddressErrors = Partial<Record<"addressLine", string>>;

export type RecipientValue = { enabled: boolean; fullName: string; phone: string; giftNote: string; deliveryNote: string };
export type RecipientErrors = Partial<Record<"recipientName" | "recipientPhone" | "giftNote" | "deliveryNote", string>>;

export type InvoiceValue = { type: "individual" | "corporate"; companyName: string; taxOffice: string; taxNumber: string; address: string };
export type InvoiceErrors = Partial<Record<"companyName" | "taxOffice" | "taxNumber" | "invoiceAddress", string>>;

export const NOTE_MAX = 300;

export function SectionHeading({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <h2 className="font-serif text-[22px] font-semibold text-burgundy md:text-[24px]">{children}</h2>
      {aside}
    </div>
  );
}

const ghostButton =
  "inline-flex min-h-10 items-center gap-1.5 rounded-md border border-burgundy/40 px-3 font-sans text-[13px] font-semibold text-burgundy transition-colors hover:border-burgundy hover:bg-burgundy/[0.04]";

/* -------------------------------------------------------------------------- */

export function ContactSection({
  value,
  errors,
  onChange,
  profile,
}: {
  value: ContactInfo;
  errors: ContactErrors;
  onChange: (patch: Partial<ContactInfo>) => void;
  /** a signed-in member's profile: "Kayıtlı Bilgilerimi Kullan" (never for guests) */
  profile: AccountProfile | null;
}) {
  return (
    <section aria-labelledby="sec-contact">
      <SectionHeading
        aside={
          profile && (
            <button
              type="button"
              className={ghostButton}
              onClick={() => onChange({ fullName: profile.fullName, phone: profile.phone, email: profile.email })}
            >
              Kayıtlı Bilgilerimi Kullan
            </button>
          )
        }
      >
        <span id="sec-contact">İletişim Bilgileri</span>
      </SectionHeading>
      <div className="mt-5 space-y-5">
        <Field label="Ad Soyad" htmlFor="fullName" error={errors.fullName}>
          <TextField id="fullName" value={value.fullName} onChange={(v) => onChange({ fullName: v })} placeholder="Ad Soyad" autoComplete="name" error={errors.fullName} />
        </Field>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Telefon" htmlFor="phone" error={errors.phone}>
            <TextField id="phone" value={value.phone} onChange={(v) => onChange({ phone: v })} placeholder="05XX XXX XX XX" type="tel" inputMode="tel" autoComplete="tel" error={errors.phone} />
          </Field>
          <Field label="E-posta" htmlFor="email" error={errors.email}>
            <TextField id="email" value={value.email} onChange={(v) => onChange({ email: v })} placeholder="ornek@email.com" type="email" inputMode="email" autoComplete="email" error={errors.email} />
          </Field>
        </div>
      </div>
      <p className="mt-4 font-sans text-[12.5px] text-taupe">
        {profile ? "Bu siparişte yaptığınız değişiklikler hesabınızı güncellemez. Sipariş hesabınıza eklenir." : "Üye olmadan sipariş verebilirsiniz."}
      </p>
    </section>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The delivery chosen on the product pages — method, place and the order's
 * one shipping time — shown, never asked again; "Değiştir" opens the same
 * picker as the mini cart.
 */
export function DeliveryOverview({
  date,
  slotLabel,
  problem,
  note,
  onChange,
}: {
  date: string | null;
  slotLabel: string | null;
  problem: string | null;
  note: string | null;
  onChange: () => void;
}) {
  const { context, branch } = useDelivery();
  const place =
    context.fulfillmentType === "pickup"
      ? `Mağazadan Teslim${branch ? ` · ${branch.name}` : " · mağaza seçilmedi"}`
      : `Adrese Teslim${context.district ? ` · ${context.district}, ${context.neighborhood}` : " · adres seçilmedi"}`;
  return (
    <section aria-labelledby="sec-delivery">
      <SectionHeading
        aside={
          <button type="button" onClick={onChange} className={ghostButton}>
            Değiştir
          </button>
        }
      >
        <span id="sec-delivery">Teslimat</span>
      </SectionHeading>
      <p className="mt-2 font-sans text-[14px] text-espresso">
        {place}
        {branch && context.fulfillmentType === "delivery" && <span className="text-warm-brown"> · {branch.shortName} şubesinden hazırlanır</span>}
      </p>
      <div className="mt-3">
        <ShippingTimeCard id="shipTime" focusable date={date} slotLabel={slotLabel} problem={Boolean(problem)}>
          <div aria-live="polite">
            {problem ? (
              <p className="mt-1.5 font-sans text-[13px] leading-relaxed text-chocolate-light">{problem}</p>
            ) : (
              note && <p className="mt-1.5 font-sans text-[13px] leading-relaxed text-warm-brown">{note}</p>
            )}
          </div>
        </ShippingTimeCard>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */

function addressSummary(a: AccountAddress): string {
  return [a.addressLine, a.building && `No ${a.building}`, a.apartment && `D. ${a.apartment}`].filter(Boolean).join(", ");
}

export function AddressSection({
  value,
  errors,
  onChange,
  saved,
  savedId,
  onPickSaved,
  pickerOpen,
  onTogglePicker,
  regionNotice,
}: {
  value: AddressFields;
  errors: AddressErrors;
  onChange: (patch: Partial<AddressFields>) => void;
  /** a member's saved addresses; empty for guests (no button then) */
  saved: AccountAddress[];
  savedId: string | null;
  onPickSaved: (a: AccountAddress) => void;
  pickerOpen: boolean;
  onTogglePicker: () => void;
  regionNotice: string | null;
}) {
  const { context, areasReady } = useDelivery();
  return (
    <section aria-labelledby="sec-address">
      <SectionHeading
        aside={
          saved.length > 0 && (
            <button type="button" onClick={onTogglePicker} aria-expanded={pickerOpen} aria-controls="saved-addresses" className={ghostButton}>
              Kayıtlı Adreslerimden Seç
            </button>
          )
        }
      >
        <span id="sec-address">Açık Adres</span>
      </SectionHeading>
      <p className="mt-1.5 font-sans text-[13px] text-warm-brown">
        {context.district && context.neighborhood ? (
          <>
            İlçe / mahalle: <span className="font-semibold text-espresso">{context.district}, {context.neighborhood}</span>
          </>
        ) : (
          "İlçe ve mahalleyi yukarıdaki “Değiştir” ile seçin."
        )}
      </p>
      {regionNotice && (
        <p role="status" className="mt-2 font-sans text-[12.5px] leading-relaxed text-warm-brown">
          {regionNotice}
        </p>
      )}

      {pickerOpen && saved.length > 0 && (
        <div id="saved-addresses" role="radiogroup" aria-label="Kayıtlı adreslerim" className="mt-4 grid gap-2">
          {saved.map((a) => {
            const served = !areasReady || isServiceArea(a.district, a.neighborhood);
            return (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={savedId === a.id}
                disabled={!served}
                onClick={() => onPickSaved(a)}
                className={`rounded-md border px-4 py-3 text-left font-sans transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  savedId === a.id ? "border-burgundy bg-burgundy/[0.05]" : "border-sand hover:border-burgundy/40"
                }`}
              >
                <span className="flex items-center gap-2 text-[13.5px] font-semibold text-espresso">
                  {a.label}
                  {a.isDefault && <span className="rounded border border-sand px-1.5 text-[11px] font-medium text-taupe">Varsayılan</span>}
                  {!served && <span className="text-[11.5px] font-medium text-chocolate-light">Teslimat yok</span>}
                </span>
                <span className="mt-0.5 block text-[12.5px] text-warm-brown">
                  {a.district} / {a.neighborhood} · {addressSummary(a)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-5 space-y-5">
        <Field label="Sokak / Cadde ve Açık Adres" htmlFor="addressLine" error={errors.addressLine}>
          <TextAreaField
            id="addressLine"
            rows={2}
            value={value.addressLine}
            onChange={(v) => onChange({ addressLine: v })}
            placeholder="Örn. Gül Sokak, Yıldız Apartmanı"
            autoComplete="street-address"
            error={errors.addressLine}
          />
        </Field>
        {/* letters allowed (12A, 5/B, Zemin): a text keyboard, not a numeric one */}
        <div className="grid grid-cols-3 gap-3 sm:gap-5">
          <Field label="Bina No" htmlFor="building" optional>
            <TextField id="building" value={value.building} onChange={(v) => onChange({ building: v })} placeholder="Örn. 12A" autoComplete="address-line2" />
          </Field>
          <Field label="Kat" htmlFor="floor" optional>
            <TextField id="floor" value={value.floor} onChange={(v) => onChange({ floor: v })} placeholder="Örn. 3" autoComplete="off" />
          </Field>
          <Field label="Daire No" htmlFor="apartment" optional>
            <TextField id="apartment" value={value.apartment} onChange={(v) => onChange({ apartment: v })} placeholder="Örn. 5B" autoComplete="address-line3" />
          </Field>
        </div>
        <Field label="Adres Tarifi" htmlFor="addressNote" optional>
          <TextAreaField id="addressNote" rows={2} value={value.note} onChange={(v) => onChange({ note: v })} placeholder="Örn. Giriş kapısı yanındaki güvenliğe bırakabilirsiniz." />
        </Field>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */

function Counter({ value }: { value: string }) {
  return <span className="mt-1 block text-right font-sans text-[11.5px] tabular-nums text-taupe">{value.length} / {NOTE_MAX}</span>;
}

export function RecipientSection({
  value,
  errors,
  onChange,
  pickup,
}: {
  value: RecipientValue;
  errors: RecipientErrors;
  onChange: (patch: Partial<RecipientValue>) => void;
  pickup: boolean;
}) {
  return (
    <section aria-labelledby="sec-recipient">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => onChange({ enabled: e.target.checked })}
          className="mt-1 h-[18px] w-[18px] shrink-0 accent-burgundy"
        />
        <span>
          <span id="sec-recipient" className="block font-serif text-[20px] font-semibold text-burgundy">
            Başkasına gönderiyorum
          </span>
          <span className="mt-0.5 block font-sans text-[13px] text-warm-brown">
            {pickup ? "Siparişi başka biri teslim alacaksa bilgilerini girin." : "Hediye gönderiyorsanız alıcının bilgilerini girin; kurye alıcıyı arar."}
          </span>
        </span>
      </label>

      {value.enabled && (
        <div className="mt-5 space-y-5 border-l-2 border-burgundy/15 pl-4 sm:pl-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="Alıcı Adı Soyadı" htmlFor="recipientName" error={errors.recipientName}>
              <TextField id="recipientName" value={value.fullName} onChange={(v) => onChange({ fullName: v })} autoComplete="off" error={errors.recipientName} />
            </Field>
            <Field label="Alıcı Telefonu" htmlFor="recipientPhone" error={errors.recipientPhone}>
              <TextField id="recipientPhone" value={value.phone} onChange={(v) => onChange({ phone: v })} type="tel" inputMode="tel" autoComplete="off" placeholder="05XX XXX XX XX" error={errors.recipientPhone} />
            </Field>
          </div>
          <Field label="Hediye Kartı Notu" htmlFor="giftNote" optional error={errors.giftNote}>
            <TextAreaField id="giftNote" rows={2} value={value.giftNote} onChange={(v) => onChange({ giftNote: v.slice(0, NOTE_MAX) })} placeholder="Kartın üzerine yazılacak mesaj" error={errors.giftNote} />
            <Counter value={value.giftNote} />
          </Field>
          <Field label="Teslimat Notu" htmlFor="deliveryNote" optional error={errors.deliveryNote}>
            <TextAreaField id="deliveryNote" rows={2} value={value.deliveryNote} onChange={(v) => onChange({ deliveryNote: v.slice(0, NOTE_MAX) })} placeholder="Örn. Sürpriz, lütfen önceden aramayın." error={errors.deliveryNote} />
            <Counter value={value.deliveryNote} />
          </Field>
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */

export function InvoiceSection({ value, errors, onChange }: { value: InvoiceValue; errors: InvoiceErrors; onChange: (patch: Partial<InvoiceValue>) => void }) {
  return (
    <section aria-labelledby="sec-invoice">
      <SectionHeading>
        <span id="sec-invoice">Fatura Bilgileri</span>
      </SectionHeading>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <RadioCard name="invoiceType" value="individual" checked={value.type === "individual"} onChange={() => onChange({ type: "individual" })}>
          <p className="font-sans text-[14px] font-semibold text-espresso">Bireysel</p>
          <p className="mt-0.5 font-sans text-[12px] text-taupe">Sipariş verenin adına</p>
        </RadioCard>
        <RadioCard name="invoiceType" value="corporate" checked={value.type === "corporate"} onChange={() => onChange({ type: "corporate" })}>
          <p className="font-sans text-[14px] font-semibold text-espresso">Kurumsal</p>
          <p className="mt-0.5 font-sans text-[12px] text-taupe">Şirket adına fatura</p>
        </RadioCard>
      </div>
      {value.type === "corporate" && (
        <div className="mt-5 space-y-5">
          <Field label="Firma Unvanı" htmlFor="companyName" error={errors.companyName}>
            <TextField id="companyName" value={value.companyName} onChange={(v) => onChange({ companyName: v })} autoComplete="organization" error={errors.companyName} />
          </Field>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Field label="Vergi Dairesi" htmlFor="taxOffice" error={errors.taxOffice}>
              <TextField id="taxOffice" value={value.taxOffice} onChange={(v) => onChange({ taxOffice: v })} autoComplete="off" error={errors.taxOffice} />
            </Field>
            <Field label="Vergi / T.C. Kimlik No" htmlFor="taxNumber" error={errors.taxNumber}>
              <TextField
                id="taxNumber"
                value={value.taxNumber}
                onChange={(v) => onChange({ taxNumber: v.replace(/[^\d ]/g, "").slice(0, 14) })}
                inputMode="numeric"
                autoComplete="off"
                error={errors.taxNumber}
              />
            </Field>
          </div>
          <Field label="Fatura Adresi" htmlFor="invoiceAddress" optional error={errors.invoiceAddress}>
            <TextAreaField id="invoiceAddress" rows={2} value={value.address} onChange={(v) => onChange({ address: v.slice(0, NOTE_MAX) })} placeholder="Boş bırakılırsa teslimat adresi kullanılır" error={errors.invoiceAddress} />
          </Field>
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Ödeme Yöntemi — the customer's own choice (0022)                           */
/* -------------------------------------------------------------------------- */

export type PaymentChoice = "online" | "cash";

function CardIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0">
      <rect x="2.5" y="5" width="19" height="14" rx="2" />
      <path d="M2.5 10h19M6.5 15h3" />
    </svg>
  );
}

function BanknoteIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0">
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6 12h.01M18 12h.01" />
    </svg>
  );
}

function PaymentOption({
  value,
  checked,
  onChange,
  icon,
  title,
  note,
}: {
  value: PaymentChoice;
  checked: boolean;
  onChange: (v: PaymentChoice) => void;
  icon: ReactNode;
  title: string;
  note: string;
}) {
  return (
    <label className="block min-w-0 cursor-pointer">
      <input type="radio" name="paymentMethod" value={value} checked={checked} onChange={() => onChange(value)} className="peer sr-only" />
      <div
        className={`flex h-full flex-col rounded-md border px-3 py-3 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-burgundy/40 sm:px-4 ${
          checked ? "border-burgundy bg-burgundy/[0.05]" : "border-sand bg-cream-light hover:border-burgundy/40"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={checked ? "text-burgundy" : "text-warm-brown"}>{icon}</span>
          <span
            aria-hidden
            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${checked ? "border-burgundy" : "border-taupe/60"}`}
          >
            {checked && <span className="h-2 w-2 rounded-full bg-burgundy" />}
          </span>
        </div>
        <p className="mt-2 font-sans text-[14px] font-semibold leading-snug text-espresso">{title}</p>
        <p className="mt-0.5 font-sans text-[12px] leading-snug text-taupe">{note}</p>
      </div>
    </label>
  );
}

export function PaymentMethodSection({
  value,
  pickup,
  error,
  onChange,
  children,
}: {
  value: PaymentChoice | null;
  /** store pickup: "Mağazada Ödeme" instead of "Kapıda Ödeme" */
  pickup: boolean;
  error?: string;
  onChange: (v: PaymentChoice) => void;
  /** the card fields, shown under the choice when "Online Ödeme" is picked */
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby="sec-payment">
      <SectionHeading>
        <span id="sec-payment">Ödeme Yöntemi</span>
      </SectionHeading>
      <div
        id="paymentMethod"
        tabIndex={-1}
        role="radiogroup"
        aria-labelledby="sec-payment"
        aria-describedby={error ? "paymentMethod-error" : undefined}
        className="mt-4 grid grid-cols-2 gap-2 outline-none"
      >
        <PaymentOption value="online" checked={value === "online"} onChange={onChange} icon={<CardIcon />} title="Online Ödeme" note="Kredi veya banka kartı ile ödeme." />
        <PaymentOption
          value="cash"
          checked={value === "cash"}
          onChange={onChange}
          icon={<BanknoteIcon />}
          title={pickup ? "Mağazada Ödeme" : "Kapıda Ödeme"}
          note={pickup ? "Siparişi teslim alırken mağazada ödeme." : "Teslimat sırasında nakit ödeme."}
        />
      </div>
      {error && (
        <p id="paymentMethod-error" role="alert" className="mt-2 font-sans text-[12.5px] text-chocolate-light">
          {error}
        </p>
      )}
      {value === "online" && children && <div className="mt-6">{children}</div>}
    </section>
  );
}
