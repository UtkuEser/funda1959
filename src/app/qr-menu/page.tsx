import type { Metadata, Viewport } from "next";
import Image from "next/image";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { QrMenuNav } from "@/components/qr-menu/QrMenuNav";
import { readPublicMenu } from "@/lib/qr-menu/public";
import { formatMenuPrice } from "@/lib/qr-menu/rules";

/**
 * The in-store QR menu. Opens straight away — no account, no cart, no address.
 * Reachable by anyone who has the address (a printed QR code or a copied
 * link): it is public content, not protected. Kept out of search engines
 * (noindex here and an X-Robots-Tag header in next.config.ts) and out of the
 * site's navigation; neither is access control.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Menü",
  description: "Funda 1959 menüsü.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
};

export const viewport: Viewport = {
  themeColor: "#F8F2E9",
};

const anchorOf = (i: number) => `kategori-${i + 1}`;

export default async function QrMenuPage() {
  const menu = await readPublicMenu();
  const categories = menu.status === "ok" || menu.status === "local" ? menu.categories : [];

  if (categories.length === 0) {
    const unavailable = menu.status === "unavailable";
    return (
      <main className="flex min-h-[100svh] flex-col items-center justify-center px-6 text-center">
        <BrandLogo height={48} priority className="h-11" />
        <h1 className="mt-8 font-serif text-[26px] font-medium text-burgundy">
          {unavailable ? "Menü şu an açılamadı" : "Menü hazırlanıyor"}
        </h1>
        <p className="mt-2 max-w-xs text-[14px] leading-relaxed text-mocha">
          {unavailable ? "Lütfen birkaç saniye sonra sayfayı yenileyin." : "Lütfen daha sonra tekrar bakın."}
        </p>
        {unavailable && (
          <a
            href="/qr-menu"
            className="mt-6 rounded-full border border-burgundy px-5 py-2.5 text-[14px] font-medium text-burgundy active:bg-cream"
          >
            Yenile
          </a>
        )}
      </main>
    );
  }

  return (
    <div className="min-h-[100svh]">
      <header className="sticky top-0 z-30 border-b border-sand-light bg-cream-light/95 backdrop-blur supports-[backdrop-filter]:bg-cream-light/85">
        <div className="mx-auto max-w-xl">
          <div className="flex justify-center px-4 pb-2.5 pt-3">
            <h1 className="sr-only">Funda 1959 Menü</h1>
            <BrandLogo height={36} priority className="h-[30px]" />
          </div>
          <QrMenuNav categories={categories.map((c, i) => ({ anchor: anchorOf(i), name: c.name }))} />
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 pb-[max(3rem,env(safe-area-inset-bottom))]">
        {categories.map((c, ci) => (
          <section
            key={c.id}
            id={anchorOf(ci)}
            aria-labelledby={`${anchorOf(ci)}-baslik`}
            className="scroll-mt-[calc(var(--qr-header,112px)+4px)] pt-7"
          >
            <h2 id={`${anchorOf(ci)}-baslik`} className="font-serif text-[22px] font-medium leading-tight text-burgundy">
              {c.name}
            </h2>
            <div aria-hidden className="mt-2 h-px w-10 bg-gold/60" />
            <ul className="mt-1 divide-y divide-sand-light">
              {c.items.map((item) => (
                <li key={item.id} className="flex items-start gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[15.5px] font-semibold leading-snug text-espresso">{item.name}</h3>
                    {item.description && (
                      <p className="mt-1 text-[13.5px] leading-relaxed text-mocha">{item.description}</p>
                    )}
                    {item.note && <p className="mt-1 text-[12.5px] italic leading-relaxed text-warm-brown">{item.note}</p>}
                    <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 tabular-nums">
                      <span className="text-[15px] font-semibold text-burgundy">{formatMenuPrice(item.price)}</span>
                      {item.options.map((o) => (
                        <span key={o.label} className="text-[13.5px] text-warm-brown">
                          {o.label} <span className="font-semibold text-burgundy">{formatMenuPrice(o.price)}</span>
                        </span>
                      ))}
                    </p>
                  </div>
                  {item.imageUrl && (
                    <div className="relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-xl bg-cream-dark">
                      {/* every photo in the same square frame, centre-cropped; resized per screen, loaded when near view */}
                      <Image src={item.imageUrl} alt="" fill sizes="92px" className="object-cover" />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </div>
  );
}
