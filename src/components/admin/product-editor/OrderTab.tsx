"use client";

import type { ReactNode } from "react";
import { EDITOR_LIMITS } from "@/lib/catalog/editor-fields";
import { DELIVERY_WAY_LABEL, EDITOR_FIELD } from "@/lib/catalog/editor-words";
import { offersCakeExtras, offersNote } from "@/lib/data";
import { Panel } from "../ui";
import { Choice, FieldNotes, hintClass, SwitchField, TextField } from "./controls";
import { useEditor } from "./context";
import { shownKind } from "./shown";

export function OrderTab() {
  const { data, draft, change, locked } = useEditor();
  const kind = shownKind(draft);
  const cake = draft.categorySlug !== null && offersCakeExtras(kind, draft.categorySlug);
  return (
    <div className="space-y-5">
      <Panel title="Kişiselleştirme">
        <div className="divide-y divide-neutral-100 px-4 py-1">
          <SwitchField field="cakeMessage" hint="Açıkken müşteri ürün sayfasında pastanın üzerine yazılacak metni (en fazla 40 karakter) girebilir." />
          <AutoField field="card" auto={cake} hint="“Ek Seçenekler”de Kutlama Kartı çıkar; müşteri kartın mesajını da yazar (en fazla 250 karakter)." />
          <AutoField field="candle" auto={cake} hint="“Ek Seçenekler”de Mum Ekle çıkar." />
          <AutoField field="orderNote" auto={offersNote(kind, draft.cakeMessage)} hint="Müşteri bu ürün için kısa bir not yazabilir; not siparişte görünür." />
        </div>
      </Panel>

      <Panel title="Teslimat">
        <div className="space-y-5 p-4">
          <div data-field="deliveryType" className="space-y-2">
            <Choice
              name={EDITOR_FIELD.deliveryType.label}
              value={draft.deliveryType ?? "both"}
              disabled={locked("deliveryType")}
              options={(["both", "address", "pickup"] as const).map((value) => ({ value, label: DELIVERY_WAY_LABEL[value] }))}
              onChange={(v) => change({ deliveryType: v === "both" ? null : v })}
            />
            <FieldNotes field="deliveryType" hint="Bölge, saat, ücret ve en düşük sipariş tutarı kuralları aynı kalır. Sepette yalnızca adrese ve yalnızca mağazadan teslim edilen iki ürün birlikte sipariş edilemez." />
          </div>
          <TextField field="deliveryNote" max={EDITOR_LIMITS.deliveryNote} rows={3} hint="Ürün sayfasındaki “Teslimat Bilgileri” metni. Boşsa sitenin standart cümlesi gösterilir." />
        </div>
      </Panel>

      <Panel title={EDITOR_FIELD.branchStock.label}>
        <div data-field="branchStock" className="space-y-3 p-4">
          <ul className="space-y-2.5">
            {data.branches.map((b) => {
              const on = draft.branchStock[b.id];
              return (
                <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <span className="w-28 text-[13.5px] font-semibold text-neutral-900">{b.name}</span>
                  <Choice
                    name={`${b.name} stok durumu`}
                    value={on === undefined ? "" : on ? "on" : "off"}
                    disabled={locked("branchStock")}
                    options={[
                      { value: "on", label: "Aktif" },
                      { value: "off", label: "Pasif" },
                    ]}
                    onChange={(v) => change({ branchStock: { ...draft.branchStock, [b.id]: v === "on" } })}
                  />
                </li>
              );
            })}
          </ul>
          <FieldNotes field="branchStock" hint="“Şube Stokları” bölümündeki anahtarların aynısıdır. Aktif: bugün için sipariş alınabilir. Pasif: en erken yarına teslim edilir. Burada değiştirmediğiniz sürece şubelerin ayarına dokunulmaz." />
        </div>
      </Panel>

      <Panel title="Hazırlık süresi">
        <p className={`p-4 ${hintClass}`}>
          Ürüne ayrı bir hazırlık süresi girilmez: en erken teslim günü her şubenin stok durumundan hesaplanır (Aktif: bugün, Pasif: yarın). Böylece ürün ayarı şubenin kararını geçersiz kılmaz.
        </p>
      </Panel>
    </div>
  );
}

/** A field that follows the site's own rule until Merkez decides otherwise. */
function AutoField({ field, auto, hint }: { field: "card" | "candle" | "orderNote"; auto: boolean; hint: ReactNode }) {
  const { draft, change, locked } = useEditor();
  const value = draft[field];
  return (
    <div data-field={field} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-[200px] flex-1">
        <p className="text-[13.5px] font-semibold text-neutral-900">{EDITOR_FIELD[field].label}</p>
        <FieldNotes field={field} hint={hint} />
      </div>
      <Choice
        name={EDITOR_FIELD[field].label}
        value={value === null ? "auto" : value ? "on" : "off"}
        disabled={locked(field)}
        options={[
          { value: "auto", label: `Otomatik (${auto ? "açık" : "kapalı"})` },
          { value: "on", label: "Açık" },
          { value: "off", label: "Kapalı" },
        ]}
        onChange={(v) => change({ [field]: v === "auto" ? null : v === "on" })}
      />
    </div>
  );
}
