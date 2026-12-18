import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Container } from "@/components/shared/Container";
import { LegalDocumentBody, LegalDocumentPending } from "@/components/legal/LegalDocumentBody";
import { LEGAL_DOCS, legalDoc, type LegalDocSlug } from "@/lib/legal/documents";
import { readLegalDoc } from "@/lib/legal/text.server";

export const dynamicParams = false;

export function generateStaticParams() {
  return LEGAL_DOCS.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({ params }: PageProps<"/yasal/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const doc = legalDoc(slug);
  if (!doc) return {};
  const view = await readLegalDoc(doc.slug);
  return {
    title: doc.title,
    alternates: { canonical: `/yasal/${doc.slug}` },
    // a page without its text yet is not offered to search engines
    ...(view.ready ? {} : { robots: { index: false, follow: true } }),
  };
}

/** A legal text on its own page — the footer links here; forms open the same text in a window. */
export default async function LegalPage({ params }: PageProps<"/yasal/[slug]">) {
  const { slug } = await params;
  if (!legalDoc(slug)) notFound();
  const doc = await readLegalDoc(slug as LegalDocSlug);

  return (
    <Container className="pt-24 pb-20 md:pt-28 md:pb-24">
      <div className="mx-auto max-w-[760px]">
        <nav aria-label="Sayfa yolu" className="font-sans text-[12.5px] text-taupe">
          <Link href="/" className="transition-colors hover:text-burgundy">
            Ana Sayfa
          </Link>
          <span aria-hidden className="mx-1.5">/</span>
          <span>Yasal Bilgilendirmeler</span>
        </nav>
        <h1 className="mt-5 font-serif text-[30px] font-semibold leading-[1.12] text-burgundy md:text-[38px]">{doc.title}</h1>
        {doc.ready && (doc.version || doc.effectiveDate) && (
          <p className="mt-2 font-sans text-[13px] text-taupe">
            {[doc.version && `Sürüm ${doc.version}`, doc.effectiveDate && `Yürürlük: ${doc.effectiveDate}`].filter(Boolean).join(" · ")}
          </p>
        )}
        <div className="mt-8">{doc.ready ? <LegalDocumentBody blocks={doc.blocks} /> : <LegalDocumentPending />}</div>
      </div>
    </Container>
  );
}
