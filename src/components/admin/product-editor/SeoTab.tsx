"use client";

import { useState } from "react";
import { EDITOR_LIMITS } from "@/lib/catalog/editor-fields";
import { productSlug } from "@/lib/catalog/rules";
import { fullSeoTitle, productPageTitleText, productSeoDescription, sameSeoName } from "@/lib/seo/product-texts";
import { Panel } from "../ui";
import { Arrow, hintClass, TextField } from "./controls";
import { useEditor } from "./context";
import { categoryNameOf, shownOptions } from "./shown";

/** about how much of each a search result shows */
const TITLE_SHOWN = 60;
const DESCRIPTION_SHOWN = 160;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

export function SeoTab() {
  const { data, meta, draft, errors } = useEditor();
  const name = draft.name.trim() || "Ürün adı";
  const categoryName = categoryNameOf(draft.categorySlug);
  const autoTitle = productPageTitleText({ name, categoryName }, data.otherNames.some((n) => sameSeoName(n, name)));
  const autoDescription = productSeoDescription({ name, categoryName, variants: shownOptions(draft), availableDeliveryTypes: draft.deliveryType ? [draft.deliveryType] : ["address", "pickup"] });
  const title = fullSeoTitle(draft.seoTitle?.trim() || autoTitle);
  const description = draft.seoDescription?.trim() || autoDescription;
  const byHand = Boolean(draft.seoTitle || draft.seoDescription);
  const [open, setOpen] = useState(byHand);
  const slug = meta?.slugLocked ? meta.slug : productSlug(name) || "urun-adi";
  return (
    <div className="space-y-5">
      <Panel title="Arama sonucu önizlemesi">
        <div className="space-y-3 p-4">
          <div className="max-w-[600px] rounded-md border border-neutral-200 px-4 py-3">
            <p className="text-[13px] text-neutral-900">Funda 1959</p>
            <p className="truncate text-[12px] text-neutral-500">funda1959.com › urunler › {slug}</p>
            <p className="mt-1 text-[19px] leading-snug text-[#1a0dab]">{cut(title, TITLE_SHOWN)}</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-neutral-700">{cut(description, DESCRIPTION_SHOWN)}</p>
          </div>
          <p className={hintClass}>
            {byHand ? "Elle yazdığınız metin kullanılıyor; boş bıraktığınız alan otomatik kalır." : "Metinler otomatik hazırlanıyor: ürün adı, kategori, boyutlar ve teslimat biçimi değiştikçe kendiliğinden güncellenir."} Arama motorları gösterdikleri metni kendileri de
            değiştirebilir.
          </p>
        </div>
      </Panel>

      <details open={open || Boolean(errors.seoTitle || errors.seoDescription)} onToggle={(e) => setOpen(e.currentTarget.open)} className="group rounded-lg border border-neutral-200 bg-white">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 focus-visible:outline-2 focus-visible:outline-neutral-900 [&::-webkit-details-marker]:hidden">
          <h2 className="text-[14px] font-semibold text-neutral-900">SEO metinlerini elle yaz</h2>
          <Arrow className="group-open:rotate-180" />
        </summary>
        <div className="space-y-5 border-t border-neutral-200 p-4">
          <TextField field="seoTitle" max={EDITOR_LIMITS.seoTitle} placeholder={autoTitle} hint={`Boşsa otomatik başlık kullanılır. Sonuna “| Funda 1959” kendiliğinden eklenir; arama sonucunda yaklaşık ${TITLE_SHOWN} karakter görünür.`} />
          <TextField field="seoDescription" max={EDITOR_LIMITS.seoDescription} rows={3} placeholder={autoDescription} hint={`Boşsa otomatik açıklama kullanılır. Arama sonucunda yaklaşık ${DESCRIPTION_SHOWN} karakter görünür.`} />
          <TextField field="imageAlt" max={EDITOR_LIMITS.imageAlt} placeholder={name} hint="Görseller sekmesindeki alanın aynısıdır. Boşsa ürün adı kullanılır." />
        </div>
      </details>
    </div>
  );
}
