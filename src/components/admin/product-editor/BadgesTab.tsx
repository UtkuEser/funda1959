"use client";

import { useState } from "react";
import { sameValue } from "@/lib/catalog/editor-fields";
import { EDITOR_FIELD } from "@/lib/catalog/editor-words";
import { sortMarks } from "@/lib/catalog/tags";
import { ProductMarks } from "@/components/catalog/ProductMarks";
import { ProductBadgesFields } from "../ProductBadges";
import { Badge, Panel } from "../ui";
import { CheckChip, FieldNotes, hintClass, labelClass, linkButton } from "./controls";
import { useEditor } from "./context";
import { TagManager } from "./TagManager";

/** ids in one order, so a choice taken back is no change */
const toggled = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].sort());

export function BadgesTab() {
  const { draft, change, locked, support, errors, frozen, tags, setTags, photoUrl } = useEditor();
  const [managing, setManaging] = useState(false);
  const { badges, labelIds } = draft;
  const off = tags.flatMap((t) => (t.mark && !t.active ? [t.mark] : []));
  const shown = sortMarks((["chef", "world", "bestseller"] as const).filter((m) => !off.includes(m) && Boolean(badges[m])));
  const labels = tags.filter((t) => !t.mark && (t.active || labelIds.includes(t.id)));
  const photo = draft.imageId && photoUrl(draft.imageId);
  return (
    <div className="space-y-5">
      <Panel title={EDITOR_FIELD.badges.label}>
        <div data-field="badges" className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_200px]">
          <div className="space-y-2">
            {!support.country && (
              <p role="status" className="rounded border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] leading-relaxed text-neutral-800">
                Rozetler açılıp kapatılabilir. Ülke ve hikâye değişikliği ile koleksiyona yeni ürün eklemek veritabanı güncellemesinden (migration 0028) sonra açılır; o zamana kadar mevcut
                ülkeler aynen gösterilir.
              </p>
            )}
            <ProductBadgesFields
              value={{ ...badges, world: badges.world && { ...badges.world, note: badges.world.note ?? "" } }}
              onChange={(next) => {
                const world = next.world && { ...next.world, note: next.world.note || null };
                change({ badges: { ...next, world } });
              }}
              disabled={locked("badges")}
              off={off}
              countryMissing={Boolean(errors.badges && badges.world && !badges.world.country)}
            />
            <FieldNotes field="badges" hint="Birden fazla rozet birlikte seçilebilir." />
          </div>
          <div>
            <p className={`${labelClass} mb-1.5`}>Ürün kartında</p>
            <div className="relative aspect-square w-full max-w-[200px] overflow-hidden rounded-md bg-cream">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full items-center justify-center text-[12px] text-taupe">Kart görseli</span>
              )}
              <ProductMarks marks={shown} country={badges.world?.country ?? null} className="absolute left-2.5 top-2.5" />
            </div>
          </div>
        </div>
      </Panel>

      <Panel
        title={EDITOR_FIELD.labelIds.label}
        action={
          <button type="button" className={linkButton} aria-expanded={managing} onClick={() => setManaging((m) => !m)}>
            {managing ? "Etiket listesini kapat" : "Etiketleri yönet"}
          </button>
        }
      >
        <div data-field="labelIds" className="space-y-3 p-4">
          {labels.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {labels.map((t) => (
                <CheckChip key={t.id} checked={labelIds.includes(t.id)} disabled={locked("labelIds")} onChange={() => change({ labelIds: toggled(labelIds, t.id) })}>
                  {t.name}
                  {!t.active && <span className="text-neutral-500">(pasif)</span>}
                </CheckChip>
              ))}
            </div>
          ) : (
            <p className="text-[12.5px] text-neutral-600">Henüz yazı etiketi yok.</p>
          )}
          <FieldNotes field="labelIds" hint="Ürün görselinin üstünde küçük bir yazı olarak görünür. Birden fazla seçilirse listedeki ilk etkin etiket gösterilir." />
          {managing && <TagManager tags={tags} disabled={frozen} onTags={setTags} />}
        </div>
      </Panel>

      <Campaigns />
    </div>
  );
}

function Campaigns() {
  const { data, draft, base, change, locked, support } = useEditor();
  const disabled = locked("campaignIds");
  return (
    <Panel title={EDITOR_FIELD.campaignIds.label}>
      <div data-field="campaignIds">
        {data.campaigns.length === 0 && <p className="p-4 text-[12.5px] text-neutral-600">Kampanya yok. Kampanyalar “Kampanyalar” bölümünden eklenir.</p>}
        <ul className="divide-y divide-neutral-200">
          {data.campaigns.map((c) => {
            const on = draft.campaignIds.includes(c.id);
            const first = on && c.chosen === 0 && !base.campaignIds.includes(c.id);
            return (
              <li key={c.id}>
                <label className={`flex items-start gap-3 px-4 py-3 ${disabled ? "cursor-not-allowed" : "cursor-pointer hover:bg-neutral-50"}`}>
                  <input
                    type="checkbox"
                    className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-neutral-900"
                    checked={on}
                    disabled={disabled}
                    onChange={() => change({ campaignIds: toggled(draft.campaignIds, c.id) })}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold text-neutral-900">
                      {c.title} <Badge strong={c.running}>{c.status}</Badge>
                    </span>
                    <span className={`mt-0.5 block ${hintClass}`}>{c.note}</span>
                    {first && (
                      <span className="mt-1 block text-[12px] font-medium text-neutral-900">
                        Bu kampanyada henüz seçili ürün yok. Kaydedildiğinde kampanya yalnızca seçili ürünleri kapsar; diğer ürünleri de seçmeyi unutmayın (Kampanyalar bölümü).
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        <div className="border-t border-neutral-200 px-4 py-3">
          <FieldNotes
            field="campaignIds"
            hint={
              support.campaigns
                ? "Kampanyanın adı, tarihi ve şubeleri “Kampanyalar” bölümünde düzenlenir. Seçim ürünün fiyatını, stoğunu ve kategorisini değiştirmez."
                : "Kampanyalara ürün seçimi için migration 0027 bekleniyor. O zamana kadar 4 Al 3 Öde, Kase Tatlıları'nın tamamında geçerlidir."
            }
          />
          {!sameValue(draft.campaignIds, base.campaignIds) && <p className="mt-1 text-[12px] font-medium text-neutral-900">Kampanya seçimi değişti; kaydedince geçerli olur.</p>}
        </div>
      </div>
    </Panel>
  );
}
