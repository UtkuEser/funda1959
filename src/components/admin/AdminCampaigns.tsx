"use client";

import { useState } from "react";
import Image from "next/image";
import type { Campaign, NewCampaignInput } from "@/lib/campaigns";
import {
  CAMPAIGN_STATUS_LABEL_TR,
  getCampaignStatus,
  istanbulDateInputValue,
  istanbulDateTimeToISO,
  istanbulTimeInputValue,
  nowInIstanbul,
} from "@/lib/campaigns";
import { FOUR_FOR_THREE_CAMPAIGN } from "@/lib/campaigns/offer";
import { campaignPageByKey } from "@/lib/campaigns/pages";
import { ProductPicker } from "@/components/admin/ProductPicker";
import { Panel, Table, TableWrap, Th, Td, Row, EmptyRow, Badge } from "@/components/admin/ui";

type Branch = { id: string; name: string };

/** which products each campaign covers (campaign id -> product ids) */
type Selections = {
  /** false: the database update that stores them (0027) isn't applied yet */
  ready: boolean;
  byCampaign: Record<string, string[]>;
};

type Reply = { ok?: boolean; campaigns?: Campaign[]; selections?: Selections; error?: string };

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && new Set([...a, ...b]).size === a.length;

/** What choosing products does for this campaign — said next to the list, so nothing is promised that isn't so. */
function selectionNote(seedKey: string | null | undefined): string {
  if (seedKey === FOUR_FOR_THREE_CAMPAIGN) {
    return "İndirim, sepet hatırlatmaları ve kampanya sayfası yalnızca burada seçili ürünler için geçerlidir. Hiç ürün seçili değilse indirim uygulanmaz.";
  }
  if (campaignPageByKey(seedKey)) {
    return "Seçtiğiniz ürünler kampanyanın sayfasında listelenir. Hiç ürün seçilmezse sayfa kendi listesini gösterir. Bu kampanya sepette indirim oluşturmaz.";
  }
  return "Seçim kampanyayla birlikte kaydedilir. Bu kampanyanın ayrı bir ürün sayfası yoktur ve sepette indirim oluşturmaz.";
}

const TR_MONTHS_SHORT = [
  "Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara",
];

function istanbulDateParts(iso: string): { day: number; month: number } {
  const [, m, d] = istanbulDateInputValue(iso).split("-").map(Number);
  return { day: d, month: m };
}

function formatRange(startAt: string, endAt: string): string {
  const a = istanbulDateParts(startAt);
  const b = istanbulDateParts(endAt);
  if (a.month === b.month) return `${a.day}–${b.day} ${TR_MONTHS_SHORT[a.month - 1]}`;
  return `${a.day} ${TR_MONTHS_SHORT[a.month - 1]} – ${b.day} ${TR_MONTHS_SHORT[b.month - 1]}`;
}

/**
 * Live preview for the "Görsel" field. Keyed by path from the caller so a
 * new path remounts this (fresh `failed` state) instead of needing an
 * effect to reset it.
 */
function CampaignImagePreview({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  const trimmed = src.trim();

  if (!trimmed) {
    return <p className="text-[11.5px] text-neutral-400">Görsel eklenmezse varsayılan kampanya görseli kullanılır.</p>;
  }
  if (failed) {
    return <p className="text-[11.5px] text-neutral-400">Görsel bulunamadı — public path&apos;i kontrol edin.</p>;
  }
  return (
    <div className="relative h-16 w-24 overflow-hidden rounded-md border border-neutral-200 bg-neutral-50">
      <Image
        src={trimmed}
        alt="Kampanya görseli önizleme"
        fill
        sizes="96px"
        className="object-cover"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

type FormState = {
  title: string;
  description: string;
  image: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  ctaLabel: string;
  ctaHref: string;
  active: boolean;
  branchTarget: "all" | string[];
  priority: number;
};

function blankForm(nextPriority: number): FormState {
  const { date } = nowInIstanbul();
  const [y, m, d] = date.split("-").map(Number);
  const end = new Date(y, m - 1, d + 7);
  const endDate = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
  return {
    title: "",
    description: "",
    image: "",
    startDate: date,
    startTime: "09:00",
    endDate,
    endTime: "23:59",
    ctaLabel: "İncele",
    ctaHref: "",
    active: true,
    branchTarget: "all",
    priority: nextPriority,
  };
}

function formFromCampaign(c: Campaign): FormState {
  return {
    title: c.title,
    description: c.description,
    image: c.image,
    startDate: istanbulDateInputValue(c.startAt),
    startTime: istanbulTimeInputValue(c.startAt),
    endDate: istanbulDateInputValue(c.endAt),
    endTime: istanbulTimeInputValue(c.endAt),
    ctaLabel: c.ctaLabel,
    ctaHref: c.ctaHref,
    active: c.active,
    branchTarget: c.branchIds,
    priority: c.priority,
  };
}

/** A date and time left as they were keep the stored instant to the second (…23:59:59), whatever else is saved. */
function instantOf(date: string, time: string, stored: string | null): string {
  return stored !== null && date === istanbulDateInputValue(stored) && time === istanbulTimeInputValue(stored) ? stored : istanbulDateTimeToISO(date, time);
}

function validateForm(f: FormState): string | null {
  if (!f.title.trim()) return "Başlık boş olamaz.";
  const start = istanbulDateTimeToISO(f.startDate, f.startTime);
  const end = istanbulDateTimeToISO(f.endDate, f.endTime);
  if (Date.parse(end) <= Date.parse(start)) return "Bitiş tarihi başlangıçtan sonra olmalı.";
  if (!Number.isFinite(f.priority)) return "Sıra sayısal olmalı.";
  if (f.branchTarget !== "all" && f.branchTarget.length === 0) return "En az bir şube seçin ya da Tüm Şubeler'i işaretleyin.";
  return null;
}

export function AdminCampaigns({
  initialCampaigns,
  initialSelections,
  canManage,
  branches,
}: {
  initialCampaigns: Campaign[];
  /** null: could not be read — the selection can't be changed until the page is loaded again */
  initialSelections: Selections | null;
  canManage: boolean;
  branches: Branch[];
}) {
  const [campaigns, setCampaigns] = useState<Campaign[]>(initialCampaigns);
  const [selections, setSelections] = useState<Selections | null>(initialSelections);
  /** the products chosen in the open form, and the ones stored when it was opened */
  const [chosen, setChosen] = useState<string[]>([]);
  const [storedChoice, setStoredChoice] = useState<string[]>([]);
  const [editing, setEditing] = useState<Campaign | "new" | null>(null);
  const [form, setForm] = useState<FormState>(blankForm(1));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const now = new Date();
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name.replace("Funda 1959 ", "") ?? id;

  const countLabel = (c: Campaign) => {
    const n = selections?.byCampaign[c.id]?.length ?? 0;
    if (n > 0) return `${n} ürün`;
    if (c.seedKey === FOUR_FOR_THREE_CAMPAIGN) return "Ürün yok";
    return campaignPageByKey(c.seedKey) ? "Otomatik" : "—";
  };

  const openNew = () => {
    const nextPriority = campaigns.length > 0 ? Math.max(...campaigns.map((c) => c.priority)) + 1 : 1;
    setForm(blankForm(nextPriority));
    setChosen([]);
    setStoredChoice([]);
    setFormError(null);
    setEditing("new");
  };
  const openEdit = (c: Campaign) => {
    const ids = selections?.byCampaign[c.id] ?? [];
    setForm(formFromCampaign(c));
    setChosen(ids);
    setStoredChoice(ids);
    setFormError(null);
    setEditing(c);
  };
  const choiceChanged = !sameIds(chosen, storedChoice);
  const close = () => {
    setEditing(null);
    setFormError(null);
  };
  const cancel = () => {
    if (choiceChanged && !window.confirm("Ürün seçimindeki değişiklikler kaydedilmedi. Kapatılsın mı?")) return;
    close();
  };

  /** The lists after a change; false when the change was made but the lists couldn't be read back. */
  const applyReply = (data: Reply): boolean => {
    if (!data.campaigns || !data.selections) return false;
    setCampaigns(data.campaigns);
    setSelections(data.selections);
    return true;
  };

  const submit = async () => {
    const err = validateForm(form);
    if (err) {
      setFormError(err);
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload: { id?: string; updatedAt?: string; productIds?: string[] } & NewCampaignInput = {
      ...(editing !== "new" && editing ? { id: editing.id, updatedAt: editing.updatedAt } : {}),
      // only a changed selection is sent: saving another field never touches it
      ...(choiceChanged ? { productIds: chosen } : {}),
      title: form.title.trim(),
      description: form.description.trim(),
      image: form.image.trim(),
      startAt: instantOf(form.startDate, form.startTime, editing === "new" || !editing ? null : editing.startAt),
      endAt: instantOf(form.endDate, form.endTime, editing === "new" || !editing ? null : editing.endAt),
      ctaLabel: form.ctaLabel.trim(),
      ctaHref: form.ctaHref.trim(),
      active: form.active,
      branchIds: form.branchTarget,
      priority: Number(form.priority),
    };
    try {
      const res = await fetch("/api/admin/campaigns", {
        method: editing === "new" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as Reply;
      if (res.ok && data.ok) {
        const done = editing === "new" ? "Kampanya oluşturuldu." : "Kampanya güncellendi.";
        setFeedback({ tone: "ok", text: applyReply(data) ? done : `${done} Liste yenilenemedi; sayfayı yenileyin.` });
        close();
      } else {
        setFormError(data.error ?? "Kaydedilemedi.");
      }
    } catch {
      setFormError("Kaydedilemedi.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("Bu kampanyayı silmek istediğinize emin misiniz?")) return;
    try {
      const res = await fetch(`/api/admin/campaigns?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as Reply;
      if (res.ok && data.ok) {
        setFeedback({ tone: "ok", text: applyReply(data) ? "Kampanya silindi." : "Kampanya silindi. Liste yenilenemedi; sayfayı yenileyin." });
      } else {
        setFeedback({ tone: "err", text: data.error ?? "Silinemedi." });
      }
    } catch {
      setFeedback({ tone: "err", text: "Silinemedi." });
    }
  };

  const toggleBranch = (id: string) => {
    setForm((f) => {
      const current = f.branchTarget === "all" ? [] : f.branchTarget;
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      return { ...f, branchTarget: next };
    });
  };

  const inputClass =
    "h-9 w-full rounded border border-neutral-300 bg-white px-2.5 text-[13px] text-neutral-900 focus:border-neutral-900 focus:outline-none";
  const labelClass = "mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-neutral-500";

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        {feedback ? (
          <span
            role="status"
            className={`text-[12.5px] font-medium ${feedback.tone === "err" ? "text-neutral-900 underline" : "text-neutral-500"}`}
          >
            {feedback.text}
          </span>
        ) : (
          <span />
        )}
        {canManage && (
          <button
            type="button"
            onClick={openNew}
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-neutral-700"
          >
            + Yeni Kampanya
          </button>
        )}
      </div>

      <Panel>
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>Kampanya</Th>
                <Th>Süre</Th>
                <Th>Şube</Th>
                {selections?.ready && <Th>Ürün</Th>}
                <Th>Durum</Th>
                <Th align="right">Sıra</Th>
                <Th>İşlem</Th>
              </tr>
            </thead>
            <tbody>
              {campaigns.length === 0 && <EmptyRow cols={selections?.ready ? 7 : 6}>Henüz kampanya yok.</EmptyRow>}
              {campaigns.map((c) => {
                const status = getCampaignStatus(c, now);
                return (
                  <Row key={c.id}>
                    <Td className="font-medium">{c.title}</Td>
                    <Td>{formatRange(c.startAt, c.endAt)}</Td>
                    <Td>{c.branchIds === "all" ? "Tüm Şubeler" : c.branchIds.map(branchName).join(", ")}</Td>
                    {selections?.ready && <Td className="whitespace-nowrap tabular-nums">{countLabel(c)}</Td>}
                    <Td>
                      <Badge strong={status === "ACTIVE"}>{CAMPAIGN_STATUS_LABEL_TR[status]}</Badge>
                    </Td>
                    <Td align="right" className="tabular-nums">{c.priority}</Td>
                    <Td>
                      {canManage ? (
                        <div className="flex items-center gap-3">
                          <button type="button" onClick={() => openEdit(c)} className="text-[12.5px] font-semibold text-neutral-700 underline hover:text-neutral-900">
                            Düzenle
                          </button>
                          {/* the cart's discount belongs to this record: it is switched off (Pasif), never deleted */}
                          {c.seedKey !== FOUR_FOR_THREE_CAMPAIGN && (
                            <button type="button" onClick={() => remove(c.id)} className="text-[12.5px] font-semibold text-neutral-400 underline hover:text-neutral-900">
                              Sil
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[12px] text-neutral-400">—</span>
                      )}
                    </Td>
                  </Row>
                );
              })}
            </tbody>
          </Table>
        </TableWrap>
      </Panel>

      {editing && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" role="dialog" aria-modal="true" aria-labelledby="kampanya-formu">
          <div className="flex h-full w-full max-w-xl flex-col border-l border-neutral-200 bg-white">
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 id="kampanya-formu" className="text-[15px] font-semibold text-neutral-900">
                  {editing === "new" ? "Yeni Kampanya" : "Kampanyayı Düzenle"}
                </h2>
                <button type="button" onClick={cancel} aria-label="Kapat" className="text-neutral-400 hover:text-neutral-900">
                  ✕
                </button>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className={labelClass}>Başlık</label>
                  <input className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
                </div>
                <div>
                  <label className={labelClass}>Kısa Açıklama</label>
                  <textarea
                    className={`${inputClass} h-auto py-2`}
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelClass}>Görsel</label>
                  <input
                    className={inputClass}
                    placeholder="/home/campaigns/funda-puan.webp"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={form.image}
                    onChange={(e) => setForm({ ...form, image: e.target.value })}
                  />
                  <div className="mt-2">
                    <CampaignImagePreview key={form.image.trim()} src={form.image} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Başlangıç Tarihi</label>
                    <input type="date" className={inputClass} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelClass}>Başlangıç Saati</label>
                    <input type="time" className={inputClass} value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelClass}>Bitiş Tarihi</label>
                    <input type="date" className={inputClass} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelClass}>Bitiş Saati</label>
                    <input type="time" className={inputClass} value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>CTA Metni</label>
                    <input className={inputClass} value={form.ctaLabel} onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelClass}>CTA Linki</label>
                    <input
                      className={inputClass}
                      placeholder="/lezzetlerimiz"
                      inputMode="url"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={form.ctaHref}
                      onChange={(e) => setForm({ ...form, ctaHref: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClass}>Şube Hedefi</label>
                  <label className="flex items-center gap-2 py-1 text-[13px] text-neutral-800">
                    <input
                      type="checkbox"
                      checked={form.branchTarget === "all"}
                      onChange={(e) => setForm({ ...form, branchTarget: e.target.checked ? "all" : [] })}
                    />
                    Tüm Şubeler
                  </label>
                  {form.branchTarget !== "all" && (
                    <div className="ml-1 mt-1 space-y-1 border-l border-neutral-200 pl-3">
                      {branches.map((b) => (
                        <label key={b.id} className="flex items-center gap-2 text-[13px] text-neutral-700">
                          <input
                            type="checkbox"
                            checked={form.branchTarget !== "all" && form.branchTarget.includes(b.id)}
                            onChange={() => toggleBranch(b.id)}
                          />
                          {b.name.replace("Funda 1959 ", "")}
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Gösterim Sırası</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      className={inputClass}
                      value={form.priority}
                      onChange={(e) => setForm({ ...form, priority: Math.floor(Number(e.target.value) || 0) })}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Durum</label>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, active: !form.active })}
                      aria-pressed={form.active}
                      className={`h-9 w-full rounded border px-2.5 text-[13px] font-medium ${
                        form.active ? "border-neutral-900 text-neutral-900" : "border-neutral-300 text-neutral-400"
                      }`}
                    >
                      {form.active ? "Aktif" : "Pasif"}
                    </button>
                  </div>
                </div>

                <div className="border-t border-neutral-200 pt-3.5">
                  {selections?.ready ? (
                    <>
                      <ProductPicker label="Kampanyaya Dahil Ürünler" selected={chosen} saved={storedChoice} onChange={setChosen} />
                      <p className="mt-2 text-[12px] leading-relaxed text-neutral-500">
                        {selectionNote(editing === "new" ? null : editing.seedKey)} Seçim yalnızca kampanyayı etkiler; ürünlerin fiyatı, stoğu, kategorisi ve
                        bilgileri değişmez.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className={labelClass}>Kampanyaya Dahil Ürünler</p>
                      <p className="rounded border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] leading-relaxed text-neutral-700">
                        {selections === null
                          ? "Ürün seçimi şu an okunamadı; sayfayı yenileyin. Kampanyanın diğer bilgilerini kaydetmek seçimi değiştirmez."
                          : `Ürün seçimi için veritabanı güncellemesi (0027) henüz uygulanmadı.${
                              editing !== "new" && editing.seedKey === FOUR_FOR_THREE_CAMPAIGN ? " O zamana kadar 4 Al 3 Öde, Kase Tatlıları kategorisindeki bütün ürünlerde geçerlidir." : ""
                            }`}
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* always in reach: the product list can be long */}
            <div className="border-t border-neutral-200 bg-white px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              {formError && (
                <p role="alert" className="mb-3 rounded border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-900">
                  {formError}
                </p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={cancel} className="min-h-[36px] rounded-md border border-neutral-300 px-3 py-1.5 text-[12.5px] font-semibold text-neutral-700 hover:bg-neutral-50">
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={submit}
                  disabled={saving}
                  className="min-h-[36px] rounded-md bg-neutral-900 px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-neutral-700 disabled:bg-neutral-300"
                >
                  {saving ? "Kaydediliyor…" : "Kaydet"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
