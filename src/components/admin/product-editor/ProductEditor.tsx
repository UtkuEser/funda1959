"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  changedFields,
  checkEditorChanges,
  NEW_PRODUCT,
  pickFields,
  sameValue,
  UPDATE_FIELDS,
  type EditorErrors,
  type EditorField,
  type EditorFields,
  type EditorMeta,
  type EditorState,
  type EditorSupport,
} from "@/lib/catalog/editor-fields";
import { EDITOR_FIELD, EDITOR_TABS, fieldText, type EditorNames, type EditorTab } from "@/lib/catalog/editor-words";
import type { ProductTag } from "@/lib/catalog/tags";
import { Badge } from "../ui";
import { useUnsavedWarning } from "../useUnsavedWarning";
import { BadgesTab } from "./BadgesTab";
import { ChangeHistory } from "./ChangeHistory";
import { ContentTab } from "./ContentTab";
import { EditorContext, type Editor, type EditorChange, type EditorData } from "./context";
import { linkButton, mainButton, smallButton } from "./controls";
import { GeneralTab } from "./GeneralTab";
import { OrderTab } from "./OrderTab";
import { PhotosTab } from "./PhotosTab";
import { previewOf, type PreviewProduct } from "./preview-data";
import { PreviewDialog } from "./PreviewDialog";
import { PricesTab } from "./PricesTab";
import { SeoTab } from "./SeoTab";

export type ProductEditorProps = {
  /** null: a new product */
  initial: EditorState | null;
  support: EditorSupport;
  tags: ProductTag[];
  data: EditorData;
};

const TAB_BODY: Record<EditorTab, () => ReactNode> = { genel: GeneralTab, icerik: ContentTab, fiyat: PricesTab, gorsel: PhotosTab, rozet: BadgesTab, siparis: OrderTab, seo: SeoTab };

/* -------------------------------------------------------------------------- */
/* the product on the screen                                                   */
/* -------------------------------------------------------------------------- */

type State = {
  meta: EditorMeta | null;
  /** as it is stored */
  base: EditorFields;
  /** as it is on the screen */
  draft: EditorFields;
  errors: EditorErrors;
  /** fields changed here that somebody else changed meanwhile: Merkez says which value stays */
  taken: EditorField[];
  revision: number;
};

type Action =
  | { type: "change"; fields: EditorChange }
  | { type: "refused"; errors: EditorErrors }
  /** stored values taken over whole: a finished save, "Vazgeç" */
  | { type: "stored"; state: EditorState | null }
  /** what is stored now, under the changes made here (`own`: this screen stored it, nobody else did) */
  | { type: "under"; state: EditorState; errors?: EditorErrors; own?: boolean }
  | { type: "resolved"; field: EditorField; keep: "mine" | "stored" };

function reduce(s: State, a: Action): State {
  switch (a.type) {
    case "change": {
      const fields = typeof a.fields === "function" ? a.fields(s.draft) : a.fields;
      const keys = Object.keys(fields) as EditorField[];
      if (keys.every((k) => sameValue(s.draft[k], fields[k]))) return s;
      const errors = { ...s.errors };
      for (const k of keys) delete errors[k];
      return { ...s, draft: { ...s.draft, ...fields }, errors };
    }
    case "refused":
      return { ...s, errors: a.errors };
    case "stored": {
      const base = a.state?.fields ?? s.base;
      return { meta: a.state?.meta ?? s.meta, base, draft: base, errors: {}, taken: [], revision: s.revision + 1 };
    }
    case "under": {
      const base = a.state.fields;
      const mine = changedFields(s.base, s.draft);
      const taken = a.own ? [] : mine.filter((k) => (s.taken.includes(k) || !sameValue(s.base[k], base[k])) && !sameValue(s.draft[k], base[k]));
      return { meta: a.state.meta, base, draft: { ...base, ...pickFields(s.draft, mine) }, errors: a.errors ?? {}, taken, revision: s.revision + 1 };
    }
    case "resolved":
      return {
        ...s,
        taken: s.taken.filter((k) => k !== a.field),
        ...(a.keep === "stored" ? { draft: { ...s.draft, [a.field]: s.base[a.field] }, revision: s.revision + 1 } : {}),
      };
  }
}

/** which tab something that can't be saved yet belongs to ("price:adet", "upload") */
const holdTab = (key: string): EditorTab => (key.startsWith("price:") ? "fiyat" : "gorsel");

type Answer = { ok?: boolean; state?: EditorState | null; duplicate?: boolean; error?: string; fields?: EditorErrors };

/** the product this screen just made: its own page opens with the word about it */
let justMade: string | null = null;

/* -------------------------------------------------------------------------- */

/**
 * "Ürün Ekle" and "Düzenle": every field of a product on seven tabs, one save.
 * A save sends only the fields that were changed, with the values the screen
 * was opened with; a field somebody else changed meanwhile is shown side by
 * side and never overwritten unseen (lib/catalog/editor.ts).
 */
export function ProductEditor({ initial, support, tags: firstTags, data }: ProductEditorProps) {
  const [s, dispatch] = useReducer(reduce, null, (): State => {
    const base = initial?.fields ?? NEW_PRODUCT;
    return { meta: initial?.meta ?? null, base, draft: base, errors: {}, taken: [], revision: 0 };
  });
  const { meta, base, draft, errors, taken, revision } = s;
  const [tab, setTab] = useState<EditorTab>("genel");
  const [holds, setHolds] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(() =>
    initial && initial.meta.id === justMade ? { ok: true, text: savedText(null, initial.meta) } : null,
  );
  const [tags, setTags] = useState(firstTags);
  const [uploaded, setUploaded] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewProduct | null>(null);
  // one id per screen: a double press or a repeated save makes one product, not two
  const [requestId] = useState(() => crypto.randomUUID());
  const top = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [opening, startOpening] = useTransition();
  useEffect(() => {
    justMade = null;
  }, []);

  const changed = changedFields(base, draft);
  const held = Object.entries(holds);
  useUnsavedWarning(changed.length > 0 || held.length > 0, "Kaydedilmemiş ürün değişiklikleri var. Ayrılırsanız kaybolacak. Devam edilsin mi?");

  const change = useCallback((fields: EditorChange) => {
    setNote(null);
    dispatch({ type: "change", fields });
  }, []);
  const hold = useCallback(
    (key: string, message: string | null) =>
      setHolds((cur) => {
        if ((cur[key] ?? null) === message) return cur;
        const next = { ...cur };
        if (message === null) delete next[key];
        else next[key] = message;
        return next;
      }),
    [],
  );
  const openTab = useCallback((next: EditorTab) => {
    setTab(next);
    // the tab row in sight, whatever the length of the tab before
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: "start" });
  }, []);
  const addPhoto = useCallback((id: string, url: string) => setUploaded((cur) => ({ ...cur, [id]: url })), []);

  const frozen = busy || opening;
  const images = meta?.images;
  const editor = useMemo(
    (): Editor => ({
      data, meta, support, base, draft, errors, change, frozen, hold, revision, openTab, tags, setTags, addPhoto,
      locked: (field) => frozen || (!support.full && UPDATE_FIELDS.has(field)),
      photoUrl: (id) => uploaded[id] ?? images?.[id] ?? null,
    }),
    [data, meta, support, base, draft, errors, change, frozen, hold, revision, openTab, tags, addPhoto, uploaded, images],
  );

  /** the first tab where something has to be put right, scrolled to the field */
  const showProblem = (found: EditorErrors) => {
    const field = (Object.keys(EDITOR_FIELD) as EditorField[]).filter((k) => found[k]).sort((a, b) => tabIndex(EDITOR_FIELD[a].tab) - tabIndex(EDITOR_FIELD[b].tab))[0];
    if (!field) return;
    setTab(EDITOR_FIELD[field].tab);
    requestAnimationFrame(() => document.querySelector(`#urun-${EDITOR_FIELD[field].tab} [data-field="${field}"]`)?.scrollIntoView({ block: "center" }));
  };

  const save = async () => {
    if (frozen) return;
    setNote(null);
    if (held.length > 0) {
      setTab(holdTab(held[0][0]));
      setNote({ ok: false, text: held[0][1] });
      return;
    }
    if (taken.length > 0) return setNote({ ok: false, text: "Önce başka bir ekranda değişen alanlar için seçiminizi yapın." });
    const to = pickFields(draft, changed);
    const checked = checkEditorChanges(base, meta ? to : { name: "", ...to });
    if (!checked.ok) {
      dispatch({ type: "refused", errors: checked.errors });
      setNote({ ok: false, text: checked.errors.form ?? "Kaydedilmedi. İşaretli alanları düzeltin." });
      showProblem(checked.errors);
      return;
    }
    // only spaces were typed or taken away: nothing to store
    const keys = changed.filter((k) => !sameValue(checked.to[k], base[k]));
    if (meta && keys.length === 0) {
      dispatch({ type: "stored", state: null });
      setNote({ ok: true, text: "Kaydedilecek bir değişiklik yok." });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/products/editor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(meta ? { id: meta.id, from: pickFields(base, keys), to: pickFields(draft, keys) } : { clientRequestId: requestId, to }),
      });
      const answer = (await res.json().catch(() => null)) as Answer | null;
      if (res.ok && answer?.ok && answer.state) {
        const { state } = answer;
        if (answer.duplicate && (Object.keys(checked.to) as EditorField[]).some((k) => !sameValue(checked.to[k], state.fields[k]))) {
          dispatch({ type: "under", state, own: true });
          setNote({ ok: false, text: "Ürün önceki denemede kaydedilmiş. O zamandan beri değiştirdikleriniz için yeniden “Kaydet”e basın." });
          return;
        }
        dispatch({ type: "stored", state });
        setNote({ ok: true, text: savedText(meta, state.meta) });
        startOpening(() => {
          if (!initial) {
            justMade = state.meta.id;
            router.replace(`/admin?section=product-edit&id=${encodeURIComponent(state.meta.id)}`);
          }
          // the pages the browser keeps for "back" (the list, this one) are read again
          router.refresh();
        });
        return;
      }
      const found = answer?.fields ?? {};
      if (answer?.state) dispatch({ type: "under", state: answer.state, errors: found });
      else dispatch({ type: "refused", errors: found });
      setNote({ ok: false, text: answer?.error ?? "Kaydedilemedi. Lütfen tekrar deneyin." });
      showProblem(found);
    } catch {
      setNote({ ok: false, text: "Bağlantı kurulamadı; kaydedilip kaydedilmediği bilinmiyor. Yazdıklarınız ekranda duruyor, tekrar kaydetmeyi deneyin." });
    } finally {
      setBusy(false);
    }
  };

  const undo = () => {
    if (!window.confirm("Kaydedilmemiş değişiklikler geri alınsın mı?")) return;
    dispatch({ type: "stored", state: null });
    setHolds({});
    setNote(null);
  };

  const openPreview = () => {
    const next = previewOf(editor);
    if (next) setPreview(next);
    else setNote({ ok: false, text: "Önizleme için önce kategori seçin ve en az bir fiyat girin." });
  };

  const names: EditorNames = {
    labels: Object.fromEntries(tags.map((t) => [t.id, t.name])),
    campaigns: Object.fromEntries(data.campaigns.map((c) => [c.id, c.title])),
    branches: Object.fromEntries(data.branches.map((b) => [b.id, b.name])),
  };
  const errorTabs = new Set([...(Object.keys(errors) as EditorField[]).flatMap((k) => (EDITOR_FIELD[k] ? [EDITOR_FIELD[k].tab] : [])), ...held.map(([k]) => holdTab(k))]);
  const changedTabs = new Set(changed.map((k) => EDITOR_FIELD[k].tab));

  const onTabKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = EDITOR_TABS[(tabIndex(tab) + step + EDITOR_TABS.length) % EDITOR_TABS.length].id;
    setTab(next);
    document.getElementById(`sekme-${next}`)?.focus();
  };

  return (
    <EditorContext.Provider value={editor}>
      <div ref={top} className="flex min-h-[calc(100dvh-14rem)] scroll-mt-[72px] flex-col">
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-[17px] font-semibold text-neutral-900">{base.name || "Yeni ürün"}</h2>
          {meta && <Badge strong={meta.status !== "published"}>{meta.status === "published" ? "Yayında" : meta.status === "draft" ? "Taslak" : "Yayından kaldırıldı"}</Badge>}
          {meta?.status === "published" && (
            <a href={`/urunler/${meta.slug}`} target="_blank" rel="noopener" className={linkButton}>
              Sitede aç
            </a>
          )}
        </div>

        {!support.full && (
          <p className="mb-4 rounded-md border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-800">
            Bazı alanlar veritabanı güncellemesinden (migration 0027, 0028, 0029) sonra açılır; altlarında yazar. Diğer alanlar şimdi de kaydedilir.
          </p>
        )}

        {taken.length > 0 && (
          <div role="alert" className="mb-4 space-y-3 rounded-md border border-neutral-900 bg-neutral-50 p-4">
            <p className="text-[13px] font-semibold text-neutral-900">Siz düzenlerken bu ürün başka bir ekranda da değiştirildi. Aynı alanlarda hangisi kalsın?</p>
            {taken.map((k) => (
              <div key={k} className="space-y-2 border-t border-neutral-200 pt-3 text-[13px]">
                <p className="font-semibold text-neutral-900">{EDITOR_FIELD[k].label}</p>
                <p className="break-words text-neutral-700">Kayıtlı: {fieldText(k, base, names)}</p>
                <p className="break-words text-neutral-700">Sizin yazdığınız: {fieldText(k, draft, names)}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={smallButton} onClick={() => dispatch({ type: "resolved", field: k, keep: "stored" })}>
                    Kayıtlı değeri al
                  </button>
                  <button type="button" className={smallButton} onClick={() => dispatch({ type: "resolved", field: k, keep: "mine" })}>
                    Benimkini koru
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div role="tablist" aria-label="Ürün bilgileri" onKeyDown={onTabKey} className="relative -mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-neutral-200 px-4 [scrollbar-width:thin] md:mx-0 md:px-0">
          {EDITOR_TABS.map((t) => {
            const on = t.id === tab;
            const mark = errorTabs.has(t.id) ? "düzeltilecek alan var" : changedTabs.has(t.id) ? "kaydedilmemiş değişiklik" : null;
            return (
              <button
                key={t.id}
                id={`sekme-${t.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={`urun-${t.id}`}
                tabIndex={on ? 0 : -1}
                onClick={(e) => {
                  setTab(t.id);
                  e.currentTarget.scrollIntoView({ block: "nearest", inline: "center" });
                }}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-[13px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-neutral-900 ${
                  on ? "border-neutral-900 font-semibold text-neutral-900" : "border-transparent font-medium text-neutral-600 hover:text-neutral-900"
                }`}
              >
                {t.label}
                {mark && (
                  <span title={mark} className={errorTabs.has(t.id) ? "rounded-full border border-neutral-900 px-1.5 text-[11px] font-semibold leading-4" : "h-1.5 w-1.5 rounded-full bg-neutral-900"}>
                    {errorTabs.has(t.id) && "!"}
                    <span className="sr-only">({mark})</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {EDITOR_TABS.map((t) => {
          const Body = TAB_BODY[t.id];
          return (
            <div key={t.id} id={`urun-${t.id}`} role="tabpanel" aria-labelledby={`sekme-${t.id}`} hidden={t.id !== tab}>
              <Body />
            </div>
          );
        })}

        {meta && (
          <div className="mb-6 mt-5">
            <ChangeHistory key={revision} productId={meta.id} />
          </div>
        )}

        <div data-save-bar className="sticky bottom-0 z-10 -mx-4 mt-auto border-t border-neutral-200 bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:-mx-6 md:px-6">
          <div aria-live="polite">
            {note && <p className={`mb-2 text-[12.5px] ${note.ok ? "font-medium text-neutral-900" : "font-medium text-neutral-900 underline decoration-neutral-400 underline-offset-2"}`}>{note.text}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="min-w-0 flex-1 basis-[200px] text-[12.5px] text-neutral-600 max-sm:line-clamp-2">
              {changed.length > 0 ? (
                <>
                  <span className="font-semibold text-neutral-900">Kaydedilmemiş {changed.length} değişiklik:</span> {changed.map((k) => EDITOR_FIELD[k].label).join(", ")}
                </>
              ) : meta ? (
                "Kaydedilmemiş değişiklik yok."
              ) : (
                "Yeni ürün, siz “Yayında” yapmadıkça taslak olarak kaydedilir ve sitede görünmez."
              )}
            </p>
            <div className="flex gap-2 max-sm:w-full">
              <button type="button" className={`${smallButton} max-sm:flex-1`} aria-label="Müşteri Görünümünü Önizle" onClick={openPreview}>
                <span className="max-sm:hidden">Müşteri Görünümünü </span>Önizle
              </button>
              <button type="button" className={`${smallButton} max-sm:flex-1`} disabled={busy || (changed.length === 0 && held.length === 0)} onClick={undo}>
                Vazgeç
              </button>
              <button type="button" className={`${mainButton} max-sm:flex-1`} disabled={frozen || (changed.length === 0 && held.length === 0)} onClick={() => void save()}>
                {busy ? "Kaydediliyor…" : "Kaydet"}
              </button>
            </div>
          </div>
        </div>
      </div>
      {preview && <PreviewDialog preview={preview} onClose={() => setPreview(null)} />}
    </EditorContext.Provider>
  );
}

const tabIndex = (tab: EditorTab) => EDITOR_TABS.findIndex((t) => t.id === tab);

function savedText(before: EditorMeta | null, after: EditorMeta): string {
  if (after.status === "published") return before?.status === "published" ? "Değişiklikler kaydedildi; site birkaç saniye içinde güncellenir." : "Kaydedildi ve yayına alındı; site birkaç saniye içinde güncellenir.";
  if (before?.status === "published") return "Kaydedildi; ürün artık sitede görünmüyor.";
  return before ? "Değişiklikler kaydedildi. Ürün sitede görünmüyor." : "Ürün taslak olarak kaydedildi. Yayınlamak için Genel Bilgiler sekmesinde “Yayında” anahtarını açın.";
}
