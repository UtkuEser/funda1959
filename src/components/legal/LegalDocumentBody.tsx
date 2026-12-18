import { Fragment } from "react";
import type { LegalBlock } from "@/lib/legal/documents";

/** **bold** — the only inline mark of the legal texts */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={i} className="font-semibold text-espresso">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/** A legal text's blocks — on its own page (/yasal/…) and in the reading window. */
export function LegalDocumentBody({ blocks }: { blocks: LegalBlock[] }) {
  return (
    <div className="space-y-3.5 font-sans text-[14px] leading-[1.7] text-warm-brown">
      {blocks.map((b, i) => {
        switch (b.t) {
          case "h2":
            return (
              <h2 key={i} className="pt-3 font-serif text-[19px] font-semibold leading-snug text-burgundy first:pt-0">
                <Inline text={b.text} />
              </h2>
            );
          case "h3":
            return (
              <h3 key={i} className="pt-1.5 font-sans text-[14.5px] font-semibold text-espresso">
                <Inline text={b.text} />
              </h3>
            );
          case "ul":
          case "ol": {
            const List = b.t;
            return (
              <List key={i} className={`space-y-1.5 pl-5 ${b.t === "ul" ? "list-disc" : "list-decimal"} marker:text-taupe`}>
                {b.items.map((item, j) => (
                  <li key={j}>
                    <Inline text={item} />
                  </li>
                ))}
              </List>
            );
          }
          default:
            return (
              <p key={i}>
                <Inline text={b.text} />
              </p>
            );
        }
      })}
    </div>
  );
}

/** While a text is not supplied yet — no legal wording is made up in its place. */
export function LegalDocumentPending() {
  return (
    <div className="rounded-xl border border-dashed border-sand bg-cream/60 px-5 py-6 text-center">
      <p className="font-serif text-[17px] font-semibold text-burgundy">Bu metin hazırlanıyor.</p>
      <p className="mt-1.5 font-sans text-[13.5px] leading-relaxed text-warm-brown">
        Metin yayımlandığında burada yer alacaktır.
      </p>
    </div>
  );
}
