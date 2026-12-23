import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Container } from "@/components/shared/Container";
import { LegalDocumentBody, LegalDocumentPending } from "@/components/legal/LegalDocumentBody";
import { LegalLink } from "@/components/legal/LegalLink";
import {
  LEGAL_BUNDLES,
  LEGAL_DOCS,
  bundleOfDoc,
  legalBundle,
  legalDoc,
  type LegalBundle,
  type LegalDocSlug,
  type LegalDocView,
} from "@/lib/legal/documents";
import { readLegalDoc } from "@/lib/legal/text.server";
import { pageMetadata } from "@/lib/seo/metadata";

export const dynamicParams = false;

/** every document keeps its own address; the two combined pages are added */
export function generateStaticParams() {
  return [...LEGAL_DOCS.map((d) => ({ slug: d.slug })), ...LEGAL_BUNDLES.map((b) => ({ slug: b.slug }))];
}

export async function generateMetadata({ params }: PageProps<"/yasal/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const bundle = legalBundle(slug);
  if (bundle) {
    const views = await Promise.all(bundle.docs.map((s) => readLegalDoc(s)));
    // offered to search engines once every text on the page is supplied
    return pageMetadata({ title: bundle.title, description: bundle.summary, path: `/yasal/${bundle.slug}`, noindex: !views.every((v) => v.ready) });
  }
  const doc = legalDoc(slug);
  if (!doc) return {};
  const view = await readLegalDoc(doc.slug);
  return pageMetadata({
    title: doc.title,
    description: doc.summary,
    path: `/yasal/${doc.slug}`,
    // a page without its text yet is not offered to search engines; a text that a combined page
    // carries stays reachable here (links, reading windows) but out of the index
    noindex: !view.ready || bundleOfDoc(doc.slug) !== null,
  });
}

const h1Class = "mt-5 font-serif text-[30px] font-semibold leading-[1.12] text-burgundy md:text-[38px]";

function Breadcrumb() {
  return (
    <nav aria-label="Sayfa yolu" className="font-sans text-[12.5px] text-taupe">
      <Link href="/" className="transition-colors hover:text-burgundy">
        Ana Sayfa
      </Link>
      <span aria-hidden className="mx-1.5">/</span>
      <span>Yasal Bilgilendirmeler</span>
    </nav>
  );
}

function VersionLine({ doc }: { doc: LegalDocView }) {
  if (!doc.ready || (!doc.version && !doc.effectiveDate)) return null;
  return (
    <p className="mt-2 font-sans text-[13px] text-taupe">
      {[doc.version && `Sürüm ${doc.version}`, doc.effectiveDate && `Yürürlük: ${doc.effectiveDate}`].filter(Boolean).join(" · ")}
    </p>
  );
}

const sectionTitle = "font-serif text-[24px] font-semibold leading-[1.15] text-burgundy md:text-[28px]";

/** A combined page: each document under its own heading, in the order of lib/legal/documents.ts. */
async function BundlePage({ bundle }: { bundle: LegalBundle }) {
  const views = await Promise.all(bundle.docs.map((s) => readLegalDoc(s)));
  const linked = bundle.linked.map((s) => legalDoc(s)).filter((d): d is NonNullable<typeof d> => d !== null);
  const entries = [...views.map((v) => ({ id: v.slug, title: v.title })), ...linked.map((d) => ({ id: d.slug, title: d.title }))];
  return (
    <Container className="pt-24 pb-20 md:pt-28 md:pb-24">
      <div className="mx-auto max-w-[760px]">
        <Breadcrumb />
        <h1 className={h1Class}>{bundle.title}</h1>
        <nav aria-label="Bu sayfadaki başlıklar" className="mt-4">
          <ul className="flex flex-wrap gap-x-5 gap-y-1.5 font-sans text-[13.5px]">
            {entries.map((e) => (
              <li key={e.id}>
                <a
                  href={`#${e.id}`}
                  className="font-semibold text-burgundy underline decoration-burgundy/35 underline-offset-[3px] transition-colors hover:decoration-burgundy"
                >
                  {e.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-9 space-y-12">
          {views.map((view) => (
            <section
              key={view.slug}
              id={view.slug}
              aria-labelledby={`${view.slug}-title`}
              className="scroll-mt-24 border-t border-sand-light pt-9 first:border-t-0 first:pt-0"
            >
              <h2 id={`${view.slug}-title`} className={sectionTitle}>
                {view.title}
              </h2>
              <VersionLine doc={view} />
              <div className="mt-5">{view.ready ? <LegalDocumentBody blocks={view.blocks} nested /> : <LegalDocumentPending />}</div>
            </section>
          ))}
          {linked.map((doc) => (
            <section
              key={doc.slug}
              id={doc.slug}
              aria-labelledby={`${doc.slug}-title`}
              className="scroll-mt-24 border-t border-sand-light pt-9"
            >
              <h2 id={`${doc.slug}-title`} className={sectionTitle}>
                {doc.title}
              </h2>
              <p className="mt-3 font-sans text-[14px] leading-[1.7] text-warm-brown">
                <LegalLink slug={doc.slug}>{doc.title}</LegalLink>’na bu sayfadan ulaşabilirsiniz.
              </p>
            </section>
          ))}
        </div>
      </div>
    </Container>
  );
}

/** A legal text on its own page — links, reading windows and older addresses lead here. */
export default async function LegalPage({ params }: PageProps<"/yasal/[slug]">) {
  const { slug } = await params;
  const bundle = legalBundle(slug);
  if (bundle) return <BundlePage bundle={bundle} />;
  if (!legalDoc(slug)) notFound();
  const doc = await readLegalDoc(slug as LegalDocSlug);

  return (
    <Container className="pt-24 pb-20 md:pt-28 md:pb-24">
      <div className="mx-auto max-w-[760px]">
        <Breadcrumb />
        <h1 className={h1Class}>{doc.title}</h1>
        <VersionLine doc={doc} />
        <div className="mt-8">{doc.ready ? <LegalDocumentBody blocks={doc.blocks} /> : <LegalDocumentPending />}</div>
      </div>
    </Container>
  );
}
