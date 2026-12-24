import Link from "next/link";
import Image from "next/image";
import type { CampaignPage } from "@/lib/campaigns/pages";
import type { CatalogProduct } from "@/lib/data";
import {
  WORLD_COUNTRIES,
  WORLD_COUNTRY_ORDER,
  WORLD_GROUP_LABEL,
  worldFlavourOf,
  type WorldCountry,
  type WorldFlavourGroup,
} from "@/lib/catalog/world-flavours";
import { Container } from "@/components/shared/Container";
import { ProductCardGrid } from "@/components/catalog/ProductCardGrid";
import { CountryFlag } from "@/components/catalog/CountryFlag";
import { PRODUCT_PLACEHOLDER_IMAGE, isPhotoSrc } from "@/lib/product-images";

/*
 * One campaign's page (/kampanyalar/<slug>): the visual (4:5, shown whole),
 * title, a short lead, the campaign's details and conditions, its products
 * and a way to shop. Dünya Lezzetleri adds its countries and, for each
 * product, the flag and a line (lib/catalog/world-flavours) — every product
 * opens its own product page.
 */

function Arrow() {
  return (
    <svg aria-hidden className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map((t) => (
        <li key={t} className="flex gap-3 font-sans text-[14.5px] leading-relaxed text-warm-brown">
          <span aria-hidden className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-burgundy/60" />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

export function CampaignDetail({
  page,
  products,
  running = true,
}: {
  page: CampaignPage;
  products: CatalogProduct[];
  /** false: Merkez switched the campaign off or its dates are over — the page says so instead of promising it */
  running?: boolean;
}) {
  const world = page.products.kind === "world";
  // the button leads to the products on this page: not repeated under them
  const toOwnProducts = page.cta.href.startsWith("#");
  return (
    <>
      <section className="bg-cream-light pb-14 pt-24 md:pb-20 md:pt-28">
        <Container>
          <nav aria-label="Konum" className="mb-6 flex flex-wrap items-center gap-1.5 font-sans text-[12px] text-taupe">
            <Link href="/" className="hover:text-burgundy">
              Anasayfa
            </Link>
            <span>/</span>
            <Link href="/#kampanyalar" className="hover:text-burgundy">
              Fırsatlar
            </Link>
            <span>/</span>
            <span className="text-warm-brown">{page.title}</span>
          </nav>

          <div className="grid items-start gap-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12 lg:gap-16">
            {/* the visual, whole: 4:5, never cropped */}
            <div className="relative mx-auto aspect-[4/5] w-full max-w-[440px] overflow-hidden rounded-2xl border border-sand-light bg-cream md:mx-0 md:max-w-none">
              <Image src={page.image} alt={page.imageAlt} fill priority sizes="(min-width: 768px) 40vw, 92vw" className="object-contain" />
            </div>

            <div className="md:pt-2">
              <p className="font-sans text-[12px] font-semibold uppercase tracking-[0.16em] text-burgundy/55">{page.eyebrow}</p>
              <h1 className="mt-3 font-serif text-[30px] font-semibold leading-[1.1] text-burgundy md:text-[38px]">{page.title}</h1>
              {!running && (
                <p role="status" className="mt-4 max-w-[36rem] rounded-lg border border-sand bg-cream px-4 py-3 font-sans text-[14.5px] font-medium leading-relaxed text-espresso">
                  Bu kampanya şu anda geçerli değil. Ürünlerimiz güncel fiyatlarıyla satışa sunulur.
                </p>
              )}
              <p className="mt-4 max-w-[36rem] font-sans text-[16px] leading-relaxed text-warm-brown">{page.lead}</p>

              <div className="mt-8 grid gap-8 lg:grid-cols-2">
                <div>
                  <h2 className="font-serif text-[19px] font-semibold text-espresso">Kampanya Detayları</h2>
                  <div className="mt-3">
                    <Bullets items={page.details} />
                  </div>
                </div>
                <div>
                  <h2 className="font-serif text-[19px] font-semibold text-espresso">Geçerlilik Koşulları</h2>
                  <div className="mt-3">
                    <Bullets items={page.conditions} />
                  </div>
                </div>
              </div>

              <Link
                href={page.cta.href}
                className="mt-9 inline-flex items-center gap-3 rounded-md bg-burgundy px-6 py-3.5 font-sans text-[14.5px] font-medium tracking-wide text-cream-light transition-colors duration-200 hover:bg-chocolate-light"
              >
                {page.cta.label}
                <Arrow />
              </Link>
            </div>
          </div>
        </Container>
      </section>

      {world ? <WorldCountries products={products} /> : null}

      <section id="kampanya-urunleri" className="scroll-mt-20 bg-cream-light pb-16 pt-12 md:pb-24 md:pt-16">
        <Container>
          <div className="mb-7 max-w-xl md:mb-9">
            <p className="font-sans text-[12px] font-semibold uppercase tracking-[0.14em] text-burgundy/50">İlgili Ürünler</p>
            <h2 className="mt-2 font-serif text-[26px] font-semibold leading-tight text-burgundy md:text-[30px]">{page.productsTitle}</h2>
            <p className="mt-2 font-sans text-[15px] leading-relaxed text-warm-brown">{page.productsSubtitle}</p>
          </div>

          {products.length === 0 ? (
            <p className="rounded-lg border border-sand-light bg-cream px-5 py-4 font-sans text-[14.5px] text-warm-brown">
              Bu kampanyanın ürünleri şu an listelenemiyor. Tüm lezzetlerimize göz atabilirsiniz.
            </p>
          ) : world ? (
            <WorldProducts products={products} />
          ) : (
            <ProductCardGrid products={products} className="grid grid-cols-2 gap-x-5 gap-y-9 lg:grid-cols-4" />
          )}

          {!toOwnProducts && (
            <div className="mt-12 flex justify-center">
              <Link
                href={page.cta.href}
                className="inline-flex items-center gap-3 rounded-md border border-burgundy/30 px-6 py-3.5 font-sans text-[14.5px] font-medium text-burgundy transition-colors hover:border-burgundy hover:bg-burgundy/[0.04]"
              >
                {page.cta.label}
                <Arrow />
              </Link>
            </div>
          )}
        </Container>
      </section>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Dünya Lezzetleri                                                            */

/** The countries the shown products come from, each with its flag and line. */
function WorldCountries({ products }: { products: CatalogProduct[] }) {
  const present = new Set<WorldCountry>();
  for (const p of products) {
    const w = worldFlavourOf(p.id);
    if (w) present.add(w.country);
  }
  const countries = WORLD_COUNTRY_ORDER.filter((c) => present.has(c));
  if (countries.length === 0) return null;
  return (
    <section className="border-y border-sand-light bg-cream py-12 md:py-16">
      <Container>
        <div className="mb-7 max-w-xl">
          <p className="font-sans text-[12px] font-semibold uppercase tracking-[0.14em] text-burgundy/50">
            {countries.length} Ülke
          </p>
          <h2 className="mt-2 font-serif text-[26px] font-semibold leading-tight text-burgundy md:text-[30px]">
            Lezzetlerin memleketleri
          </h2>
        </div>
        <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {countries.map((c) => (
            <li key={c} className="flex gap-3">
              <CountryFlag country={c} className="mt-1 h-[16px] w-[24px]" />
              <div>
                <p className="font-serif text-[17px] font-semibold text-espresso">{WORLD_COUNTRIES[c].name}</p>
                <p className="mt-1 font-sans text-[13.5px] leading-relaxed text-warm-brown">{WORLD_COUNTRIES[c].text}</p>
              </div>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

/** The collection by group (Pastalar, Kuru Pastalar): photo, flag + country, name, line — each opens its product page. */
function WorldProducts({ products }: { products: CatalogProduct[] }) {
  const groups: { group: WorldFlavourGroup | "other"; items: CatalogProduct[] }[] = [];
  const by = new Map<string, CatalogProduct[]>();
  for (const p of products) {
    const g = worldFlavourOf(p.id)?.group ?? "other";
    if (!by.has(g)) by.set(g, []);
    by.get(g)!.push(p);
  }
  for (const g of ["pasta", "kuru-pasta", "other"] as const) {
    const items = by.get(g);
    if (items?.length) groups.push({ group: g, items });
  }
  return (
    <div className="space-y-12">
      {groups.map(({ group, items }) => (
        <div key={group}>
          {groups.length > 1 && (
            <h3 className="mb-5 font-serif text-[21px] font-semibold text-espresso">
              {group === "other" ? "Diğer Lezzetler" : WORLD_GROUP_LABEL[group]}
            </h3>
          )}
          <ul className="grid grid-cols-2 gap-x-5 gap-y-9 lg:grid-cols-4">
            {items.map((p) => {
              const w = worldFlavourOf(p.id);
              const src = p.image && isPhotoSrc(p.image) ? p.image : PRODUCT_PLACEHOLDER_IMAGE;
              return (
                <li key={p.id}>
                  <Link href={`/urunler/${p.slug}`} className="group block focus-visible:outline-none">
                    <div className="relative aspect-square overflow-hidden rounded-lg bg-cream sm:aspect-[4/5]">
                      <Image
                        src={src}
                        alt={p.name}
                        fill
                        sizes="(min-width: 1024px) 300px, 46vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </div>
                    {w && (
                      <p className="mt-3 flex items-center gap-2 font-sans text-[12px] font-semibold uppercase tracking-[0.1em] text-burgundy/70">
                        <CountryFlag country={w.country} className="h-[12px] w-[18px]" />
                        {w.countryName}
                      </p>
                    )}
                    <p className="mt-1.5 font-serif text-[18px] font-semibold leading-snug text-espresso group-hover:text-burgundy group-focus-visible:underline">
                      {p.name}
                    </p>
                    {w && <p className="mt-1 font-sans text-[13.5px] leading-relaxed text-warm-brown">{w.note}</p>}
                    <span className="mt-2 inline-flex items-center gap-1 font-sans text-[13px] font-semibold text-burgundy">
                      Ürünü İncele <span aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5">→</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
