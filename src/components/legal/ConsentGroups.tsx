"use client";

import { EXPLICIT_CONSENT, type ExplicitConsentPurpose } from "@/lib/legal/consent";
import { ConsentCheckbox, ConsentInfo, ConsentPreviewNote } from "./ConsentControls";
import { LegalLink } from "./LegalLink";

/* -------------------------------------------------------------------------- */
/* Membership (e-mail sign-up and a new Google / Facebook member)             */
/* -------------------------------------------------------------------------- */

export type RegistrationConsentValue = { membership: boolean; sms: boolean; email: boolean };
export const EMPTY_REGISTRATION_CONSENT: RegistrationConsentValue = { membership: false, sms: false, email: false };

/**
 * Above the sign-up button: the membership contract (required), the KVKK
 * notice (information — not a box: the notice is read, not "accepted"), and
 * the two campaign permissions (optional, unticked, separate from each other).
 */
export function RegistrationConsents({
  idPrefix = "reg",
  value,
  onChange,
  membershipError,
}: {
  idPrefix?: string;
  value: RegistrationConsentValue;
  onChange: (patch: Partial<RegistrationConsentValue>) => void;
  membershipError?: string;
}) {
  return (
    <fieldset className="space-y-3 border-t border-sand-light pt-4">
      <legend className="sr-only">Sözleşme ve izinler</legend>
      <ConsentCheckbox
        id="acceptTerms"
        checked={value.membership}
        onChange={(membership) => onChange({ membership })}
        error={membershipError}
      >
        <LegalLink slug="uyelik-sozlesmesi">Üyelik Sözleşmesi</LegalLink>’ni okudum ve kabul ediyorum.
      </ConsentCheckbox>
      <ConsentInfo>
        Kişisel verilerinizin işlenmesine ilişkin <LegalLink slug="kvkk-aydinlatma-metni">KVKK Aydınlatma Metni</LegalLink>’ni
        inceleyebilirsiniz.
      </ConsentInfo>
      <ConsentCheckbox id={`${idPrefix}-sms`} checked={value.sms} onChange={(sms) => onChange({ sms })}>
        Kampanya ve fırsatlardan SMS yoluyla haberdar olmak istiyorum.
      </ConsentCheckbox>
      <ConsentCheckbox id={`${idPrefix}-email`} checked={value.email} onChange={(email) => onChange({ email })}>
        Kampanya ve fırsatlardan e-posta yoluyla haberdar olmak istiyorum.
      </ConsentCheckbox>
      <ConsentInfo>
        Kampanya izinleri isteğe bağlıdır; ayrıntılar için{" "}
        <LegalLink slug="ticari-elektronik-ileti-onay-metni">Ticari Elektronik İleti Onay Metni</LegalLink>’ni inceleyebilirsiniz.
      </ConsentInfo>
      {/* Üye Ol shows no "Önizleme" line (2026-12, Aşama 11); the consents stay inactive (LEGAL_CONSENT_ACTIVE) */}
    </fieldset>
  );
}

/* -------------------------------------------------------------------------- */
/* Order (members and guests)                                                 */
/* -------------------------------------------------------------------------- */

export type OrderConsentValue = { preInfo: boolean; distanceSales: boolean };
export const EMPTY_ORDER_CONSENT: OrderConsentValue = { preInfo: false, distanceSales: false };

export function OrderConsents({
  value,
  onChange,
  errors = {},
}: {
  value: OrderConsentValue;
  onChange: (patch: Partial<OrderConsentValue>) => void;
  errors?: Partial<Record<keyof OrderConsentValue, string>>;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">Sipariş sözleşmeleri</legend>
      <ConsentCheckbox
        id="order-preinfo"
        checked={value.preInfo}
        onChange={(preInfo) => onChange({ preInfo })}
        error={errors.preInfo}
      >
        <LegalLink slug="on-bilgilendirme-formu">Ön Bilgilendirme Formu</LegalLink>’nu okudum ve bilgi edindim.
      </ConsentCheckbox>
      <ConsentCheckbox
        id="order-distance-sales"
        checked={value.distanceSales}
        onChange={(distanceSales) => onChange({ distanceSales })}
        error={errors.distanceSales}
      >
        <LegalLink slug="mesafeli-satis-sozlesmesi">Mesafeli Satış Sözleşmesi</LegalLink>’ni okudum ve kabul ediyorum.
      </ConsentCheckbox>
      <ConsentInfo>
        Kişisel verilerinizin işlenmesine ilişkin <LegalLink slug="kvkk-aydinlatma-metni">KVKK Aydınlatma Metni</LegalLink>’ni
        inceleyebilirsiniz.
      </ConsentInfo>
      <ConsentPreviewNote />
    </fieldset>
  );
}

/* -------------------------------------------------------------------------- */
/* Forms (contact, custom cake): the KVKK notice, and explicit consent apart  */
/* -------------------------------------------------------------------------- */

/** The KVKK notice line above a form's send button — information, no box. */
export function KvkkNotice({ className = "" }: { className?: string }) {
  return (
    <p className={`font-sans text-[12.5px] leading-[1.55] text-warm-brown/90 ${className}`}>
      Kişisel verilerinizin işlenmesine ilişkin <LegalLink slug="kvkk-aydinlatma-metni">KVKK Aydınlatma Metni</LegalLink>’ni
      inceleyebilirsiniz.
    </p>
  );
}

/**
 * Explicit consent (açık rıza) — a separate box, never merged with the KVKK
 * notice. Not shown anywhere until its text and purpose are set in
 * EXPLICIT_CONSENT (lib/legal/consent.ts). `sample` draws an inactive example
 * for the design preview page only.
 */
export function ExplicitConsent({
  purpose,
  checked,
  onChange,
  sample = false,
}: {
  purpose: ExplicitConsentPurpose;
  checked: boolean;
  onChange: (checked: boolean) => void;
  sample?: boolean;
}) {
  const config = EXPLICIT_CONSENT[purpose];
  const active = config.enabled && config.label !== null;
  if (!active && !sample) return null;
  return (
    <ConsentCheckbox id={`explicit-${purpose}`} checked={checked} onChange={onChange}>
      {active ? (
        config.label
      ) : (
        <span className="text-taupe">
          [Açık rıza beyanı — <LegalLink slug="acik-riza-metni">Açık Rıza Metni</LegalLink> ve kullanım amacı belirlendiğinde
          eklenecek]
        </span>
      )}
    </ConsentCheckbox>
  );
}
