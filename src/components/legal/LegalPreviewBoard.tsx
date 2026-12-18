"use client";

import { useState, type ReactNode } from "react";
import type { LegalDocSlug } from "@/lib/legal/documents";
import { resetCookieChoice } from "@/lib/legal/cookie-preferences";
import {
  EMPTY_ORDER_CONSENT,
  EMPTY_REGISTRATION_CONSENT,
  ExplicitConsent,
  KvkkNotice,
  OrderConsents,
  RegistrationConsents,
} from "./ConsentGroups";
import { ContactPreferences } from "./ContactPreferences";
import { LegalLink } from "./LegalLink";
import { useLegal } from "./legal-context";

function Section({ title, where, children }: { title: string; where: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-sand-light bg-cream-light/70 p-5 sm:p-7">
      <h2 className="font-serif text-[21px] font-semibold text-burgundy">{title}</h2>
      <p className="mt-0.5 font-sans text-[12.5px] text-taupe">{where}</p>
      <div className="mt-5">{children}</div>
    </section>
  );
}

// the real buttons' look, inert here
const fakeButton =
  "pointer-events-none h-12 w-full rounded-md bg-burgundy font-sans text-[15px] font-semibold text-cream-light sm:w-auto sm:px-10";

/** /yasal-onizleme — the consent areas side by side (test environments only). */
export function LegalPreviewBoard({ docs }: { docs: { slug: LegalDocSlug; title: string; ready: boolean }[] }) {
  const legal = useLegal();
  const [reg, setReg] = useState(EMPTY_REGISTRATION_CONSENT);
  const [order, setOrder] = useState(EMPTY_ORDER_CONSENT);
  const [explicit, setExplicit] = useState(false);

  return (
    <div className="mt-9 space-y-6">
      <Section title="Yasal metinler" where="content/legal klasörü · footer’daki “Yasal Bilgilendirmeler”">
        <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
          {docs.map((d) => (
            <li key={d.slug} className="flex items-center justify-between gap-3 border-b border-sand-light/70 py-1.5">
              <LegalLink slug={d.slug} className="font-sans text-[13.5px] font-medium text-espresso decoration-sand hover:text-burgundy">
                {d.title}
              </LegalLink>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 font-sans text-[11px] font-semibold ${
                  d.ready ? "bg-sage/15 text-sage" : "bg-burgundy/[0.07] text-burgundy/80"
                }`}
              >
                {d.ready ? "Eklendi" : "Metin bekleniyor"}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Kayıt ekranı" where="/uye-ol ve Google/Facebook ile yeni üyelikte /uyelik-tamamla · “Üye Ol” butonunun üstünde">
        <div className="max-w-[460px] space-y-4">
          <RegistrationConsents idPrefix="preview-reg" value={reg} onChange={(p) => setReg((v) => ({ ...v, ...p }))} />
          <span aria-hidden className={`${fakeButton} flex items-center justify-center sm:inline-flex`}>
            Üye Ol
          </span>
        </div>
      </Section>

      <Section title="Ödeme ekranı" where="/hizli-siparis-odeme (üye ve misafir) · “Ödemeyi Tamamla” butonunun üstünde">
        <div className="max-w-[560px]">
          <div className="rounded-xl border border-sand-light bg-white/50 px-4 py-4 sm:px-5">
            <OrderConsents value={order} onChange={(p) => setOrder((v) => ({ ...v, ...p }))} />
          </div>
          <span aria-hidden className={`${fakeButton} mt-5 flex items-center justify-center sm:inline-flex`}>
            Ödemeyi Tamamla
          </span>
        </div>
      </Section>

      <Section title="İletişim ve özel pasta formları" where="/iletisim ve ana sayfadaki özel pasta formu · gönder butonunun üstünde">
        <div className="max-w-[560px] space-y-4">
          <KvkkNotice />
          <div className="rounded-xl border border-dashed border-sand px-4 py-3.5">
            <p className="mb-2.5 font-sans text-[11.5px] font-semibold uppercase tracking-[0.12em] text-taupe">
              Açık rıza kutusu · örnek görünüm · etkin değil
            </p>
            <ExplicitConsent purpose="contact" checked={explicit} onChange={setExplicit} sample />
          </div>
        </div>
      </Section>

      <Section title="Hesabım › İletişim Tercihlerim" where="/hesabim/iletisim-tercihleri (üye girişiyle)">
        <div className="max-w-[640px]">
          <ContactPreferences />
        </div>
      </Section>

      <Section title="Çerez paneli" where="İlk ziyarette sayfanın altında · footer’da “Çerez Tercihleri”">
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={resetCookieChoice}
            className="h-10 rounded-md border border-sand px-5 font-sans text-[13.5px] font-semibold text-burgundy transition-colors hover:border-burgundy/50 hover:bg-cream"
          >
            Çerez panelini yeniden göster
          </button>
          <button
            type="button"
            onClick={() => legal?.openCookiePreferences()}
            className="h-10 rounded-md border border-sand px-5 font-sans text-[13.5px] font-semibold text-burgundy transition-colors hover:border-burgundy/50 hover:bg-cream"
          >
            Çerez tercihlerini aç
          </button>
        </div>
      </Section>
    </div>
  );
}
