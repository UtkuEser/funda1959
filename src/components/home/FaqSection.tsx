import Link from "next/link";
import { Container } from "@/components/shared/Container";
import { FadeIn } from "@/components/shared/FadeIn";
import { JsonLd } from "@/components/seo/JsonLd";
import { FAQ_SECTION_ID, buildHomeFaq, faqAnswerText, type FaqSegment } from "@/lib/seo/faq";
import { faqPageSchema } from "@/lib/schema";
import { formatTL } from "@/lib/cart-utils";
import { MIN_DELIVERY_ORDER_TL } from "@/lib/order-rules";

const linkClass =
  "font-semibold text-burgundy underline decoration-burgundy/30 underline-offset-2 transition-colors hover:decoration-burgundy";

/** plain text stays text; a link inside the sentence is an internal Link (or a mailto) */
function Segment({ part }: { part: FaqSegment }) {
  if (typeof part === "string") return <>{part}</>;
  if (part.href.startsWith("/")) {
    return (
      <Link href={part.href} className={linkClass}>
        {part.text}
      </Link>
    );
  }
  return (
    <a href={part.href} className={linkClass}>
      {part.text}
    </a>
  );
}

/**
 * Homepage "Sıkça Sorulan Sorular", just above the footer (the footer links
 * here). Server-rendered native <details>: every answer is in the HTML for
 * visitors and search engines alike, it works without JavaScript, and the
 * questions and answers of the FAQPage structured data come from the same
 * list as what is printed below.
 */
export function FaqSection({ requestFormOpen }: { requestFormOpen: boolean }) {
  const items = buildHomeFaq({ requestFormOpen, deliveryMinimum: formatTL(MIN_DELIVERY_ORDER_TL) });
  return (
    <>
      <JsonLd
        data={faqPageSchema(
          items.map((item) => ({ question: item.question, answer: faqAnswerText(item) })),
          FAQ_SECTION_ID,
        )}
      />
      <section
        id={FAQ_SECTION_ID}
        aria-labelledby="faq-title"
        className="scroll-mt-[68px] border-t border-sand-light bg-cream-light py-14 md:scroll-mt-[76px] md:py-20 lg:scroll-mt-[125px]"
      >
        <Container>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
            <div className="max-w-xl">
              <FadeIn>
                <p className="mb-2.5 font-sans text-[12px] font-semibold uppercase tracking-[0.14em] text-burgundy/50">
                  Merak Edilenler
                </p>
              </FadeIn>
              <FadeIn delay={100}>
                <h2
                  id="faq-title"
                  className="font-serif text-[26px] font-medium leading-[1.12] text-burgundy md:text-[32px] lg:text-[36px]"
                >
                  Sıkça Sorulan Sorular
                </h2>
              </FadeIn>
              <FadeIn delay={200}>
                <p className="mt-3 max-w-xl font-sans text-[15px] leading-relaxed text-warm-brown">
                  Online sipariş, teslimat ve şubelerimiz hakkında kısa yanıtlar.
                </p>
              </FadeIn>
            </div>

            <div className="space-y-3">
              {items.map((item) => (
                <details
                  key={item.id}
                  id={item.id}
                  name="sikca-sorulan-sorular"
                  className="group scroll-mt-[84px] rounded-2xl border border-sand-light bg-white/60 transition-colors open:border-sand open:bg-white/80 lg:scroll-mt-[140px]"
                >
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
                    <h3 className="font-serif text-[17px] font-medium leading-snug text-burgundy md:text-[18px]">
                      {item.question}
                    </h3>
                    <svg
                      aria-hidden
                      className="h-4 w-4 shrink-0 text-burgundy/70 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                    >
                      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </summary>
                  <p className="px-5 pb-5 font-sans text-[15px] leading-relaxed text-warm-brown">
                    {item.answer.map((part, i) => (
                      <Segment key={i} part={part} />
                    ))}
                  </p>
                </details>
              ))}
              <p className="pt-3 font-sans text-[14px] leading-relaxed text-warm-brown">
                Aradığınız yanıtı bulamadınız mı?{" "}
                <Link href="/iletisim" className={linkClass}>
                  İletişim
                </Link>{" "}
                sayfamızdan bize ulaşabilirsiniz.
              </p>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
