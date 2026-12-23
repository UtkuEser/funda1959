import Link from "next/link";
import { FAQ_SECTION_ID, type FaqItem, type FaqSegment } from "@/lib/seo/faq";

const answerLink =
  "text-cream-light underline decoration-cream/30 underline-offset-2 transition-colors hover:decoration-cream-light";

/** plain text stays text; a link inside the sentence is an internal Link (or a mailto) */
function Part({ part }: { part: FaqSegment }) {
  if (typeof part === "string") return <>{part}</>;
  if (part.href.startsWith("/")) {
    return (
      <Link href={part.href} className={answerLink}>
        {part.text}
      </Link>
    );
  }
  return (
    <a href={part.href} className={answerLink}>
      {part.text}
    </a>
  );
}

/**
 * "SSS" in the homepage footer: the seven questions as small lines, each
 * opening its answer below it (native <details>: in the HTML for visitors and
 * search engines alike, no JavaScript needed, one open at a time). No card,
 * box, border or background — it sits on the footer like the other columns.
 */
export function FooterFaq({ items, className = "" }: { items: FaqItem[]; className?: string }) {
  return (
    <section id={FAQ_SECTION_ID} aria-label="Sıkça Sorulan Sorular" className={className}>
      <h3 className="font-sans text-[13px] font-semibold tracking-[0.12em] uppercase text-cream-light mb-3 lg:mb-4">
        SSS
      </h3>
      <div>
        {items.map((item) => (
          <details key={item.id} name="footer-sss" className="group">
            <summary className="flex cursor-pointer list-none items-start justify-between gap-3 py-[5px] font-sans text-[12.5px] font-normal leading-[1.45] text-cream/70 transition-colors hover:text-cream-light focus-visible:outline-cream-light! group-open:text-cream-light sm:text-[13px] [&::-webkit-details-marker]:hidden">
              <span>{item.question}</span>
              <svg
                aria-hidden
                className="mt-[3px] h-3 w-3 shrink-0 text-cream/45 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </summary>
            <p className="pb-2.5 pr-5 font-sans text-[12.5px] font-normal leading-[1.6] text-cream/60 sm:text-[13px]">
              {item.answer.map((part, i) => (
                <Part key={i} part={part} />
              ))}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
