import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/shared/Container";

/**
 * Turkish 404 (SEO Aşama 1.8): unknown addresses and every notFound() —
 * a missing category or product. The status stays 404 and Next.js adds
 * noindex itself, so this never becomes a "soft 404".
 */
export const metadata: Metadata = {
  title: "Sayfa Bulunamadı",
  description: "Aradığınız sayfa taşınmış ya da kaldırılmış olabilir.",
  // replaces the root layout's "index, follow", so the page carries no conflicting robots tag
  robots: { index: false, follow: true },
};

const LINKS = [
  { href: "/lezzetlerimiz", label: "Lezzetlerimiz" },
  { href: "/lezzetlerimiz/yas-pastalar", label: "Pastalar" },
  { href: "/subeler", label: "Şubelerimiz" },
  { href: "/iletisim", label: "İletişim" },
];

export default function NotFound() {
  return (
    <Container className="pt-32 pb-20 md:pt-40 md:pb-28">
      <div className="mx-auto max-w-xl text-center">
        <p className="font-sans text-[12px] font-semibold uppercase tracking-[0.2em] text-burgundy/55">404</p>
        <h1 className="mt-3 font-serif text-[30px] font-semibold leading-[1.15] text-burgundy md:text-[38px]">
          Aradığınız sayfa bulunamadı
        </h1>
        <p className="mt-4 font-sans text-[15px] leading-relaxed text-warm-brown">
          Sayfa taşınmış ya da kaldırılmış olabilir. Lezzetlerimize göz atabilir veya ana sayfaya dönebilirsiniz.
        </p>
        <Link
          href="/"
          className="mt-8 inline-flex h-12 items-center justify-center rounded-md bg-burgundy px-7 font-sans text-[15px] font-semibold text-cream-light transition-colors hover:bg-chocolate-light"
        >
          Ana Sayfaya Dön
        </Link>
        <nav aria-label="Öne çıkan sayfalar" className="mt-10 border-t border-sand-light pt-6">
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-3">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="font-sans text-[14px] font-medium text-burgundy underline-offset-4 hover:underline">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </Container>
  );
}
