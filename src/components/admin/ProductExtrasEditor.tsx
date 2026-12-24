"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge, Panel } from "./ui";
import {
  ALLERGENS,
  DETAIL_LIMITS,
  LACTOSE_LABEL,
  NUTS,
  type AllergenErrors,
  type AllergenInfo,
  type LactoseInfo,
} from "@/lib/catalog/allergens";
import { TAG_LIMITS, type ProductTag, type TagMark } from "@/lib/catalog/tags";
import type { WorldCountry } from "@/lib/catalog/world-flavours";
import { ProductAllergenSection } from "@/components/product/ProductAllergenSection";
import { ProductLabel } from "@/components/catalog/ProductGridCard";
import { MarkIcon, ProductMarks } from "@/components/catalog/ProductMarks";
import { AllergenIcon } from "@/components/product/AllergenIcon";

/**
 * İçindekiler, alerjenler, ürün kodu ve yazı etiketleri (migration 0018;
 * several per product from 0023 on) — Merkez only. The three badges have
 * their own panel (ProductBadges) and are not touched by this save.
 * Saved on its own (PUT /api/admin/products/details) with its own
 * version, so it never touches the product's other fields, prices or stock.
 * Nothing is guessed from the ingredients: only what is ticked here is shown
 * on the product page, and "not entered" is never shown as allergen-free.
 */

type Extras = {
  productId: string;
  version: number;
  tagIds: string[];
  productCode: string | null;
  ingredients: string | null;
  allergens: AllergenInfo;
};

/** per allergen / nut kind: not in it, contains, may contain (cross-contact) */
type Level = "none" | "contains" | "may";

const inputClass =
  "h-9 w-full rounded border border-neutral-300 bg-white px-2.5 text-[13px] text-neutral-900 focus:border-neutral-900 focus:outline-none disabled:bg-neutral-50";
const labelClass = "mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-neutral-500";
const hintClass = "mt-1 text-[11.5px] text-neutral-400";
const errorClass = "mt-1 text-[12px] font-medium text-neutral-900 underline decoration-neutral-400 underline-offset-2";
const smallButton =
  "rounded-md border border-neutral-300 px-2.5 py-1 text-[12px] font-semibold text-neutral-800 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-400";

const LEVELS: { id: Level; label: string }[] = [
  { id: "none", label: "Yok" },
  { id: "contains", label: "İçerir" },
  { id: "may", label: "Eser miktarda" },
];

function levelsFrom(contains: string[], may: string[]): Record<string, Level> {
  const out: Record<string, Level> = {};
  for (const id of may) out[id] = "may";
  for (const id of contains) out[id] = "contains";
  return out;
}

const without = (rec: Record<string, string>, key: string) => Object.fromEntries(Object.entries(rec).filter(([k]) => k !== key));

const pick = (levels: Record<string, Level>, level: Level) => Object.keys(levels).filter((id) => levels[id] === level);

async function jsonOf(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function ProductExtrasEditor({
  productId,
  productName,
  description = "",
  imageUrl = null,
  marks = [],
  country = null,
  canSave,
}: {
  /** null: the product isn't saved yet — the fields can be filled, saving waits */
  productId: string | null;
  productName: string;
  description?: string;
  imageUrl?: string | null;
  /** the badges chosen in "Ürün Rozetleri", for the preview */
  marks?: readonly TagMark[];
  country?: WorldCountry | null;
  canSave: boolean;
}) {
  const [load, setLoad] = useState<"idle" | "loading" | "ready" | "not-ready" | "failed">(productId ? "loading" : "idle");
  const [version, setVersion] = useState(0);
  const [tags, setTags] = useState<ProductTag[]>([]);
  /** the product's text labels; its badges are not listed here */
  const [labelIds, setLabelIds] = useState<string[]>([]);
  // several labels per product (0023); before it one at most
  const [multi, setMulti] = useState(true);
  const [productCode, setProductCode] = useState("");
  const [ingredients, setIngredients] = useState("");
  const [declared, setDeclared] = useState(false);
  const [levels, setLevels] = useState<Record<string, Level>>({});
  const [nutLevels, setNutLevels] = useState<Record<string, Level>>({});
  const [lactose, setLactose] = useState<LactoseInfo>(null);
  const [warning, setWarning] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AllergenErrors>({});
  const [done, setDone] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

  const apply = (e: Extras, all: ProductTag[]) => {
    setVersion(e.version);
    setLabelIds((e.tagIds ?? []).filter((id) => !all.find((t) => t.id === id)?.mark));
    setProductCode(e.productCode ?? "");
    setIngredients(e.ingredients ?? "");
    setDeclared(e.allergens.status === "declared");
    setLevels(levelsFrom(e.allergens.contains, e.allergens.mayContain));
    setNutLevels(levelsFrom(e.allergens.nutsContain, e.allergens.nutsMayContain));
    setLactose(e.allergens.lactose);
    setWarning(e.allergens.warning ?? "");
    setDirty(false);
  };

  // the product's stored extras (a new product: the label list only)
  useEffect(() => {
    let cancelled = false;
    const url = productId ? `/api/admin/products/details?id=${encodeURIComponent(productId)}` : "/api/admin/product-tags";
    fetch(url, { cache: "no-store" })
      .then(async (res) => {
        const data = await jsonOf(res);
        if (cancelled) return;
        if (!res.ok || !data) {
          setLoad("failed");
          setError((data?.error as string) ?? "Alerjen ve etiket bilgisi alınamadı.");
          return;
        }
        if (data.ready === false) {
          setLoad("not-ready");
          return;
        }
        const all = (data.tags as ProductTag[]) ?? [];
        setTags(all);
        if (typeof data.multi === "boolean") setMulti(data.multi);
        if (data.extras) apply(data.extras as Extras, all);
        setLoad(productId ? "ready" : "idle");
      })
      .catch(() => {
        if (!cancelled) {
          setLoad("failed");
          setError("Alerjen ve etiket bilgisi alınamadı; bağlantıyı kontrol edin.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const touch = () => {
    setDirty(true);
    setDone(null);
  };

  // what the customer will see — the same rules the server applies (a nut kind implies tree nuts; contains wins)
  const info: AllergenInfo = useMemo(() => {
    const nc = pick(nutLevels, "contains");
    const nm = pick(nutLevels, "may").filter((n) => !nc.includes(n));
    const c = new Set(pick(levels, "contains"));
    if (nc.length > 0) c.add("tree_nuts");
    const m = new Set(pick(levels, "may").filter((id) => !c.has(id)));
    if (nm.length > 0 && !c.has("tree_nuts")) m.add("tree_nuts");
    const order = (ids: Iterable<string>) => ALLERGENS.map((a) => a.id).filter((id) => [...ids].includes(id));
    const nutOrder = (ids: string[]) => NUTS.map((n) => n.id).filter((id) => ids.includes(id));
    return declared
      ? { status: "declared", contains: order(c), mayContain: order(m), nutsContain: nutOrder(nc), nutsMayContain: nutOrder(nm), lactose, warning: warning.trim() || null }
      : { status: "unknown", contains: [], mayContain: [], nutsContain: [], nutsMayContain: [], lactose: null, warning: warning.trim() || null };
  }, [declared, levels, nutLevels, lactose, warning]);

  const labels = tags.filter((t) => !t.mark).sort((a, b) => a.sortOrder - b.sortOrder);
  const shownLabels = labels.filter((t) => t.active || labelIds.includes(t.id));
  const previewLabel = labels.find((t) => t.active && labelIds.includes(t.id))?.name ?? null;
  const toggleLabel = (id: string) => {
    touch();
    setLabelIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : multi ? [...cur, id] : [id]));
  };
  const disabled = !canSave || load === "not-ready";
  const savable = !disabled && productId !== null && load === "ready";

  const save = async () => {
    if (!savable || !productId) return;
    setBusy(true);
    setError(null);
    setFieldErrors({});
    setDone(null);
    try {
      const res = await fetch("/api/admin/products/details", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          expectedVersion: version,
          labelIds,
          details: {
            productCode: productCode.trim() || null,
            ingredients: ingredients.trim() || null,
            allergens: info,
          },
        }),
      });
      const data = await jsonOf(res);
      if (!res.ok || !data?.extras) {
        setFieldErrors((data?.fields as AllergenErrors) ?? {});
        setError((data?.error as string) ?? "Kaydedilemedi. Lütfen tekrar deneyin.");
        return;
      }
      apply(data.extras as Extras, tags);
      setDone("Alerjen ve etiket bilgileri kaydedildi.");
    } catch {
      setError("Bağlantı kurulamadı; kaydedilmedi. Lütfen tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  };

  const fieldError = (k: keyof AllergenErrors) => (fieldErrors[k] ? <p className={errorClass}>{fieldErrors[k]}</p> : null);

  const levelControl = (name: string, value: Level, onChange: (l: Level) => void, small = false) => (
    <div role="radiogroup" aria-label={`${name} durumu`} className="flex shrink-0 overflow-hidden rounded border border-neutral-300">
      {LEVELS.map((l, i) => (
        <button
          key={l.id}
          type="button"
          role="radio"
          aria-checked={value === l.id}
          disabled={disabled || !declared}
          onClick={() => {
            touch();
            onChange(l.id);
          }}
          className={`${small ? "px-2 py-0.5 text-[11.5px]" : "px-2.5 py-1 text-[12px]"} font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
            value === l.id ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 hover:bg-neutral-50"
          } ${i > 0 ? "border-l border-neutral-300" : ""}`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );

  return (
    <Panel
      title="Ürün Açıklaması, İçindekiler ve Alerjenler"
      action={dirty ? <Badge strong>Kaydedilmedi</Badge> : version > 0 ? <Badge>Kayıtlı</Badge> : <Badge>Bilgi girilmedi</Badge>}
    >
      <div className="grid gap-6 p-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        <div className="space-y-5">
          {load === "not-ready" && (
            <p role="alert" className="rounded border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
              Kayıt yapılamaz: alerjen ve etiket tabloları bu veritabanında henüz kurulmadı (migration 0018 uygulanmadı). Alanlar ve
              önizleme incelenebilir, ama hiçbir şey kaydedilmez.
            </p>
          )}
          {load === "loading" && <p className="text-[12.5px] text-neutral-500">Bilgiler yükleniyor…</p>}

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
            <div>
              <p id="px-tags" className={labelClass}>Diğer etiketler</p>
              <div role="group" aria-labelledby="px-tags" className="flex flex-wrap gap-2">
                {shownLabels.length === 0 && <span className="text-[12.5px] text-neutral-500">Etiket yok.</span>}
                {shownLabels.map((t) => {
                  const on = labelIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                        on ? "border-[#6E2230] bg-[#6E2230]/[0.06] text-[#6E2230]" : "border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400"
                      } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
                    >
                      <input type="checkbox" className="sr-only" checked={on} disabled={disabled} onChange={() => toggleLabel(t.id)} />
                      <span
                        aria-hidden
                        className={`flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border ${on ? "border-[#6E2230] bg-[#6E2230] text-white" : "border-neutral-400 bg-white"}`}
                      >
                        {on && (
                          <svg className="h-2.5 w-2.5" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                            <path d="M2.5 6.2l2.3 2.3 4.7-5" />
                          </svg>
                        )}
                      </span>
                      {t.name}
                      {!t.active && <span className="text-[11px] font-normal text-neutral-500">(pasif — sitede görünmez)</span>}
                    </label>
                  );
                })}
              </div>
              <p className={hintClass}>
                Kategoriden bağımsızdır; ürün görselinin üstünde küçük bir yazı olarak görünür. Dünya Lezzetleri, Çok Satanlar ve Şefin İmza
                Lezzeti yukarıdaki “Ürün Rozetleri” bölümünden verilir.{" "}
                {multi ? "Bir üründe birden fazla etiket olabilir. " : "Bu veritabanında şimdilik bir ürüne tek etiket verilebilir (migration 0023 bekleniyor). "}
                <button type="button" className="font-semibold text-neutral-700 underline underline-offset-2" onClick={() => setManageOpen((v) => !v)}>
                  {manageOpen ? "Etiket yönetimini kapat" : "Etiketleri yönet"}
                </button>
              </p>
            </div>
            <div>
              <label htmlFor="px-code" className={labelClass}>Ürün kodu</label>
              <input
                id="px-code"
                className={`${inputClass} uppercase`}
                value={productCode}
                maxLength={DETAIL_LIMITS.codeMax}
                disabled={disabled}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="Örn. KP-014"
                onChange={(e) => {
                  touch();
                  setProductCode(e.target.value.toUpperCase());
                }}
              />
              <p className={hintClass}>Excel ile güncellemede ürünü eşleştirir; tekrar yüklemede kopya oluşmaz.</p>
              {fieldError("productCode")}
            </div>
          </div>

          {manageOpen && (
            <TagManager
              tags={tags}
              disabled={disabled}
              onTags={(next) => {
                setTags(next);
                setLabelIds((cur) => cur.filter((id) => next.some((t) => t.id === id)));
              }}
            />
          )}

          <div>
            <label htmlFor="px-ingredients" className={labelClass}>İçindekiler</label>
            <textarea
              id="px-ingredients"
              rows={4}
              className={`${inputClass} h-auto py-2`}
              value={ingredients}
              maxLength={DETAIL_LIMITS.ingredientsMax}
              disabled={disabled}
              placeholder="Ürünün içerdiği malzemeler, etiketteki sırayla"
              onChange={(e) => {
                touch();
                setIngredients(e.target.value);
              }}
            />
            <p className={hintClass}>İçindekilerden alerjen tahmin edilmez; alerjenleri aşağıda ayrıca işaretleyin.</p>
            {fieldError("ingredients")}
          </div>

          <fieldset>
            <legend className={labelClass}>Alerjen bilgisi</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-neutral-800">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="px-status"
                  checked={!declared}
                  disabled={disabled}
                  onChange={() => {
                    touch();
                    setDeclared(false);
                  }}
                />
                Henüz girilmedi
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="px-status"
                  checked={declared}
                  disabled={disabled}
                  onChange={() => {
                    touch();
                    setDeclared(true);
                  }}
                />
                Alerjen bilgisi girildi
              </label>
            </div>
            <p className={hintClass}>
              “Henüz girilmedi” seçiliyken üründe alerjen bilgisinin eklenmediği yazar; ürün hiçbir zaman alerjensiz gösterilmez.
              Hiçbir alerjen işaretlenmeden “girildi” kaydedilirse “Bu ürün için alerjen bildirilmemiştir.” yazar.
            </p>
          </fieldset>

          <div className={`divide-y divide-neutral-100 rounded border border-neutral-200 ${declared ? "" : "opacity-60"}`}>
            {ALLERGENS.map((a) => {
              const nutsAny = a.id === "tree_nuts" && Object.values(nutLevels).some((l) => l !== "none");
              return (
                <div key={a.id} className="px-3 py-2.5">
                  <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <span className="flex items-center gap-2.5 text-[13px] font-medium text-neutral-800">
                      <AllergenIcon id={a.id} size={30} />
                      {a.fullLabel}
                    </span>
                    {levelControl(a.fullLabel, levels[a.id] ?? "none", (l) => setLevels((cur) => ({ ...cur, [a.id]: l })))}
                  </div>
                  {a.id === "tree_nuts" && (
                    <div className="mt-2.5 space-y-1.5 border-l-2 border-neutral-100 pl-3">
                      <p className="text-[11.5px] text-neutral-500">
                        Tür seçilirse sert kabuklu meyve kendiliğinden işaretlenir{nutsAny ? "" : " (isteğe bağlı)"}.
                      </p>
                      {NUTS.map((n) => (
                        <div key={n.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                          <span className="text-[12.5px] leading-snug text-neutral-700">{n.label}</span>
                          {levelControl(n.label, nutLevels[n.id] ?? "none", (l) => setNutLevels((cur) => ({ ...cur, [n.id]: l })), true)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <label htmlFor="px-lactose" className="text-[13px] font-medium text-neutral-800">
                Laktoz <span className="font-normal text-neutral-500">(sütten ayrı bilgi)</span>
              </label>
              <select
                id="px-lactose"
                className={`${inputClass} w-auto min-w-[160px]`}
                value={lactose ?? ""}
                disabled={disabled || !declared}
                onChange={(e) => {
                  touch();
                  setLactose((e.target.value || null) as LactoseInfo);
                }}
              >
                <option value="">Belirtilmedi</option>
                <option value="contains">{LACTOSE_LABEL.contains}</option>
                <option value="free">{LACTOSE_LABEL.free}</option>
              </select>
            </div>
          </div>
          {fieldError("allergens")}

          <div>
            <label htmlFor="px-warning" className={labelClass}>Alerjen uyarısı (isteğe bağlı)</label>
            <textarea
              id="px-warning"
              rows={2}
              className={`${inputClass} h-auto py-2`}
              value={warning}
              maxLength={DETAIL_LIMITS.warningMax}
              disabled={disabled}
              placeholder="Örn. Ürünlerimiz fındık ve susam kullanılan bir mutfakta hazırlanmaktadır."
              onChange={(e) => {
                touch();
                setWarning(e.target.value);
              }}
            />
            {fieldError("warning")}
          </div>

          <div className="space-y-2">
            {error && (
              <p role="alert" className="rounded border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-900">{error}</p>
            )}
            {done && (
              <p role="status" className="rounded border border-neutral-900 px-3 py-2 text-[12.5px] font-medium text-neutral-900">{done}</p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!savable || busy || !dirty}
                onClick={() => void save()}
                className="rounded-md bg-neutral-900 px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
              >
                {busy ? "Kaydediliyor…" : "Alerjen ve etiketi kaydet"}
              </button>
              {productId === null && <span className="text-[12px] text-neutral-500">Önce ürünü taslak olarak kaydedin; sonra bu bilgiler kaydedilebilir.</span>}
            </div>
            <p className="text-[11.5px] leading-relaxed text-neutral-400">
              Bu bölüm ayrı kaydedilir; ürünün fiyatını, stoğunu ve yayın durumunu değiştirmez.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <p className={labelClass}>Müşteri önizlemesi</p>
          <div className="rounded-lg border border-neutral-200 bg-cream-light p-4">
            <div className="relative mb-4 aspect-square w-full max-w-[220px] overflow-hidden rounded-md bg-cream">
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-[12px] text-taupe">Kart görseli</div>
              )}
              <ProductMarks marks={marks} country={country} className="absolute left-2.5 top-2.5" />
              {previewLabel && <ProductLabel label={previewLabel} />}
            </div>
            {previewLabel && (
              <p className="mb-1 font-sans text-[10.5px] font-medium uppercase tracking-[0.16em] text-burgundy">{previewLabel}</p>
            )}
            <p className="mb-4 font-serif text-[20px] leading-tight text-burgundy">{productName.trim() || "Ürün adı"}</p>
            <ProductAllergenSection description={description} ingredients={ingredients} info={info} />
          </div>
        </div>
      </div>
    </Panel>
  );
}

/** Create, rename, (de)activate and delete labels; the three badges can only be switched on or off. Deleting a label never deletes a product. */
function TagManager({ tags, disabled, onTags }: { tags: ProductTag[]; disabled: boolean; onTags: (t: ProductTag[]) => void }) {
  const [newName, setNewName] = useState("");
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const call = async (key: string, method: "POST" | "PATCH" | "DELETE", body: Record<string, unknown>, ok: (data: Record<string, unknown>) => string) => {
    setBusy(key);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/product-tags", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await jsonOf(res);
      if (!res.ok || !data?.tags) {
        setMessage((data?.error as string) ?? "İşlem yapılamadı. Lütfen tekrar deneyin.");
        return false;
      }
      onTags(data.tags as ProductTag[]);
      setMessage(ok(data));
      return true;
    } catch {
      setMessage("Bağlantı kurulamadı; değişiklik yapılmadı.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded border border-neutral-200 bg-neutral-50 p-3">
      <p className="mb-2 text-[12.5px] font-semibold text-neutral-800">Etiketler</p>
      <ul className="space-y-1.5">
        {tags.length === 0 && <li className="text-[12.5px] text-neutral-500">Henüz etiket yok.</li>}
        {tags.map((t) => {
          const editing = edit[t.id] !== undefined;
          return (
            <li key={t.id} className="flex flex-wrap items-center gap-2 rounded bg-white px-2 py-1.5">
              {editing ? (
                <input
                  aria-label={`${t.name} yeni adı`}
                  className="h-8 min-w-0 flex-1 rounded border border-neutral-300 px-2 text-[13px]"
                  value={edit[t.id]}
                  maxLength={TAG_LIMITS.nameMax}
                  onChange={(e) => setEdit((cur) => ({ ...cur, [t.id]: e.target.value }))}
                />
              ) : (
                <span className="min-w-0 flex-1 text-[13px] text-neutral-900">
                  {t.mark && <MarkIcon mark={t.mark} className="mr-1.5 inline h-4 w-4 align-[-3px] text-[#6E2230]" />}
                  {t.name}{" "}
                  <span className="text-[11.5px] text-neutral-500">
                    · {t.mark && "rozet · "}
                    {t.productCount} ürün{t.active ? "" : " · pasif"}
                  </span>
                </span>
              )}
              {editing ? (
                <>
                  <button
                    type="button"
                    className={smallButton}
                    disabled={disabled || busy !== null}
                    onClick={async () => {
                      if (await call(t.id, "PATCH", { id: t.id, name: edit[t.id] }, () => "Etiket adı değişti.")) {
                        setEdit((cur) => without(cur, t.id));
                      }
                    }}
                  >
                    Kaydet
                  </button>
                  <button type="button" className={smallButton} onClick={() => setEdit((cur) => without(cur, t.id))}>
                    Vazgeç
                  </button>
                </>
              ) : (
                <>
                  {!t.mark && (
                    <button type="button" className={smallButton} disabled={disabled || busy !== null} onClick={() => setEdit((cur) => ({ ...cur, [t.id]: t.name }))}>
                      Düzenle
                    </button>
                  )}
                  <button
                    type="button"
                    className={smallButton}
                    disabled={disabled || busy !== null}
                    onClick={() =>
                      void call(t.id, "PATCH", { id: t.id, active: !t.active }, () =>
                        t.active ? "Etiket pasif: atanmış ürünlerde kalır ama sitede görünmez." : "Etiket yeniden etkin.",
                      )
                    }
                  >
                    {t.active ? "Pasifleştir" : "Etkinleştir"}
                  </button>
                  {!t.mark && (
                    <button
                      type="button"
                      className={smallButton}
                      disabled={disabled || busy !== null}
                      onClick={() => {
                        const warn = t.productCount > 0 ? ` ${t.productCount} üründen kaldırılacak; ürünler silinmez.` : "";
                        if (!window.confirm(`“${t.name}” etiketi silinsin mi?${warn}`)) return;
                        void call(t.id, "DELETE", { id: t.id }, (d) => `Etiket silindi${Number(d.removedFromProducts) > 0 ? `; ${d.removedFromProducts} üründen kaldırıldı` : ""}. Ürünler silinmedi.`);
                      }}
                    >
                      Sil
                    </button>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
      <form
        className="mt-3 flex flex-wrap items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await call("new", "POST", { name: newName }, () => "Etiket eklendi.")) setNewName("");
        }}
      >
        <input
          aria-label="Yeni etiket adı"
          className="h-8 min-w-0 flex-1 rounded border border-neutral-300 bg-white px-2 text-[13px]"
          placeholder="Yeni etiket adı"
          value={newName}
          maxLength={TAG_LIMITS.nameMax}
          disabled={disabled}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button type="submit" className={smallButton} disabled={disabled || busy !== null || newName.trim().length < TAG_LIMITS.nameMin}>
          Etiket ekle
        </button>
      </form>
      {message && <p role="status" className="mt-2 text-[12px] font-medium text-neutral-800">{message}</p>}
      <p className="mt-2 text-[11.5px] text-neutral-400">
        Etiketi yalnızca Merkez yönetir. Silmek ürünü silmez; yalnızca etiketi kaldırır. Üç rozet silinemez; pasifleştirilen rozet ürünlerde kayıtlı
        kalır ama sitede görünmez.
      </p>
    </div>
  );
}
