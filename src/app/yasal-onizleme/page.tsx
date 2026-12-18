import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Container } from "@/components/shared/Container";
import { LegalPreviewBoard } from "@/components/legal/LegalPreviewBoard";
import { LEGAL_DOCS } from "@/lib/legal/documents";
import { readLegalDoc } from "@/lib/legal/text.server";
import { expectedDataEnvironment } from "@/lib/supabase-server";

export const metadata: Metadata = {
  title: "Hukuki Onay Alanları — Önizleme",
  robots: { index: false, follow: false },
};

// decided per deployment (VERCEL_ENV): local and Preview only, never Production
export const dynamic = "force-dynamic";

/** Every consent area on one page, for review before the texts arrive. */
export default async function LegalPreviewPage() {
  if (expectedDataEnvironment() !== "test") notFound();
  const docs = await Promise.all(LEGAL_DOCS.map(async (d) => ({ slug: d.slug, title: d.title, ready: (await readLegalDoc(d.slug)).ready })));

  return (
    <Container className="pt-24 pb-20 md:pt-28 md:pb-24">
      <div className="mx-auto max-w-[920px]">
        <p className="font-sans text-[12px] font-semibold uppercase tracking-[0.16em] text-burgundy/55">Test ortamı · Önizleme</p>
        <h1 className="mt-2 font-serif text-[30px] font-semibold leading-[1.12] text-burgundy md:text-[38px]">Hukuki Onay Alanları</h1>
        <p className="mt-2 max-w-[640px] font-sans text-[14px] leading-relaxed text-warm-brown">
          Kayıt, ödeme, form, Hesabım ve çerez alanlarının bir arada görünümü. Bu sayfa yalnızca yerel ortamda ve Preview’da açılır;
          burada yapılan seçimler hiçbir yere gönderilmez.
        </p>
        <LegalPreviewBoard docs={docs} />
      </div>
    </Container>
  );
}
