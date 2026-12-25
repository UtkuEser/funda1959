"use client";

import { useId, useState } from "react";
import { DETAIL_LIMITS } from "@/lib/catalog/allergens";
import { EDITOR_LIMITS, sizesOf, withCategory } from "@/lib/catalog/editor-fields";
import { EDITOR_FIELD, type EditorTab } from "@/lib/catalog/editor-words";
import { PRODUCT_LIMITS, publishProblems } from "@/lib/catalog/rules";
import { MAIN_CATEGORIES, PRODUCT_SUB_CATEGORIES, productCategoryId, subCategory } from "@/lib/catalog/taxonomy";
import { Panel } from "../ui";
import { FieldNotes, inputClass, labelClass, SwitchField, TextField } from "./controls";
import { useEditor } from "./context";

export function GeneralTab() {
  const { meta } = useEditor();
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <Panel title="Ürün">
        <div className="space-y-5 p-4">
          <TextField
            field="name"
            max={PRODUCT_LIMITS.nameMax}
            hint={meta?.slugLocked ? <>Ürün sayfasının adresi sabittir, ad değişse de değişmez: /urunler/{meta.slug}</> : "Ürün sayfasının adresi addan oluşur; ürün ilk kez yayınlandıktan sonra ad değişse de adres değişmez."}
          />
          <CategoryFields />
          <TextField field="shortDescription" max={PRODUCT_LIMITS.shortMax} rows={2} hint="Ürün sayfasında adın altındaki açıklamanın ilk cümlesidir. Boşsa gösterilmez." />
          <TextField field="longDescription" max={EDITOR_LIMITS.longDescription} rows={6} hint="Kısa açıklamadan sonra gelir; satır atlayarak paragraf açabilirsiniz." />
        </div>
      </Panel>
      <div className="space-y-5">
        <PublishPanel />
        <Panel title="Listelerdeki yeri">
          <div className="space-y-2 p-4">
            <DisplayOrder />
            <div className="divide-y divide-neutral-100">
              <SwitchField field="isNew" hint="Yeni ürün olarak işaretler." />
              <SwitchField field="isGift" hint="Hediyelikler sayfasında da listelenir." />
            </div>
          </div>
        </Panel>
        <Panel title="Kayıt bilgisi">
          <div className="p-4">
            <TextField field="productCode" max={DETAIL_LIMITS.codeMax} placeholder="Örn. KP-014" hint="Excel ile güncellemede ürünü eşleştirir. Müşteri görmez." />
          </div>
        </Panel>
      </div>
    </div>
  );
}

/** The main category narrows the list; what is stored is the sub-category. */
function CategoryFields() {
  const { draft, change, locked, errors } = useEditor();
  const id = useId();
  const chosen = productCategoryId(draft.categorySlug);
  const [typed, setMain] = useState("");
  const main = (chosen && subCategory(chosen)?.mainId) || typed;
  const subs = PRODUCT_SUB_CATEGORIES.filter((s) => s.mainId === main);
  const set = (slug: string | null) => change({ categorySlug: slug, options: withCategory(draft.options, slug) });
  const disabled = locked("categorySlug");
  return (
    <div data-field="categorySlug">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-m`} className={`${labelClass} mb-1`}>
            Ana kategori
          </label>
          <select
            id={`${id}-m`}
            className={inputClass}
            value={main}
            disabled={disabled}
            onChange={(e) => {
              setMain(e.target.value);
              const inside = PRODUCT_SUB_CATEGORIES.filter((s) => s.mainId === e.target.value);
              set(inside.length === 1 ? inside[0].id : null);
            }}
          >
            <option value="">Seçin</option>
            {MAIN_CATEGORIES.filter((m) => PRODUCT_SUB_CATEGORIES.some((s) => s.mainId === m.id)).map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-s`} className={`${labelClass} mb-1`}>
            Alt kategori
          </label>
          <select
            id={`${id}-s`}
            className={inputClass}
            value={chosen ?? ""}
            disabled={disabled || !main}
            aria-invalid={errors.categorySlug ? true : undefined}
            aria-describedby={`${id}-n`}
            onChange={(e) => set(e.target.value || null)}
          >
            <option value="">{main ? "Seçin" : "Önce ana kategori"}</option>
            {subs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <FieldNotes field="categorySlug" id={`${id}-n`} hint="Kategori değişince fiyatlar ve seçenekler korunur." />
    </div>
  );
}

function DisplayOrder() {
  const { draft, change, locked, errors } = useEditor();
  const id = useId();
  return (
    <div data-field="displayOrder">
      <label htmlFor={id} className={`${labelClass} mb-1`}>
        {EDITOR_FIELD.displayOrder.label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className={`${inputClass} tabular-nums sm:w-[120px]`}
        value={draft.displayOrder ?? ""}
        placeholder="Otomatik"
        disabled={locked("displayOrder")}
        aria-invalid={errors.displayOrder ? true : undefined}
        aria-describedby={`${id}-n`}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
          change({ displayOrder: digits === "" ? null : Number(digits) });
        }}
      />
      <FieldNotes field="displayOrder" id={`${id}-n`} hint="Küçük numara önce gelir: 1 yazılan ürün bulunduğu listelerin başında görünür. Boş bırakılan ürünler numaralıların ardından, bugünkü sıralarında kalır." />
    </div>
  );
}

/** On the site or not, and what is still missing for it. */
function PublishPanel() {
  const { draft, base, meta, openTab } = useEditor();
  const problems = publishProblems({ categorySlug: draft.categorySlug, sizes: sizesOf(draft.options), branchStock: draft.branchStock });
  const missing: { text: string; tab: EditorTab }[] = [
    ...(draft.name.trim() ? [] : [{ text: "Ürün adı", tab: "genel" as const }]),
    ...(problems.categorySlug ? [{ text: "Kategori", tab: "genel" as const }] : []),
    // without a category the rules do not look at the prices yet
    ...(problems.sizes || !sizesOf(draft.options).some((s) => s.price !== null) ? [{ text: "Fiyat", tab: "fiyat" as const }] : []),
    ...(problems.branchStock ? [{ text: "Her şubenin stok durumu", tab: "siparis" as const }] : []),
  ];
  const now = !meta ? "Ürün henüz kaydedilmedi." : meta.status === "published" ? "Ürün şu an sitede." : meta.status === "draft" ? "Taslak: sitede görünmüyor." : "Yayından kaldırılmış: sitede görünmüyor.";
  return (
    <Panel title="Yayın durumu">
      <div className="px-4 py-2">
        <SwitchField field="published" label="Yayında" hint={now} />
        {base.published && !draft.published && (
          <p className="pb-2 text-[12px] font-medium text-neutral-900">Kaydedildiğinde sitede görünmeyecek ve yeni siparişe kapanacak. Verilmiş siparişler değişmez.</p>
        )}
        {!base.published && draft.published && missing.length === 0 && <p className="pb-2 text-[12px] font-medium text-neutral-900">Kaydedildiğinde sitede görünecek.</p>}
        {missing.length > 0 && (
          <div className="pb-2 text-[12px] leading-relaxed text-neutral-700">
            Yayınlamak için eksik:{" "}
            {missing.map((m, i) => (
              <span key={m.text}>
                {i > 0 && ", "}
                <button type="button" onClick={() => openTab(m.tab)} className="font-semibold text-neutral-900 underline underline-offset-2">
                  {m.text}
                </button>
              </span>
            ))}
            . Açıklama ve görsel isteğe bağlıdır.
          </div>
        )}
      </div>
    </Panel>
  );
}
