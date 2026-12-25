"use client";

import {
  ALLERGEN_BY_ID,
  allergenLabel,
  containsText,
  LACTOSE_LABEL,
  mayContainText,
  type AllergenInfo,
} from "@/lib/catalog/allergens";
import { AllergenIcon } from "./AllergenIcon";

/**
 * "Ürün Açıklaması" on the product page (and its preview in the panel):
 * description, İçindekiler, Alerjen Bilgileri (icons AND words), Alerjen
 * Uyarısı. Only what Merkez entered is shown; a product without allergen
 * information says so — it is never presented as allergen-free.
 */
export function ProductAllergenSection({
  description,
  ingredients,
  info,
  legacyNote = "",
}: {
  description?: string;
  ingredients: string;
  /** null / status "unknown" = not entered yet */
  info: AllergenInfo | null;
  /** an older free-text note (sample data / the panel's old field), used when there is no new warning */
  legacyNote?: string;
}) {
  const declared = info?.status === "declared";
  const warning = info?.warning?.trim() || legacyNote.trim();
  // the business's own allergens (0029) stand beside the registry's
  const ownContains = info?.customContains ?? [];
  const ownMayContain = info?.customMayContain ?? [];
  const contains = declared && info.contains.length + ownContains.length > 0;
  const mayContain = declared && info.mayContain.length + info.nutsMayContain.length + ownMayContain.length > 0;

  return (
    <div className="space-y-6">
      {description && description.trim() && (
        <p className="whitespace-pre-line font-sans text-[14px] leading-relaxed text-warm-brown">{description}</p>
      )}

      <Block title="İçindekiler">
        {ingredients.trim() ? (
          <p className="whitespace-pre-line font-sans text-[14px] leading-relaxed text-warm-brown">{ingredients}</p>
        ) : (
          <p className="font-sans text-[13.5px] leading-relaxed text-taupe">Bu ürünün içerik bilgisi henüz eklenmedi.</p>
        )}
      </Block>

      <Block title="Alerjen Bilgileri">
        {!declared ? (
          <p className="font-sans text-[13.5px] leading-relaxed text-taupe">
            Bu ürünün alerjen bilgisi henüz girilmedi. Alerjiniz varsa sipariş vermeden önce mağazamıza danışın.
          </p>
        ) : !contains && !mayContain ? (
          <p className="font-sans text-[14px] leading-relaxed text-warm-brown">Bu ürün için alerjen bildirilmemiştir.</p>
        ) : (
          <div className="space-y-4">
            {contains && (
              <AllergenRow
                heading="İçerir"
                ids={info.contains}
                nuts={info.nutsContain}
                own={ownContains}
                text={containsText(info)}
              />
            )}
            {mayContain && (
              <AllergenRow
                heading="Eser miktarda içerebilir"
                ids={info.mayContain.length === 0 && info.nutsMayContain.length > 0 ? ["tree_nuts"] : info.mayContain}
                nuts={info.nutsMayContain}
                own={ownMayContain}
                text={mayContainText(info)}
                muted
              />
            )}
          </div>
        )}
        {declared && info.lactose && (
          <p className="mt-3 font-sans text-[13px] text-warm-brown">
            <span className="font-semibold text-espresso">Laktoz:</span> {LACTOSE_LABEL[info.lactose]}
          </p>
        )}
      </Block>

      {warning && (
        <Block title="Alerjen Uyarısı">
          <p className="font-sans text-[14px] leading-relaxed text-warm-brown">{warning}</p>
        </Block>
      )}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 font-sans text-[13px] font-semibold text-espresso">{title}</h2>
      {children}
    </section>
  );
}

function AllergenRow({
  heading,
  ids,
  nuts,
  own,
  text,
  muted = false,
}: {
  heading: string;
  ids: string[];
  nuts: string[];
  /** the business's own allergens, by name */
  own: string[];
  text: string;
  muted?: boolean;
}) {
  return (
    <div>
      <p className="mb-2.5 font-sans text-[11.5px] font-semibold uppercase tracking-[0.12em] text-burgundy/60">{heading}</p>
      {/* icon with its name under it — in a row, wrapping on narrow screens */}
      <ul className="flex flex-wrap gap-x-4 gap-y-3" aria-label={heading}>
        {ids.map((id) => (
          <li key={id} className="flex w-[64px] flex-col items-center text-center">
            <AllergenIcon id={id} size={38} muted={muted} />
            <span className="mt-1.5 font-sans text-[11.5px] leading-tight text-warm-brown">{captionOf(id, id === "tree_nuts" ? nuts : [])}</span>
          </li>
        ))}
        {own.map((name) => (
          <li key={name} className="flex w-[64px] flex-col items-center text-center">
            <AllergenIcon id={name} size={38} muted={muted} />
            <span className="mt-1.5 break-words font-sans text-[11.5px] leading-tight text-warm-brown">{name}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 font-sans text-[13.5px] leading-relaxed text-warm-brown">{text}</p>
    </div>
  );
}

/** the short name under an icon: the nuts by name ("Antep fıstığı"), else the allergen's label */
function captionOf(id: string, nuts: string[]): string {
  const label = allergenLabel(id, nuts);
  return /\((.+)\)$/.exec(label)?.[1] ?? ALLERGEN_BY_ID.get(id)?.label ?? label;
}
