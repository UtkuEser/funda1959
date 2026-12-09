"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Panel } from "@/components/admin/ui";
import {
  formatMenuPrice,
  qrImageProblem,
  QR_IMAGE_RULES,
  QR_MENU_LIMITS,
  sectionSlug,
  type QrFieldErrors,
  type QrMenuAdminState,
  type QrMenuCategory,
  type QrMenuItem,
  type QrMenuSection,
} from "@/lib/qr-menu/rules";
import { QrCodePanel } from "./QrCodePanel";

/** What the server found when the page was opened (migration, bucket, environment). */
export type QrMenuSetup = { canSave: boolean; canUpload: boolean; notice: string | null };

type Props = {
  initial: QrMenuAdminState;
  setup: QrMenuSetup;
  menuUrl: string;
  menuUrlTemporary: boolean;
  previewPath: string;
};

type SendResult = { ok: true; state: QrMenuAdminState; savedId?: string } | { ok: false; error: string; fields?: QrFieldErrors };

/** One API call. Success only on the server's own 2xx + ok — never assumed. */
async function send(url: string, init: RequestInit): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    return { ok: false, error: "Sunucuya ulaşılamadı; kaydedilmedi. Bağlantınızı kontrol edip tekrar deneyin." };
  }
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    state?: QrMenuAdminState;
    savedId?: string;
    error?: string;
    fields?: QrFieldErrors;
  } | null;
  if (res.ok && data?.ok && data.state) return { ok: true, state: data.state, savedId: data.savedId };
  return { ok: false, error: data?.error ?? `Kaydedilemedi (HTTP ${res.status}).`, fields: data?.fields };
}

function newRequestId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

const move = <T,>(list: T[], index: number, delta: number): T[] => {
  const to = index + delta;
  if (to < 0 || to >= list.length) return list;
  const next = list.slice();
  [next[index], next[to]] = [next[to], next[index]];
  return next;
};

const sameOrder = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

const inputClass =
  "h-9 w-full rounded-md border border-neutral-300 bg-white px-2.5 text-[13.5px] text-neutral-900 focus:border-neutral-900 focus:outline-none disabled:bg-neutral-50";
const buttonClass =
  "inline-flex h-8 items-center rounded-md border border-neutral-300 bg-white px-3 text-[12.5px] font-medium text-neutral-800 hover:border-neutral-900 disabled:cursor-not-allowed disabled:opacity-50";
const primaryClass =
  "inline-flex h-9 items-center rounded-md bg-neutral-900 px-4 text-[13px] font-semibold text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-50";
const arrowClass =
  "flex h-7 w-7 items-center justify-center rounded border border-neutral-200 text-[12px] text-neutral-600 hover:border-neutral-900 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-30";
const darkArrowClass =
  "flex h-7 w-7 items-center justify-center rounded border border-white/30 text-[12px] text-white/80 hover:border-white hover:text-white disabled:cursor-not-allowed disabled:opacity-30";

/* -------------------------------------------------------------------------- */

/** One main category with its categories, in order; `section` null = categories without one. */
type Group = { section: QrMenuSection | null; categories: QrMenuCategory[] };

/** The categories grouped under their main categories (main categories in their order, then the unassigned). */
function groupCategories(sections: QrMenuSection[], categories: QrMenuCategory[]): Group[] {
  const known = new Set(sections.map((s) => s.id));
  const groups: Group[] = sections.map((s) => ({ section: s, categories: categories.filter((c) => c.sectionId === s.id) }));
  const loose = categories.filter((c) => !c.sectionId || !known.has(c.sectionId));
  if (loose.length > 0) groups.push({ section: null, categories: loose });
  return groups;
}

export function AdminQrMenu({ initial, setup, menuUrl, menuUrlTemporary, previewPath }: Props) {
  const [state, setState] = useState(initial);
  const [selectedId, setSelectedId] = useState<string | null>(initial.categories[0]?.id ?? null);
  // main categories / categories folded shut (all open by default: every item under its category)
  const [closedSections, setClosedSections] = useState<Set<string>>(() => new Set());
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [recent, setRecent] = useState<string | null>(null);
  const [secOrder, setSecOrder] = useState<string[] | null>(null);
  const [catOrder, setCatOrder] = useState<string[] | null>(null);
  const [itemOrder, setItemOrder] = useState<string[] | null>(null);
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [sectionDialog, setSectionDialog] = useState<QrMenuSection | "new" | null>(null);
  const [categoryDialog, setCategoryDialog] = useState<{ category: QrMenuCategory | null; sectionId: string | null } | null>(null);
  const [itemDialog, setItemDialog] = useState<QrMenuItem | "new" | null>(null);

  const selected = state.categories.find((c) => c.id === selectedId) ?? null;
  const itemsOf = (categoryId: string) => state.items.filter((i) => i.categoryId === categoryId);
  const selectedItems = selected ? itemsOf(selected.id) : [];
  const flip = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };

  const byIds = <T extends { id: string }>(ids: string[], list: T[]) => ids.map((id) => list.find((x) => x.id === id)).filter((x): x is T => Boolean(x));
  const sectionsShown = secOrder ? byIds(secOrder, state.sections) : state.sections;
  const categoriesShown = catOrder ? byIds(catOrder, state.categories) : state.categories;
  const groups = groupCategories(sectionsShown, categoriesShown);
  const itemsShown = itemOrder ? byIds(itemOrder, state.items) : selectedItems;
  const orderPending = secOrder !== null || catOrder !== null || itemOrder !== null;

  /** a category one place up/down inside its main category; the saved order is the whole list, group by group */
  const moveCategory = (groupIndex: number, index: number, delta: number) => {
    const current = groupCategories(state.sections, catOrder ? byIds(catOrder, state.categories) : state.categories);
    current[groupIndex] = { ...current[groupIndex], categories: move(current[groupIndex].categories, index, delta) };
    setCatOrder(current.flatMap((g) => g.categories.map((c) => c.id)));
  };

  const visibleCount = useMemo(() => {
    const shownSections = new Set(state.sections.filter((s) => s.isPublished).map((s) => s.id));
    const published = new Set(
      state.categories.filter((c) => c.isPublished && (!c.sectionId || shownSections.has(c.sectionId))).map((c) => c.id),
    );
    return state.items.filter((i) => i.isPublished && published.has(i.categoryId)).length;
  }, [state]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => {
      setFlash(null);
      setRecent(null);
    }, 4000);
    return () => clearTimeout(t);
  }, [flash]);

  const applySaved = (next: QrMenuAdminState, message: string, selectId?: string) => {
    setState(next);
    if (selectId) setSelectedId(selectId);
    else if (!next.categories.some((c) => c.id === selectedId)) setSelectedId(next.categories[0]?.id ?? null);
    setFlash(message);
  };

  const saveOrder = async (kind: "sections" | "categories" | "items") => {
    const ids = kind === "sections" ? secOrder : kind === "categories" ? catOrder : itemOrder;
    if (!ids) return;
    setOrderBusy(true);
    setOrderError(null);
    const res = await send("/api/admin/qr-menu/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, categoryId: kind === "items" ? selected?.id : undefined, ids }),
    });
    setOrderBusy(false);
    if (!res.ok) {
      setOrderError(res.error);
      return;
    }
    if (kind === "sections") setSecOrder(null);
    else if (kind === "categories") setCatOrder(null);
    else setItemOrder(null);
    applySaved(res.state, "Sıralama kaydedildi.");
  };

  const cancelOrder = () => {
    setSecOrder(null);
    setCatOrder(null);
    setItemOrder(null);
    setOrderError(null);
  };

  const allClosed = closedSections.size === state.sections.length && closed.size === state.categories.length;

  /** one category row with its items underneath */
  const renderCategory = (c: QrMenuCategory, groupIndex: number, index: number, groupLength: number) => {
    const all = itemsOf(c.id);
    const ordering = itemOrder !== null && selectedId === c.id;
    const items = ordering ? itemsShown : all;
    const visible = all.filter((i) => i.isPublished).length;
    const open = !closed.has(c.id);
    return (
      <li key={c.id} className="border-t border-neutral-200 first:border-t-0">
        {/* the category (alt kategori) */}
        <div className="flex flex-wrap items-center gap-2 bg-neutral-50 px-3 py-2">
          <button
            type="button"
            onClick={() => setClosed((cur) => flip(cur, c.id))}
            aria-expanded={open}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <span aria-hidden className="w-3 shrink-0 text-[11px] text-neutral-500">
              {open ? "▾" : "▸"}
            </span>
            <span className="truncate text-[13px] font-semibold uppercase tracking-[0.03em] text-neutral-900">{c.name}</span>
            {c.isPublished ? <Badge strong>Yayında</Badge> : <Badge>Gizli</Badge>}
            <span className="shrink-0 text-[11.5px] text-neutral-500">
              {all.length} ürün{visible !== all.length ? ` · ${visible} görünür` : ""}
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label={`${c.name} yukarı`}
              className={arrowClass}
              disabled={!setup.canSave || secOrder !== null || itemOrder !== null || index === 0}
              onClick={() => moveCategory(groupIndex, index, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={`${c.name} aşağı`}
              className={arrowClass}
              disabled={!setup.canSave || secOrder !== null || itemOrder !== null || index === groupLength - 1}
              onClick={() => moveCategory(groupIndex, index, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              className={buttonClass}
              disabled={!setup.canSave || orderPending}
              onClick={() => setCategoryDialog({ category: c, sectionId: c.sectionId })}
            >
              Düzenle
            </button>
            <button
              type="button"
              className={buttonClass}
              disabled={!setup.canSave || orderPending}
              onClick={() => {
                setSelectedId(c.id);
                setItemDialog("new");
              }}
            >
              + Ürün
            </button>
          </div>
        </div>

        {/* its items, underneath */}
        {open && (
          <>
            {!c.isPublished && all.length > 0 && (
              <p className="ml-6 border-l border-neutral-200 px-4 pt-2 text-[12px] text-neutral-500">
                Bu alt kategori gizli: içindeki ürünler müşteri menüsünde görünmez.
              </p>
            )}
            {items.length === 0 ? (
              <p className="ml-6 border-l border-neutral-200 px-4 py-3 text-[12.5px] text-neutral-500">Bu alt kategoride henüz ürün yok.</p>
            ) : (
              <ul className="ml-6 divide-y divide-neutral-100 border-l border-neutral-200">
                {items.map((item, i) => (
                  <li key={item.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-3 py-2.5">
                    <ItemLine item={item} />
                    <PriceEditor
                      key={`${item.id}:${item.version}`}
                      item={item}
                      disabled={!setup.canSave || ordering}
                      justSaved={recent === item.id}
                      onSaved={(next) => {
                        setState(next);
                        setRecent(item.id);
                        setFlash(`${item.name}: fiyat kaydedildi.`);
                      }}
                    />
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`${item.name} yukarı`}
                        className={arrowClass}
                        disabled={!setup.canSave || secOrder !== null || catOrder !== null || (itemOrder !== null && !ordering) || i === 0}
                        onClick={() => {
                          setSelectedId(c.id);
                          setItemOrder((cur) => move(cur ?? all.map((x) => x.id), i, -1));
                        }}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`${item.name} aşağı`}
                        className={arrowClass}
                        disabled={
                          !setup.canSave || secOrder !== null || catOrder !== null || (itemOrder !== null && !ordering) || i === items.length - 1
                        }
                        onClick={() => {
                          setSelectedId(c.id);
                          setItemOrder((cur) => move(cur ?? all.map((x) => x.id), i, 1));
                        }}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={!setup.canSave || orderPending}
                        onClick={() => {
                          setSelectedId(c.id);
                          setItemDialog(item);
                        }}
                      >
                        Düzenle
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {ordering && (
              <div className="ml-6 border-l border-neutral-200">
                <OrderBar
                  changed={!sameOrder(itemOrder ?? [], all.map((x) => x.id))}
                  busy={orderBusy}
                  error={orderError}
                  onSave={() => saveOrder("items")}
                  onCancel={cancelOrder}
                />
              </div>
            )}
          </>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-5">
      {setup.notice && (
        <p role="alert" className="rounded-md border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
          {setup.notice}
        </p>
      )}

      <QrCodePanel menuUrl={menuUrl} temporary={menuUrlTemporary} previewPath={previewPath} visibleCount={visibleCount} />

      {flash && (
        <p role="status" className="sticky top-2 z-20 rounded-md border border-neutral-300 bg-white px-3 py-2 text-[12.5px] text-neutral-800 shadow-sm">
          ✓ {flash}
        </p>
      )}

      <Panel
        title={`Menü Yapısı (${state.sections.length} ana kategori · ${state.categories.length} alt kategori · ${state.items.length} ürün)`}
        action={
          <div className="flex flex-wrap items-center gap-1.5">
            {state.categories.length > 0 && (
              <button
                type="button"
                className={buttonClass}
                onClick={() => {
                  if (allClosed) {
                    setClosedSections(new Set());
                    setClosed(new Set());
                  } else {
                    setClosedSections(new Set(state.sections.map((s) => s.id)));
                    setClosed(new Set(state.categories.map((c) => c.id)));
                  }
                }}
              >
                {allClosed ? "Tümünü Aç" : "Tümünü Kapat"}
              </button>
            )}
            <button type="button" className={buttonClass} disabled={!setup.canSave || orderPending} onClick={() => setSectionDialog("new")}>
              + Ana Kategori
            </button>
          </div>
        }
      >
        <p className="border-b border-neutral-200 px-4 py-2.5 text-[12px] leading-relaxed text-neutral-500">
          Menü iki seviyelidir: <strong className="font-semibold text-neutral-700">Ana kategori</strong> (açılış ekranındaki kutular ve menünün üst
          çubuğu) → <strong className="font-semibold text-neutral-700">alt kategori</strong> (ana kategorinin içindeki başlıklar) → ürünler.
        </p>
        {groups.length === 0 ? (
          <p className="px-4 py-6 text-[13px] text-neutral-500">
            Henüz ana kategori yok. Önce bir ana kategori, sonra içine alt kategoriler ekleyin; boş menü müşteriye “Menü hazırlanıyor” olarak
            görünür.
          </p>
        ) : (
          <ul className="space-y-3 p-3">
            {groups.map((g, gi) => {
              const s = g.section;
              const key = s?.id ?? "none";
              const open = !closedSections.has(key);
              const sectionIndex = s ? sectionsShown.findIndex((x) => x.id === s.id) : -1;
              const itemCount = g.categories.reduce((n, c) => n + itemsOf(c.id).length, 0);
              return (
                <li key={key} className="overflow-hidden rounded-lg border border-neutral-300">
                  {/* the main category (ana kategori) */}
                  <div className={`flex flex-wrap items-center gap-2 px-3 py-2.5 ${s ? "bg-neutral-900 text-white" : "bg-neutral-200 text-neutral-900"}`}>
                    <button
                      type="button"
                      onClick={() => setClosedSections((cur) => flip(cur, key))}
                      aria-expanded={open}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span aria-hidden className="w-3 shrink-0 text-[11px] opacity-70">
                        {open ? "▾" : "▸"}
                      </span>
                      {s &&
                        (s.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- small panel thumbnail of the stored photo
                          <img src={s.imageUrl} alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded object-cover" />
                        ) : (
                          <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-dashed border-white/40 text-center text-[8.5px] leading-tight text-white/60">
                            görsel gelecek
                          </span>
                        ))}
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] font-semibold uppercase tracking-[0.06em]">
                          {s ? s.name : "Ana kategorisi olmayanlar"}
                        </span>
                        <span className="block text-[11.5px] opacity-70">
                          {s ? `/qr-menu/${s.slug} · ` : "Menüde “Diğer” altında görünür · "}
                          {g.categories.length} alt kategori · {itemCount} ürün
                        </span>
                      </span>
                      {s && (
                        <span
                          className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-medium ${s.isPublished ? "border-white text-white" : "border-white/40 text-white/60"}`}
                        >
                          {s.isPublished ? "Yayında" : "Gizli"}
                        </span>
                      )}
                    </button>
                    {s && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={`${s.name} yukarı`}
                          className={darkArrowClass}
                          disabled={!setup.canSave || catOrder !== null || itemOrder !== null || sectionIndex === 0}
                          onClick={() => setSecOrder((cur) => move(cur ?? state.sections.map((x) => x.id), sectionIndex, -1))}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          aria-label={`${s.name} aşağı`}
                          className={darkArrowClass}
                          disabled={!setup.canSave || catOrder !== null || itemOrder !== null || sectionIndex === sectionsShown.length - 1}
                          onClick={() => setSecOrder((cur) => move(cur ?? state.sections.map((x) => x.id), sectionIndex, 1))}
                        >
                          ↓
                        </button>
                        <button type="button" className={buttonClass} disabled={!setup.canSave || orderPending} onClick={() => setSectionDialog(s)}>
                          Düzenle
                        </button>
                        <button
                          type="button"
                          className={buttonClass}
                          disabled={!setup.canSave || orderPending}
                          onClick={() => setCategoryDialog({ category: null, sectionId: s.id })}
                        >
                          + Alt Kategori
                        </button>
                      </div>
                    )}
                  </div>

                  {/* its categories (alt kategoriler) */}
                  {open &&
                    (g.categories.length === 0 ? (
                      <p className="px-4 py-3 text-[12.5px] text-neutral-500">Bu ana kategoride henüz alt kategori yok.</p>
                    ) : (
                      <>
                        {s && !s.isPublished && (
                          <p className="px-4 pt-2 text-[12px] text-neutral-500">Bu ana kategori gizli: alt kategorileri ve ürünleri müşteri menüsünde görünmez.</p>
                        )}
                        <ul className="ml-3 border-l-2 border-neutral-300">{g.categories.map((c, ci) => renderCategory(c, gi, ci, g.categories.length))}</ul>
                      </>
                    ))}
                </li>
              );
            })}
          </ul>
        )}
        {secOrder && (
          <OrderBar
            changed={!sameOrder(secOrder, state.sections.map((s) => s.id))}
            busy={orderBusy}
            error={orderError}
            onSave={() => saveOrder("sections")}
            onCancel={cancelOrder}
          />
        )}
        {catOrder && (
          <OrderBar
            changed={!sameOrder(catOrder, state.categories.map((c) => c.id))}
            busy={orderBusy}
            error={orderError}
            onSave={() => saveOrder("categories")}
            onCancel={cancelOrder}
          />
        )}
      </Panel>

      {sectionDialog && (
        <SectionDialog
          section={sectionDialog === "new" ? null : sectionDialog}
          canUpload={setup.canUpload}
          onClose={() => setSectionDialog(null)}
          onSaved={(next, isNew) => {
            setSectionDialog(null);
            applySaved(next, isNew ? "Ana kategori eklendi." : "Ana kategori kaydedildi.");
          }}
        />
      )}
      {categoryDialog && (
        <CategoryDialog
          category={categoryDialog.category}
          defaultSectionId={categoryDialog.sectionId}
          sections={state.sections}
          onClose={() => setCategoryDialog(null)}
          onSaved={(next, savedId, isNew) => {
            setCategoryDialog(null);
            applySaved(next, isNew ? "Alt kategori eklendi." : "Alt kategori kaydedildi.", isNew ? savedId : undefined);
          }}
        />
      )}
      {itemDialog && selected && (
        <ItemDialog
          item={itemDialog === "new" ? null : itemDialog}
          groups={groupCategories(state.sections, state.categories)}
          defaultCategoryId={selected.id}
          positionOf={(item) => itemsOf(item.categoryId).findIndex((i) => i.id === item.id) + 1}
          canUpload={setup.canUpload}
          onClose={() => setItemDialog(null)}
          onSaved={(next, categoryId, isNew) => {
            setItemDialog(null);
            applySaved(next, isNew ? "Ürün eklendi." : "Ürün kaydedildi.", categoryId);
          }}
        />
      )}
    </div>
  );
}

/** One item under its category: photo (if any), name, visibility, description and note. Prices are in PriceEditor. */
function ItemLine({ item }: { item: QrMenuItem }) {
  return (
    <div className="flex min-w-0 flex-[1_1_16rem] items-start gap-2.5">
      {item.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- small panel thumbnail of the stored photo
        <img src={item.imageUrl} alt="" width={40} height={40} loading="lazy" className="h-10 w-10 shrink-0 rounded object-cover" />
      )}
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-medium text-neutral-900">
          <span aria-hidden className="text-neutral-400">–</span>
          {item.name}
          {!item.isPublished && <Badge>Gizli</Badge>}
        </p>
        {item.description && <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-neutral-500">{item.description}</p>}
        {item.note && <p className="mt-0.5 text-[12px] italic text-neutral-500">Not: {item.note}</p>}
      </div>
    </div>
  );
}

/**
 * The item's prices, editable in its row: the base price and each option's
 * price (e.g. "Dondurmalı"). Saved only with its own Kaydet (or Enter); the
 * row shows the server's answer. Re-mounted after every save (key = version).
 */
function PriceEditor({
  item,
  disabled,
  justSaved,
  onSaved,
}: {
  item: QrMenuItem;
  disabled: boolean;
  justSaved: boolean;
  onSaved: (state: QrMenuAdminState) => void;
}) {
  const [base, setBase] = useState(priceText(item.price));
  const [options, setOptions] = useState(item.options.map((o) => priceText(o.price)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changed = base !== priceText(item.price) || options.some((v, i) => v !== priceText(item.options[i].price));

  const save = async () => {
    if (!changed || busy || disabled) return;
    setBusy(true);
    setError(null);
    const payload = {
      id: item.id,
      expectedVersion: item.version,
      categoryId: item.categoryId,
      name: item.name,
      description: item.description ?? "",
      price: base,
      isPublished: item.isPublished,
      image: "keep",
      ...(item.options.length > 0 ? { options: item.options.map((o, i) => ({ label: o.label, price: options[i] })) } : {}),
    };
    const form = new FormData();
    form.set("payload", JSON.stringify(payload));
    const res = await send("/api/admin/qr-menu/items", { method: "POST", body: form });
    setBusy(false);
    if (!res.ok) {
      setError(res.fields?.price ?? res.fields?.options ?? res.error);
      return;
    }
    onSaved(res.state);
  };

  const reset = () => {
    setBase(priceText(item.price));
    setOptions(item.options.map((o) => priceText(o.price)));
    setError(null);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void save();
    } else if (e.key === "Escape") {
      reset();
    }
  };

  const field = (label: string, value: string, set: (v: string) => void) => (
    <label className="flex items-center gap-1.5">
      <span className="text-[11.5px] text-neutral-500">{label}</span>
      <span className="relative">
        <span aria-hidden className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[12.5px] text-neutral-400">
          ₺
        </span>
        <input
          value={value}
          onChange={(e) => set(e.target.value)}
          onKeyDown={onKey}
          inputMode="decimal"
          aria-label={`${item.name} — ${label} fiyatı`}
          disabled={disabled || busy}
          className="h-8 w-[5.5rem] rounded-md border border-neutral-300 bg-white pl-5 pr-2 text-right text-[13px] tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none disabled:bg-neutral-50"
        />
      </span>
    </label>
  );

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
        {field(item.options.length > 0 ? "Sade" : "Fiyat", base, setBase)}
        {item.options.map((o, i) => (
          <span key={o.label}>{field(o.label, options[i], (v) => setOptions((cur) => cur.map((x, n) => (n === i ? v : x))))}</span>
        ))}
        {changed ? (
          <span className="flex items-center gap-1">
            <button type="button" className={buttonClass} onClick={reset} disabled={busy}>
              Vazgeç
            </button>
            <button type="button" className={primaryClass.replace("h-9", "h-8")} onClick={() => void save()} disabled={busy || disabled}>
              {busy ? "Kaydediliyor…" : "Kaydet"}
            </button>
          </span>
        ) : (
          justSaved && <span className="text-[12px] font-medium text-neutral-700">✓ Kaydedildi</span>
        )}
      </div>
      {error && (
        <p role="alert" className="max-w-[22rem] text-right text-[12px] font-medium text-neutral-900">
          {error}
        </p>
      )}
    </div>
  );
}

function OrderBar({ changed, busy, error, onSave, onCancel }: { changed: boolean; busy: boolean; error: string | null; onSave: () => void; onCancel: () => void }) {
  return (
    <div className="border-t border-neutral-200 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-[12px] text-neutral-500">{changed ? "Sıralama değişti; kaydedilmedi." : "Sıralama değişmedi."}</span>
        <button type="button" className={buttonClass} onClick={onCancel} disabled={busy}>
          Vazgeç
        </button>
        <button type="button" className={primaryClass} onClick={onSave} disabled={busy || !changed}>
          {busy ? "Kaydediliyor…" : "Sıralamayı Kaydet"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[12px] font-medium text-neutral-900">
          {error}
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Dialog shell                                                                */
/* -------------------------------------------------------------------------- */

function Dialog({ title, onClose, busy, children }: { title: string; onClose: () => void; busy: boolean; children: React.ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null);
  // latest values for the key handler, so focus is set once when the dialog opens
  const latest = useRef({ onClose, busy });
  useEffect(() => {
    latest.current = { onClose, busy };
  });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !latest.current.busy) latest.current.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden className="absolute inset-0 bg-neutral-900/40" onClick={() => !busy && onClose()} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-xl"
      >
        <h2 className="text-[16px] font-semibold text-neutral-900">{title}</h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

function FieldError({ text }: { text?: string }) {
  return text ? <p className="mt-1 text-[12px] font-medium text-neutral-900">{text}</p> : null;
}

/* -------------------------------------------------------------------------- */
/* Main category (ana kategori)                                                */
/* -------------------------------------------------------------------------- */

function SectionDialog({
  section,
  canUpload,
  onClose,
  onSaved,
}: {
  section: QrMenuSection | null;
  canUpload: boolean;
  onClose: () => void;
  onSaved: (state: QrMenuAdminState, isNew: boolean) => void;
}) {
  const [name, setName] = useState(section?.name ?? "");
  const [isPublished, setIsPublished] = useState(section?.isPublished ?? true);
  const [photo, setPhoto] = useState<PhotoChange>({ kind: "keep" });
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<QrFieldErrors>({});
  const [requestId] = useState(newRequestId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || preparing) return;
    setBusy(true);
    setError(null);
    setFields({});
    const payload = {
      ...(section ? { id: section.id, expectedVersion: section.version } : { clientRequestId: requestId }),
      name,
      isPublished,
      image: photo.kind,
    };
    const form = new FormData();
    form.set("payload", JSON.stringify(payload));
    if (photo.kind === "set") form.set("file", photo.blob, photo.name);
    const res = await send("/api/admin/qr-menu/sections", { method: "POST", body: form });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      setFields(res.fields ?? {});
      return;
    }
    onSaved(res.state, !section);
  };

  const disabled = busy || preparing;
  const address = section ? section.slug : sectionSlug(name);

  return (
    <Dialog title={section ? "Ana Kategoriyi Düzenle" : "Ana Kategori Ekle"} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-neutral-800">Ana kategori adı</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={QR_MENU_LIMITS.sectionName} className={inputClass} disabled={disabled} />
          <span className="mt-1 block text-[12px] text-neutral-500">
            Adres: /qr-menu/{address || "…"}
            {section ? " (ad değişse de adres aynı kalır)" : ""}
          </span>
          <FieldError text={fields.name} />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} className="mt-0.5 h-4 w-4" disabled={disabled} />
          <span className="text-[13px] text-neutral-800">
            Menüde yayında
            <span className="block text-[12px] text-neutral-500">Kapalıyken açılış ekranında ve üst çubukta görünmez; alt kategorileri ve ürünleri de gizlenir.</span>
          </span>
        </label>
        <PhotoField
          current={section?.imageUrl ?? null}
          photo={photo}
          onPhoto={setPhoto}
          preparing={preparing}
          onPreparing={setPreparing}
          canUpload={canUpload}
          disabled={disabled}
          error={fields.image}
          onError={(text) => setFields((f) => ({ ...f, image: text }))}
          label="Açılış ekranı görseli"
          empty="Görsel yok — açılış ekranında “görsel gelecek” yazar"
          hint={`Açılış ekranındaki kutuda, kutunun boyutuna göre ortadan kırpılarak görünür. JPEG, PNG veya WebP; kısa kenar en az ${QR_IMAGE_RULES.minSide} px.`}
        />
        {error && (
          <p role="alert" className="rounded-md border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={buttonClass} onClick={onClose} disabled={busy}>
            Vazgeç
          </button>
          <button type="submit" className={primaryClass} disabled={disabled}>
            {busy ? "Kaydediliyor…" : "Kaydet"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Category (alt kategori)                                                     */
/* -------------------------------------------------------------------------- */

function CategoryDialog({
  category,
  defaultSectionId,
  sections,
  onClose,
  onSaved,
}: {
  category: QrMenuCategory | null;
  defaultSectionId: string | null;
  sections: QrMenuSection[];
  onClose: () => void;
  onSaved: (state: QrMenuAdminState, savedId: string | undefined, isNew: boolean) => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [isPublished, setIsPublished] = useState(category?.isPublished ?? false);
  const [sectionId, setSectionId] = useState<string>((category ? category.sectionId : defaultSectionId) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<QrFieldErrors>({});
  // the same id for every retry of this new category: a repeat creates nothing new
  const [requestId] = useState(newRequestId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setFields({});
    const res = await send("/api/admin/qr-menu/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        category
          ? { id: category.id, expectedVersion: category.version, name, isPublished, sectionId: sectionId || null }
          : { clientRequestId: requestId, name, isPublished, sectionId: sectionId || null },
      ),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      setFields(res.fields ?? {});
      return;
    }
    onSaved(res.state, res.savedId, !category);
  };

  return (
    <Dialog title={category ? "Alt Kategoriyi Düzenle" : "Alt Kategori Ekle"} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-neutral-800">Ana kategori</span>
          <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className={inputClass} disabled={busy}>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.isPublished ? "" : " (gizli)"}
              </option>
            ))}
            <option value="">Ana kategori yok (“Diğer” altında görünür)</option>
          </select>
          <FieldError text={fields.section} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-neutral-800">Alt kategori adı</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={QR_MENU_LIMITS.categoryName} className={inputClass} disabled={busy} />
          <FieldError text={fields.name} />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} className="mt-0.5 h-4 w-4" disabled={busy} />
          <span className="text-[13px] text-neutral-800">
            Menüde yayında
            <span className="block text-[12px] text-neutral-500">Kapalıyken alt kategori ve içindeki ürünler müşteri menüsünde görünmez.</span>
          </span>
        </label>
        {error && (
          <p role="alert" className="rounded-md border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={buttonClass} onClick={onClose} disabled={busy}>
            Vazgeç
          </button>
          <button type="submit" className={primaryClass} disabled={busy}>
            {busy ? "Kaydediliyor…" : "Kaydet"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Item                                                                        */
/* -------------------------------------------------------------------------- */

type PhotoChange = { kind: "keep" } | { kind: "remove" } | { kind: "set"; blob: Blob; name: string; previewUrl: string };

/**
 * The chosen photo, sent as is when it fits (JPEG / PNG / WebP, ≤ 4 MB, long
 * side ≤ 2000 px); anything else the browser can read is redrawn as a JPEG
 * first. The server checks the result again by its content.
 */
async function prepareMenuPhoto(file: File): Promise<{ blob: Blob; name: string } | { error: string }> {
  if (!file.type.startsWith("image/")) return { error: "Yalnızca görsel dosyası seçebilirsiniz (JPEG, PNG veya WebP)." };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { error: "Görsel okunamadı; JPEG, PNG veya WebP bir dosya seçin." };
  }
  const { width, height } = bitmap;
  const long = Math.max(width, height);
  const accepted = (QR_IMAGE_RULES.types as readonly string[]).includes(file.type);
  if (accepted && long <= QR_IMAGE_RULES.clientMaxSide && file.size <= QR_IMAGE_RULES.maxBytes) {
    bitmap.close();
    const problem = qrImageProblem({ width, height, bytes: file.size, animated: false });
    return problem ? { error: problem } : { blob: file, name: file.name };
  }
  const scale = Math.min(1, QR_IMAGE_RULES.clientMaxSide / long);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const problem = qrImageProblem({ width: w, height: h, bytes: 0, animated: false });
  if (problem) {
    bitmap.close();
    return { error: problem };
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return { error: "Görsel hazırlanamadı; daha küçük bir dosya seçin." };
  }
  ctx.fillStyle = "#ffffff"; // a transparent PNG becomes a JPEG on white
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
  if (!blob) return { error: "Görsel hazırlanamadı; daha küçük bir dosya seçin." };
  if (blob.size > QR_IMAGE_RULES.maxBytes) return { error: "Görsel en fazla 4 MB olabilir; daha küçük bir görsel seçin." };
  return { blob, name: `${file.name.replace(/\.[^.]+$/, "") || "gorsel"}.jpg` };
}

const priceText = (p: number) => p.toLocaleString("tr-TR", { minimumFractionDigits: Number.isInteger(p) ? 0 : 2, maximumFractionDigits: 2, useGrouping: false });

function ItemDialog({
  item,
  groups,
  defaultCategoryId,
  positionOf,
  canUpload,
  onClose,
  onSaved,
}: {
  item: QrMenuItem | null;
  groups: Group[];
  defaultCategoryId: string;
  positionOf: (item: QrMenuItem) => number;
  canUpload: boolean;
  onClose: () => void;
  onSaved: (state: QrMenuAdminState, categoryId: string, isNew: boolean) => void;
}) {
  const initialPosition = item ? String(positionOf(item)) : "";
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [price, setPrice] = useState(item ? priceText(item.price) : "");
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? defaultCategoryId);
  const [position, setPosition] = useState(initialPosition);
  const [isPublished, setIsPublished] = useState(item?.isPublished ?? true);
  const [photo, setPhoto] = useState<PhotoChange>({ kind: "keep" });
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<QrFieldErrors>({});
  const [requestId] = useState(newRequestId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || preparing) return;
    setBusy(true);
    setError(null);
    setFields({});
    const payload = {
      ...(item ? { id: item.id, expectedVersion: item.version } : { clientRequestId: requestId }),
      categoryId,
      name,
      description,
      price,
      isPublished,
      // only an explicit change moves the item (an unchanged field keeps its current place)
      position: position.trim() === "" || position === initialPosition ? null : position.trim(),
      image: photo.kind,
    };
    const form = new FormData();
    form.set("payload", JSON.stringify(payload));
    if (photo.kind === "set") form.set("file", photo.blob, photo.name);
    const res = await send("/api/admin/qr-menu/items", { method: "POST", body: form });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      setFields(res.fields ?? {});
      return;
    }
    onSaved(res.state, categoryId, !item);
  };

  const disabled = busy || preparing;

  return (
    <Dialog title={item ? "Ürünü Düzenle" : "Ürün Ekle"} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-neutral-800">Ürün adı</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={QR_MENU_LIMITS.itemName} className={inputClass} disabled={disabled} />
          <FieldError text={fields.name} />
        </label>

        <label className="block">
          <span className="mb-1 flex justify-between text-[12.5px] font-semibold text-neutral-800">
            <span>
              Kısa açıklama <span className="font-normal text-neutral-500">(isteğe bağlı)</span>
            </span>
            <span className="font-normal tabular-nums text-neutral-400">
              {description.length}/{QR_MENU_LIMITS.description}
            </span>
          </span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={QR_MENU_LIMITS.description}
            rows={3}
            className={`${inputClass} h-auto py-2`}
            disabled={disabled}
          />
          <FieldError text={fields.description} />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-[12.5px] font-semibold text-neutral-800">Fiyat (₺)</span>
            <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="ör. 125,50" className={inputClass} disabled={disabled} />
            <FieldError text={fields.price} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12.5px] font-semibold text-neutral-800">Sıra</span>
            <input
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              inputMode="numeric"
              placeholder="boş = en sonda"
              className={inputClass}
              disabled={disabled}
            />
            <FieldError text={fields.position} />
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-[12.5px] font-semibold text-neutral-800">Alt kategori</span>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass} disabled={disabled}>
            {groups.map((g) => (
              <optgroup key={g.section?.id ?? "none"} label={g.section ? g.section.name : "Ana kategorisi yok (Diğer)"}>
                {g.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.isPublished ? "" : " (gizli)"}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {item && categoryId !== item.categoryId && position === initialPosition && (
            <p className="mt-1 text-[12px] text-neutral-500">Yeni alt kategoride en sona eklenir (sıra yazarsanız o sıraya).</p>
          )}
          <FieldError text={fields.categoryId} />
        </label>

        {item && (item.options.length > 0 || item.note) && (
          <div className="rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-[12px] text-neutral-600">
            {item.options.length > 0 && (
              <p>
                Seçenekler: {item.options.map((o) => `${o.label} ${formatMenuPrice(o.price)}`).join(", ")}
              </p>
            )}
            {item.note && <p>Not: {item.note}</p>}
            <p className="mt-1 text-neutral-500">Bu ekrandan değişmez; kaydetmek bunları korur.</p>
          </div>
        )}

        <label className="flex items-start gap-2">
          <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} className="mt-0.5 h-4 w-4" disabled={disabled} />
          <span className="text-[13px] text-neutral-800">
            Menüde görünür
            <span className="block text-[12px] text-neutral-500">Kapalıyken ürün müşteri menüsünde görünmez.</span>
          </span>
        </label>

        <PhotoField
          current={item?.imageUrl ?? null}
          photo={photo}
          onPhoto={setPhoto}
          preparing={preparing}
          onPreparing={setPreparing}
          canUpload={canUpload}
          disabled={disabled}
          error={fields.image}
          onError={(text) => setFields((f) => ({ ...f, image: text }))}
          label="Görsel"
          empty="Görsel yok — menüde görselsiz gösterilir"
          hint={`Menüde kare çerçevede, ortadan kırpılarak görünür (önizleme gibi). JPEG, PNG veya WebP; kısa kenar en az ${QR_IMAGE_RULES.minSide} px.`}
        />

        {error && (
          <p role="alert" className="rounded-md border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={buttonClass} onClick={onClose} disabled={busy}>
            Vazgeç
          </button>
          <button type="submit" className={primaryClass} disabled={disabled}>
            {busy ? "Kaydediliyor…" : "Kaydet"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Choosing, replacing or removing a photo; the change is applied by the form's Kaydet. */
function PhotoField({
  current,
  photo,
  onPhoto,
  preparing,
  onPreparing,
  canUpload,
  disabled,
  error,
  onError,
  label,
  empty,
  hint,
}: {
  current: string | null;
  photo: PhotoChange;
  onPhoto: (p: PhotoChange) => void;
  preparing: boolean;
  onPreparing: (v: boolean) => void;
  canUpload: boolean;
  disabled: boolean;
  error?: string;
  onError: (text: string | undefined) => void;
  label: string;
  empty: string;
  hint: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);

  // the local preview's blob URL is released when replaced or closed
  const previewUrl = photo.kind === "set" ? photo.previewUrl : null;
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const shownImage = photo.kind === "set" ? photo.previewUrl : photo.kind === "remove" ? null : current;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    onPreparing(true);
    onError(undefined);
    const prepared = await prepareMenuPhoto(file);
    onPreparing(false);
    if (fileRef.current) fileRef.current.value = "";
    if ("error" in prepared) {
      onError(prepared.error);
      return;
    }
    onPhoto({ kind: "set", blob: prepared.blob, name: prepared.name, previewUrl: URL.createObjectURL(prepared.blob) });
  };

  return (
    <div>
      <span className="mb-1 block text-[12.5px] font-semibold text-neutral-800">
        {label} <span className="font-normal text-neutral-500">(isteğe bağlı)</span>
      </span>
      <div className="flex items-start gap-3">
        {shownImage ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview (blob URL) or the stored photo
          <img src={shownImage} alt="Önizleme" className="h-28 w-28 shrink-0 rounded-xl object-cover" />
        ) : (
          <span className="flex h-28 w-28 shrink-0 items-center justify-center rounded-xl border border-dashed border-neutral-300 px-2 text-center text-[11.5px] text-neutral-400">
            {empty}
          </span>
        )}
        <div className="space-y-2 text-[12px] text-neutral-500">
          <p>{hint}</p>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/*"
              className="hidden"
              onChange={(e) => void pick(e.target.files?.[0])}
            />
            <button type="button" className={buttonClass} disabled={disabled || !canUpload} onClick={() => fileRef.current?.click()}>
              {preparing ? "Hazırlanıyor…" : shownImage ? "Görseli Değiştir" : "Görsel Seç"}
            </button>
            {photo.kind === "set" && (
              <button type="button" className={buttonClass} disabled={disabled} onClick={() => onPhoto({ kind: "keep" })}>
                Seçimi Geri Al
              </button>
            )}
            {current && photo.kind !== "remove" && (
              <button type="button" className={buttonClass} disabled={disabled} onClick={() => onPhoto({ kind: "remove" })}>
                Görseli Kaldır
              </button>
            )}
            {photo.kind === "remove" && (
              <button type="button" className={buttonClass} disabled={disabled} onClick={() => onPhoto({ kind: "keep" })}>
                Kaldırmayı Geri Al
              </button>
            )}
          </div>
          {!canUpload && <p>Görsel yükleme şu an kapalı (görsel deposu kurulu değil ya da yerel kayıt kullanılıyor).</p>}
          {photo.kind !== "keep" && <p className="font-medium text-neutral-800">Görsel değişikliği Kaydet ile uygulanır.</p>}
        </div>
      </div>
      <FieldError text={error} />
    </div>
  );
}
