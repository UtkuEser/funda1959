"use client";

import { useState } from "react";
import { LEGAL_CONSENT_ACTIVE } from "@/lib/legal/consent";
import { ConsentPreviewNote, ConsentSwitch } from "./ConsentControls";
import { LegalLink } from "./LegalLink";
import { useLegal } from "./legal-context";

const card = "rounded-xl border border-sand-light bg-white/60 p-5 sm:p-6";
const heading = "font-serif text-[19px] font-semibold text-burgundy";

/**
 * Hesabım › İletişim Tercihlerim. Campaign permissions (SMS, e-mail) are
 * apart from the order and delivery notices, which do not depend on them.
 * Preview: both permissions start off and nothing is saved (no stored
 * permission exists yet; no SMS / e-mail / İYS connection).
 */
export function ContactPreferences() {
  const legal = useLegal();
  const [sms, setSms] = useState(false);
  const [email, setEmail] = useState(false);

  const rows = [
    { id: "pref-sms", title: "SMS kampanya izni", text: "Kampanya ve fırsatlardan SMS yoluyla haberdar olun.", on: sms, set: setSms },
    { id: "pref-email", title: "E-posta kampanya izni", text: "Kampanya ve fırsatlardan e-posta yoluyla haberdar olun.", on: email, set: setEmail },
  ];

  return (
    <div className="space-y-5">
      <section aria-labelledby="pref-campaign" className={card}>
        <h2 id="pref-campaign" className={heading}>
          Kampanya İzinleri
        </h2>
        <p className="mt-1 font-sans text-[13px] leading-[1.55] text-warm-brown">
          İzinlerinizi dilediğiniz zaman değiştirebilirsiniz. Ayrıntılar için{" "}
          <LegalLink slug="ticari-elektronik-ileti-onay-metni">Ticari Elektronik İleti Onay Metni</LegalLink>’ni
          inceleyebilirsiniz.
        </p>
        <ul className="mt-4 divide-y divide-sand-light border-y border-sand-light">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-5 py-3.5">
              <div className="min-w-0">
                <p className="font-sans text-[14px] font-semibold text-espresso">{r.title}</p>
                <p className="mt-0.5 font-sans text-[12.5px] text-warm-brown/90">{r.text}</p>
              </div>
              <ConsentSwitch id={r.id} label={r.title} checked={r.on} onChange={r.set} />
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4">
          <button
            type="button"
            disabled={!LEGAL_CONSENT_ACTIVE}
            className="h-10 shrink-0 rounded-md bg-burgundy px-6 font-sans text-[13.5px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light disabled:cursor-not-allowed disabled:bg-burgundy/40"
          >
            Tercihlerimi Kaydet
          </button>
          <ConsentPreviewNote inset={false} />
        </div>
      </section>

      <section aria-labelledby="pref-order" className={card}>
        <h2 id="pref-order" className={heading}>
          Sipariş ve Teslimat Bildirimleri
        </h2>
        <p className="mt-1 font-sans text-[13px] leading-[1.6] text-warm-brown">
          Siparişinizin alınması, hazırlanması ve teslimatıyla ilgili bilgilendirmeler kampanya izinlerinden ayrıdır; kampanya
          izinlerinizi kapatmanız bu bilgilendirmeleri etkilemez.
        </p>
      </section>

      <section aria-labelledby="pref-cookies" className={card}>
        <h2 id="pref-cookies" className={heading}>
          Çerez Tercihleri
        </h2>
        <p className="mt-1 font-sans text-[13px] leading-[1.55] text-warm-brown">
          Bu tarayıcıdaki çerez tercihlerinizi görüntüleyin ve değiştirin.
        </p>
        <button
          type="button"
          onClick={() => legal?.openCookiePreferences()}
          className="mt-4 h-10 rounded-md border border-sand px-5 font-sans text-[13.5px] font-semibold text-burgundy transition-colors hover:border-burgundy/50 hover:bg-cream"
        >
          Çerez tercihlerini yönet
        </button>
      </section>
    </div>
  );
}
