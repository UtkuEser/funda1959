import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { QrMenuMessage, QrOrnament } from "@/components/qr-menu/QrMenuMessage";
import { QrMenuNav } from "@/components/qr-menu/QrMenuNav";
import { QrSectionBar } from "@/components/qr-menu/QrSectionBar";
import { readPublicMenu } from "@/lib/qr-menu/public";
import { formatMenuPrice, QR_MENU_PATH } from "@/lib/qr-menu/rules";

/**
 * One main category of the QR menu (/qr-menu/kahvaltilar, …): only its own
 * categories (sub-headings) and their items. The sticky header holds the way
 * back to the opening page ("Tüm Kategoriler"), the main categories (the open
 * one marked) and this main category's sub-category chips, which jump to the
 * matching heading.
 */

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ bolum: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { bolum } = await params;
  const menu = await readPublicMenu();
  const section = menu.status === "ok" || menu.status === "local" ? menu.sections.find((s) => s.slug === bolum) : undefined;
  return section ? { title: `${section.name} · Menü` } : {};
}

const anchorOf = (i: number) => `alt-${i + 1}`;

export default async function QrMenuSectionPage({ params }: Props) {
  const { bolum } = await params;
  const menu = await readPublicMenu();
  if (menu.status !== "ok" && menu.status !== "local") return <QrMenuMessage unavailable={menu.status === "unavailable"} />;
  const section = menu.sections.find((s) => s.slug === bolum);
  if (!section) notFound();

  const categories = section.categories;

  return (
    <div className="min-h-[100svh]">
      <header className="sticky top-0 z-30 border-b border-[#D9C9AD] bg-[#EEE4D4]/95 shadow-[0_8px_18px_-16px_rgba(60,40,25,.6)] backdrop-blur supports-[backdrop-filter]:bg-[#EEE4D4]/85">
        <div className="mx-auto max-w-xl">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center px-4 pb-2 pt-2.5">
            <Link
              href={QR_MENU_PATH}
              className="-ml-1 flex items-center gap-1 justify-self-start rounded-full px-1 py-1 text-[14.5px] font-medium text-warm-brown active:text-burgundy"
            >
              <svg aria-hidden width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
                <rect x="3" y="3" width="5.5" height="5.5" rx="1" />
                <rect x="11.5" y="3" width="5.5" height="5.5" rx="1" />
                <rect x="3" y="11.5" width="5.5" height="5.5" rx="1" />
                <rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1" />
              </svg>
              Tüm Kategoriler
            </Link>
            <Link href={QR_MENU_PATH} aria-label="Funda 1959 — menü başlangıcı">
              <BrandLogo height={30} alt="" priority className="h-[24px]" />
            </Link>
            <span />
          </div>
          <QrSectionBar
            active={section.slug}
            sections={menu.sections.map((s) => ({ slug: s.slug, name: s.name, href: `${QR_MENU_PATH}/${s.slug}` }))}
          />
          {categories.length > 1 && (
            <QrMenuNav key={section.slug} categories={categories.map((c, i) => ({ anchor: anchorOf(i), name: c.name }))} />
          )}
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 pb-[max(3rem,env(safe-area-inset-bottom))]">
        <div className="pt-7 text-center">
          <h1 className="font-serif text-[36px] font-semibold leading-tight text-burgundy">{section.name}</h1>
          <QrOrnament className="mt-2.5" />
        </div>

        {categories.map((c, ci) => (
          <section
            key={c.id}
            id={anchorOf(ci)}
            aria-labelledby={`${anchorOf(ci)}-baslik`}
            className="scroll-mt-[calc(var(--qr-header,140px)+4px)] pt-7"
          >
            <h2 id={`${anchorOf(ci)}-baslik`} className="font-serif text-[25px] font-semibold leading-tight tracking-[0.02em] text-burgundy">
              {c.name}
            </h2>
            <div aria-hidden className="mt-2 h-px w-10 bg-gold/60" />
            <ul className="mt-1 divide-y divide-[#DCCDB2]/80">
              {c.items.map((item) => (
                <li key={item.id} className="flex items-start gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[19px] font-semibold leading-snug text-espresso">{item.name}</h3>
                    {item.description && <p className="mt-0.5 text-[15.5px] leading-snug text-mocha">{item.description}</p>}
                    {item.note && <p className="mt-0.5 text-[14.5px] italic leading-snug text-warm-brown">{item.note}</p>}
                    <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 tabular-nums">
                      <span className="text-[17px] font-semibold text-burgundy">{formatMenuPrice(item.price)}</span>
                      {item.options.map((o) => (
                        <span key={o.label} className="text-[15.5px] text-warm-brown">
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

        <div className="mt-10 flex justify-center">
          <Link
            href={QR_MENU_PATH}
            className="rounded-full border border-[#CDB995] px-5 py-2.5 text-[15px] font-medium text-warm-brown active:bg-[#E4D7C0]"
          >
            Tüm Kategoriler
          </Link>
        </div>
      </main>
    </div>
  );
}
