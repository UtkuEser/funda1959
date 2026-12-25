"use client";

import { useId } from "react";
import { DETAIL_LIMITS, LACTOSE_LABEL, type LactoseInfo } from "@/lib/catalog/allergens";
import { EDITOR_LIMITS, NEW_PRODUCT, type EditorAllergens } from "@/lib/catalog/editor-fields";
import { PRODUCT_LIMITS } from "@/lib/catalog/rules";
import { ProductAllergenSection } from "@/components/product/ProductAllergenSection";
import { Panel } from "../ui";
import { AllergenPicker } from "./AllergenPicker";
import { areaClass, Choice, FieldNotes, labelClass, TextField } from "./controls";
import { useEditor } from "./context";

export function ContentTab() {
  const { draft, base } = useEditor();
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <div className="space-y-5">
        <Panel title="İçindekiler">
          <div className="p-4">
            <TextField
              bare
              field="ingredients"
              max={DETAIL_LIMITS.ingredientsMax}
              rows={5}
              placeholder="Ürünün içerdiği malzemeler, etiketteki sırayla"
              hint="İçindekilerden alerjen tahmin edilmez; alerjenleri aşağıda ayrıca seçin."
            />
          </div>
        </Panel>
        <AllergensPanel />
        <Panel title="Saklama ve bilgilendirme">
          <div className="space-y-5 p-4">
            <TextField field="storageInfo" max={EDITOR_LIMITS.storageInfo} rows={3} hint="“Saklama & Tüketim” bölümünde görünür. Boşsa sitenin genel saklama cümlesi gösterilir." />
            <TextField field="infoNote" max={EDITOR_LIMITS.infoNote} rows={3} hint="Yalnız bu ürüne ait bilgiler; “Ürün Bilgilendirmesi” başlığıyla görünür. Boşsa bölüm gösterilmez." />
          </div>
        </Panel>
      </div>
      <div>
        <p className={`${labelClass} mb-1.5`}>Müşteri böyle görür</p>
        <div className="rounded-lg border border-neutral-200 bg-cream-light p-4">
          <ProductAllergenSection ingredients={draft.ingredients ?? ""} info={draft.allergens} legacyNote={draft.allergenNote ?? ""} />
        </div>
        {base.allergenNote && (
          <div className="mt-4">
            <TextField field="allergenNote" max={PRODUCT_LIMITS.allergensMax} rows={2} hint="Yalnız “Alerjen uyarısı” boşsa uyarı olarak gösterilir. Silebilir veya uyarı alanına taşıyabilirsiniz." />
          </div>
        )}
      </div>
    </div>
  );
}

function AllergensPanel() {
  const { draft, base, change, locked, support } = useEditor();
  const id = useId();
  const a = draft.allergens;
  const disabled = locked("allergens");
  const set = (next: EditorAllergens) => change({ allergens: next });
  const chosen = a.contains.length + a.mayContain.length + a.customContains.length + a.customMayContain.length > 0 || a.lactose !== null;
  const declared = a.status === "declared";

  return (
    <Panel title="Alerjenler">
      <div data-field="allergens" className="space-y-4 p-4">
        <div>
          <Choice
            name="Alerjen bilgisi"
            value={a.status}
            disabled={disabled}
            options={[
              { value: "unknown", label: "Henüz girilmedi" },
              { value: "declared", label: "Alerjen bilgisi girildi" },
            ]}
            onChange={(status) => {
              if (status === "declared") return set({ ...a, status });
              if (chosen && !window.confirm("Seçili alerjenler kaldırılacak ve üründe “alerjen bilgisi henüz girilmedi” yazacak. Devam edilsin mi?")) return;
              // the written warning stands on its own and stays
              set({ ...NEW_PRODUCT.allergens, warning: a.warning });
            }}
          />
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-neutral-500">
            “Henüz girilmedi” seçiliyken üründe alerjen bilgisinin eklenmediği yazar; ürün hiçbir zaman alerjensiz gösterilmez. Hiçbir alerjen
            seçilmeden “girildi” kaydedilirse “Bu ürün için alerjen bildirilmemiştir.” yazar.
          </p>
        </div>
        {declared && (
          <>
            <AllergenPicker level="contains" value={a} stored={base.allergens} onChange={set} disabled={disabled} ownLocked={!support.full} />
            <AllergenPicker level="may" value={a} stored={base.allergens} onChange={set} disabled={disabled} ownLocked={!support.full} />
            <div>
              <p className={`${labelClass} mb-1`}>
                Laktoz <span className="font-medium normal-case tracking-normal">(süt alerjeninden ayrı bilgi)</span>
              </p>
              <Choice
                name="Laktoz"
                value={a.lactose ?? ""}
                disabled={disabled}
                options={[
                  { value: "", label: "Belirtilmedi" },
                  { value: "contains", label: LACTOSE_LABEL.contains },
                  { value: "free", label: LACTOSE_LABEL.free },
                ]}
                onChange={(v) => set({ ...a, lactose: (v || null) as LactoseInfo })}
              />
            </div>
          </>
        )}
        <div>
          <label htmlFor={`${id}-w`} className={`${labelClass} mb-1`}>
            Alerjen uyarısı <span className="font-medium normal-case tracking-normal">(isteğe bağlı)</span>
          </label>
          <textarea
            id={`${id}-w`}
            rows={2}
            className={areaClass}
            maxLength={DETAIL_LIMITS.warningMax}
            value={a.warning ?? ""}
            disabled={disabled}
            placeholder="Örn. Ürünlerimiz fındık ve susam kullanılan bir mutfakta hazırlanmaktadır."
            onChange={(e) => set({ ...a, warning: e.target.value || null })}
          />
        </div>
        <FieldNotes field="allergens" />
      </div>
    </Panel>
  );
}
