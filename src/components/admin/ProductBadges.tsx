"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { BadgeChanges, ProductBadges } from "@/lib/catalog/badges";
import { sortMarks, type TagMark } from "@/lib/catalog/tags";
import { WORLD_COUNTRIES, WORLD_COUNTRY_ORDER, WORLD_NOTE_MAX, type WorldCountry } from "@/lib/catalog/world-flavours";
import { normalize } from "@/lib/search";
import { CountryFlag } from "@/components/catalog/CountryFlag";
import { MarkMedal } from "@/components/catalog/MarkMedal";
import { ProductMarks } from "@/components/catalog/ProductMarks";
import { WorldRibbon } from "@/components/catalog/WorldRibbon";
import { SLOT_WORDS, StatusSwitch } from "./StatusSwitch";
import { Badge, Panel } from "./ui";
import { useUnsavedWarning } from "./useUnsavedWarning";

/*
 * "Ürün Rozetleri": the three badges of one product — Dünya Lezzetleri with
 * its country (required) and story line, Çok Satanlar, Şefin İmza Lezzeti.
 * Saved on their own (PUT /api/admin/products/badges): only what was changed
 * here, only the badges — never the product's price, stock, photo, text or
 * category. The pictures are the shop's own badges.
 */

export type BadgesValue = {
  chef: boolean;
  bestseller: boolean;
  world: { country: WorldCountry | null; note: string } | null;
};

const NONE: BadgesValue = { chef: false, bestseller: false, world: null };

const valueOf = (b: ProductBadges): BadgesValue => ({ chef: b.chef, bestseller: b.bestseller, world: b.world && { country: b.world.country, note: b.world.note ?? "" } });

/** only what differs from the stored badges */
function changesOf(value: BadgesValue, saved: ProductBadges): BadgeChanges {
  const out: BadgeChanges = {};
  if (value.chef !== saved.chef) out.chef = value.chef;
  if (value.bestseller !== saved.bestseller) out.bestseller = value.bestseller;
  const { world } = value;
  if (world === null) {
    if (saved.world) out.world = null;
  } else if (world.country) {
    const note = world.note.replace(/\s+/g, " ").trim() || null;
    const noteChanged = note !== (saved.world?.note ?? null);
    if (!saved.world || world.country !== saved.world.country || noteChanged) out.world = { country: world.country, ...(noteChanged ? { note } : {}) };
  }
  return out;
}

type Load = "new" | "loading" | "ready" | "not-ready" | "failed";

/** One product's badges: read when the screen opens, changed on screen, saved together. */
export function useProductBadges(productId: string | null, onSaved?: (after: ProductBadges, before: ProductBadges) => void) {
  const [load, setLoad] = useState<Load>(productId ? "loading" : "new");
  const [saved, setSaved] = useState<ProductBadges | null>(null);
  const [value, setValue] = useState<BadgesValue>(NONE);
  /** false: a country can't be stored yet (migration 0028) */
  const [full, setFull] = useState(true);
  /** badges switched off for the whole shop */
  const [off, setOff] = useState<TagMark[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [countryMissing, setCountryMissing] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!productId) return;
    let cancelled = false;
    fetch(`/api/admin/products/badges?id=${encodeURIComponent(productId)}`, { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as { ready?: boolean; full?: boolean; badges?: ProductBadges; off?: TagMark[]; error?: string } | null;
        if (cancelled) return;
        if (res.ok && data?.ready === false) return setLoad("not-ready");
        if (!res.ok || !data?.badges) {
          setLoad("failed");
          setError(data?.error ?? "Rozet bilgisi alınamadı.");
          return;
        }
        setSaved(data.badges);
        setValue(valueOf(data.badges));
        setFull(data.full !== false);
        setOff(data.off ?? []);
        setError(null);
        setCountryMissing(false);
        setLoad("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setLoad("failed");
        setError("Rozet bilgisi alınamadı; bağlantıyı kontrol edin.");
      });
    return () => {
      cancelled = true;
    };
  }, [productId, attempt]);

  const change = (next: BadgesValue) => {
    setValue(next);
    setDone(null);
    setError(null);
    if (!next.world || next.world.country) setCountryMissing(false);
  };

  const changes = saved ? changesOf(value, saved) : {};
  const noCountry = value.world !== null && value.world.country === null;
  const dirty = saved !== null && (Object.keys(changes).length > 0 || (noCountry && saved.world === null));

  const save = async () => {
    if (!productId || !saved || busy || !dirty) return;
    if (noCountry) {
      setCountryMissing(true);
      setError("Dünya Lezzetleri rozeti için ülke seçin.");
      return;
    }
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await fetch("/api/admin/products/badges", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, stamp: saved.stamp, ...changes }),
      });
      const data = (await res.json().catch(() => null)) as { badges?: ProductBadges; error?: string } | null;
      if (!res.ok || !data?.badges) {
        setError(data?.error ?? "Kaydedilemedi. Lütfen tekrar deneyin.");
        return;
      }
      setSaved(data.badges);
      setValue(valueOf(data.badges));
      setDone("Rozetler kaydedildi; site birkaç saniye içinde güncellenir.");
      onSaved?.(data.badges, saved);
    } catch {
      setError("Bağlantı kurulamadı; kaydedilmedi. Lütfen tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  };

  const reload = () => {
    setLoad("loading");
    setError(null);
    setAttempt((n) => n + 1);
  };
  const undo = () => saved && change(valueOf(saved));

  const on = (["chef", "world", "bestseller"] as const).filter((m) => !off.includes(m) && (m === "world" ? value.world !== null : value[m]));
  return {
    load, value, change, full, off, busy, error, done, dirty, countryMissing, save, undo, reload,
    /** as the shop would show them */
    marks: sortMarks(on),
    country: value.world?.country ?? null,
  };
}

/* -------------------------------------------------------------------------- */

const COUNTRIES = WORLD_COUNTRY_ORDER.map((code) => ({ code, name: WORLD_COUNTRIES[code].name })).sort((a, b) => a.name.localeCompare(b.name, "tr"));

const labelClass = "block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-neutral-500";
const hintClass = "text-[11.5px] leading-relaxed text-neutral-500";

/** The collection's countries with their flags; one has to be chosen. */
function CountryPicker({ value, onChange, disabled, missing }: { value: WorldCountry | null; onChange: (c: WorldCountry) => void; disabled: boolean; missing: boolean }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const q = normalize(query);
  const listed = COUNTRIES.filter((c) => q === "" || normalize(c.name).includes(q));
  return (
    <div role="radiogroup" aria-labelledby={`${id}-l`} aria-required aria-invalid={missing || undefined} aria-describedby={missing ? `${id}-e` : undefined}>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span id={`${id}-l`} className={labelClass}>
          Ülke <span className="font-medium normal-case tracking-normal">(zorunlu)</span>
        </span>
        <input
          type="search"
          aria-label="Ülke ara"
          placeholder="Ülke ara…"
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          className="h-9 w-full rounded border border-neutral-300 bg-white px-2.5 text-[16px] text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none disabled:bg-neutral-50 sm:w-[180px] sm:text-[13px]"
        />
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {listed.map((c) => {
          const on = value === c.code;
          return (
            <label
              key={c.code}
              className={`flex min-h-11 items-center gap-2 rounded-md border px-2.5 text-[13px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-neutral-900 ${
                on ? "border-neutral-900 bg-neutral-900/[0.04] font-semibold text-neutral-900" : "border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400"
              } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
            >
              <input type="radio" name={id} value={c.code} checked={on} disabled={disabled} onChange={() => onChange(c.code)} className="sr-only" />
              <CountryFlag country={c.code} className="h-[14px] w-[21px]" />
              {c.name}
            </label>
          );
        })}
      </div>
      {listed.length === 0 && <p className="py-2 text-[12.5px] text-neutral-500">Bu aramaya uyan ülke yok.</p>}
      {missing && (
        <p id={`${id}-e`} role="alert" className="mt-1.5 text-[12px] font-medium text-neutral-900 underline decoration-neutral-400 underline-offset-2">
          Ülke seçin.
        </p>
      )}
    </div>
  );
}

/** The three badges as switches, with the country and story of Dünya Lezzetleri. Nothing is saved here. */
export function ProductBadgesFields({
  value,
  onChange,
  disabled,
  off = [],
  countryMissing = false,
}: {
  value: BadgesValue;
  onChange: (next: BadgesValue) => void;
  disabled: boolean;
  /** badges switched off for the whole shop */
  off?: readonly TagMark[];
  /** saving was tried without a country */
  countryMissing?: boolean;
}) {
  const noteId = useId();
  // switched off and on again before saving: the country and the story are still there
  const lastWorld = useRef<BadgesValue["world"]>(null);
  useEffect(() => {
    if (value.world) lastWorld.current = value.world;
  }, [value.world]);

  const toggle = (mark: TagMark) =>
    onChange(mark === "world" ? { ...value, world: value.world ? null : (lastWorld.current ?? { country: null, note: "" }) } : { ...value, [mark]: !value[mark] });

  const rows: { mark: TagMark; name: string; hint: string; on: boolean }[] = [
    { mark: "world", name: "Dünya Lezzetleri", hint: "Ürün Dünya Lezzetleri satış sayfasına da eklenir; kendi kategorisi değişmez.", on: value.world !== null },
    { mark: "bestseller", name: "Çok Satanlar", hint: "“Çok Satanlar” sıralamasında ve filtrelerinde öne çıkar.", on: value.bestseller },
    { mark: "chef", name: "Şefin İmza Lezzeti", hint: "Sitede “Şefin Seçimi” adıyla görünür.", on: value.chef },
  ];

  return (
    <div className="divide-y divide-neutral-200 rounded border border-neutral-200">
      {rows.map((r) => (
        <div key={r.mark} className="px-3 py-3">
          <div className="flex items-center gap-3">
            <span className="flex w-10 shrink-0 justify-center">
              {r.mark === "world" ? <WorldRibbon country={value.world?.country ?? null} className="h-[43px] w-[30px]" /> : <MarkMedal mark={r.mark} className="h-10 w-10" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-semibold text-neutral-900">{r.name}</span>
              <span className={`block ${hintClass}`}>
                {r.hint}
                {off.includes(r.mark) && " Bu rozet şu an bütün site için pasif; ürüne verilse de görünmez."}
              </span>
            </span>
            <StatusSwitch state={r.on ? "on" : "off"} saving={false} disabled={disabled} onToggle={() => toggle(r.mark)} label={`${r.name} rozeti`} words={SLOT_WORDS} />
          </div>
          {r.mark === "world" && value.world && (
            <div className="mt-3 space-y-4 border-t border-neutral-100 pt-3 sm:pl-[52px]">
              <CountryPicker value={value.world.country} disabled={disabled} missing={countryMissing} onChange={(country) => onChange({ ...value, world: { note: value.world?.note ?? "", country } })} />
              <div>
                <label htmlFor={noteId} className={`${labelClass} mb-1`}>
                  Kısa hikâye <span className="font-medium normal-case tracking-normal">(isteğe bağlı)</span>
                </label>
                <textarea
                  id={noteId}
                  rows={2}
                  maxLength={WORLD_NOTE_MAX}
                  value={value.world.note}
                  disabled={disabled}
                  onChange={(e) => onChange({ ...value, world: { country: value.world?.country ?? null, note: e.target.value } })}
                  className="w-full rounded border border-neutral-300 bg-white px-2.5 py-2 text-[16px] leading-relaxed text-neutral-900 focus:border-neutral-900 focus:outline-none disabled:bg-neutral-50 sm:text-[13px]"
                />
                <p className={hintClass}>
                  Ürün sayfasında ülkenin altında görünür; boşsa gösterilmez. {value.world.note.trim().length}/{WORLD_NOTE_MAX}
                </p>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** "Ürün Rozetleri" on the product screen, with its own save button and a preview of the card photo. */
export function ProductBadgesPanel({ badges, canSave, imageUrl }: { badges: ReturnType<typeof useProductBadges>; canSave: boolean; imageUrl: string | null }) {
  const { load, dirty, busy } = badges;
  const locked = !canSave || load !== "ready";
  useUnsavedWarning(dirty, "Kaydedilmemiş rozet değişiklikleri var. Ayrılırsanız kaybolacak. Devam edilsin mi?");
  return (
    <Panel title="Ürün Rozetleri" action={dirty ? <Badge strong>Kaydedilmedi</Badge> : load === "ready" ? <Badge>Kayıtlı</Badge> : undefined}>
      <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_220px]">
        <div className="space-y-3">
          {load === "loading" && <p role="status" className="text-[12.5px] text-neutral-500">Rozetler yükleniyor…</p>}
          {load === "not-ready" && (
            <p role="alert" className="rounded border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
              Kayıt yapılamaz: etiket tabloları bu veritabanında henüz kurulmadı (migration 0018).
            </p>
          )}
          {load === "ready" && !badges.full && (
            <p role="status" className="rounded border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] leading-relaxed text-neutral-800">
              Rozetler açılıp kapatılabilir. Ülke ve hikâye değişikliği ile koleksiyona yeni ürün eklemek için veritabanı güncellemesi (migration 0028)
              bekleniyor; o zamana kadar mevcut ülkeler aynen gösterilir.
            </p>
          )}
          <ProductBadgesFields value={badges.value} onChange={badges.change} disabled={locked || busy} off={badges.off} countryMissing={badges.countryMissing} />
          {badges.error && (
            <p role="alert" className="rounded border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-900">
              {badges.error}
            </p>
          )}
          {badges.done && (
            <p role="status" className="rounded border border-neutral-900 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
              {badges.done}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              disabled={locked || busy || !dirty}
              onClick={() => void badges.save()}
              className="min-h-9 rounded-md bg-neutral-900 px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
            >
              {busy ? "Kaydediliyor…" : "Rozetleri kaydet"}
            </button>
            {dirty && !busy && (
              <button type="button" onClick={badges.undo} className="min-h-9 text-[12.5px] font-semibold text-neutral-600 underline underline-offset-2 hover:text-neutral-900">
                Vazgeç
              </button>
            )}
            {(load === "failed" || (badges.error !== null && load === "ready")) && (
              <button type="button" onClick={badges.reload} className="min-h-9 text-[12.5px] font-semibold text-neutral-600 underline underline-offset-2 hover:text-neutral-900">
                Rozetleri yeniden yükle
              </button>
            )}
            {load === "new" && <span className="text-[12px] text-neutral-500">Önce ürünü taslak olarak kaydedin; sonra rozet verilebilir.</span>}
          </div>
          <p className={hintClass}>Rozetler ürünün tamamı içindir; ürünün fiyatını, stoğunu, görselini, metinlerini ve kategorisini değiştirmez.</p>
        </div>
        <div>
          <p className={`${labelClass} mb-1.5`}>Ürün kartında</p>
          <div className="relative aspect-square w-full max-w-[220px] overflow-hidden rounded-md bg-cream">
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center text-[12px] text-taupe">Kart görseli</span>
            )}
            <ProductMarks marks={badges.marks} country={badges.country} className="absolute left-2.5 top-2.5" />
          </div>
          {badges.marks.length === 0 && <p className={`${hintClass} mt-1.5`}>Bu üründe rozet yok.</p>}
        </div>
      </div>
    </Panel>
  );
}

/* -------------------------------------------------------------------------- */

const LIST_NAME: Record<TagMark, string> = { world: "Dünya Lezzetleri", bestseller: "Çok Satanlar", chef: "Şefin İmza Lezzeti" };

/** The badges beside a product's name in the panel's list: small and still, the name on hover, focus or tap. */
export function BadgeIcons({ marks, country }: { marks: readonly TagMark[]; country: WorldCountry | null }) {
  if (marks.length === 0) return null;
  return (
    <span className="ml-1.5 inline-flex items-center gap-1 align-middle [&_.pm-spark]:animate-none [&_.pm-sweep]:hidden [&_.wr-sweep]:hidden">
      {marks.map((m) => {
        const name = m === "world" && country ? `${LIST_NAME[m]} · ${WORLD_COUNTRIES[country].name}` : LIST_NAME[m];
        return (
          <span key={m} role="img" tabIndex={0} aria-label={`Rozet: ${name}`} className="group/rozet relative inline-flex rounded-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-neutral-900">
            {m === "world" ? <WorldRibbon country={country} className="h-[23px] w-4" /> : <MarkMedal mark={m} className="h-[22px] w-[22px]" />}
            <span
              aria-hidden
              className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-neutral-900 px-2 py-1 text-[11px] font-medium text-white group-hover/rozet:block group-focus/rozet:block"
            >
              {name}
            </span>
          </span>
        );
      })}
    </span>
  );
}
