"use client";

import { useEffect, useId, useState } from "react";
import { formatTL } from "@/lib/cart-utils";
import { SIZE_OPTIONS, standardOptionLabel, variantKindFor } from "@/lib/data";
import { EDITOR_LIMITS, inList, optionKeyFor, photosFor, sameValue, sellableKeys, sellAs, sellingWay, type EditorOption, type SellingWay } from "@/lib/catalog/editor-fields";
import { EDITOR_FIELD, optionName } from "@/lib/catalog/editor-words";
import { OPTION_LABEL_MAX, PRODUCT_LIMITS } from "@/lib/catalog/rules";
import { KG_KEY, WEIGHT_STEPS, weightPrice } from "@/lib/catalog/weight";
import { SLOT_WORDS, StatusSwitch } from "../StatusSwitch";
import { Panel } from "../ui";
import { Choice, errorClass, FieldNotes, hintClass, inputClass, labelClass, linkButton, smallButton } from "./controls";
import { useEditor } from "./context";

const PRICE_FORM = `1250 veya 1250,50 biçiminde girin (en fazla ${PRODUCT_LIMITS.maxPrice.toLocaleString("tr-TR")} TL).`;

/** "1250" / "1250,5" -> a price; empty -> null; anything else can't be read */
function parsePrice(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(t)) return undefined;
  const n = Number(t.replace(",", "."));
  return n > 0 && n <= PRODUCT_LIMITS.maxPrice ? n : undefined;
}

const UNITS = ["Adet", "Porsiyon", "Tepsi", "Kutu", "Paket", "Dilim"];

export function PricesTab() {
  const { draft, change, locked, support, meta } = useEditor();
  const { options, categorySlug, salesUnit } = draft;
  // without an option nothing says how the product is sold: the way chosen here, else the category's usual one
  const [picked, setPicked] = useState<SellingWay | null>(null);
  const way = options.length === 0 && picked ? picked : sellingWay(options, categorySlug);
  const disabled = locked("options");
  // before the first price there is nothing stored to show: the chosen way decides which input stands there
  const shown: EditorOption[] = options.length === 0 && way !== "list" ? sellAs(way, [], null, false) : options;
  const set = (next: EditorOption[]) => {
    // a default that is no longer for sale goes back to automatic, the photos of a deleted option to the product's own
    const lost = draft.defaultOption !== null && !sellableKeys(next).includes(draft.defaultOption);
    const gallery = photosFor(next, draft);
    change({ options: next, ...(lost ? { defaultOption: null } : {}), ...(sameValue(gallery, draft.gallery) ? {} : { gallery }) });
  };
  const setOption = (key: string, patch: Partial<EditorOption>) => set(shown.map((o) => (o.key === key ? { ...o, ...patch } : o)));
  const on = shown.filter((o) => o.on);
  const off = shown.filter((o) => !o.on);

  return (
    <div className="space-y-5">
      <Panel title="Satış şekli">
        <div className="space-y-2 p-4">
          <Choice<SellingWay>
            name="Ürün nasıl satılıyor?"
            value={way}
            disabled={disabled}
            options={[
              { value: "single", label: "Tek fiyat" },
              { value: "weight", label: "Kilogramla" },
              { value: "list", label: "Seçenekli" },
            ]}
            onChange={(next) => {
              const lost = next !== "list" && options.filter((o) => o.on).length > 1;
              const what = support.full ? "Diğer seçenekler satıştan kalkacak; fiyatlarıyla birlikte burada saklanır." : "Diğer seçenekler kaldırılacak.";
              if (lost && !window.confirm(`Ürün ${next === "single" ? "tek fiyatla" : "yalnızca kilogramla"} satılacak. ${what} Devam edilsin mi?`)) return;
              setPicked(next);
              set(sellAs(next, options, salesUnit, support.full));
            }}
          />
          <p className={hintClass}>
            {way === "single" && "Ürünün tek bir fiyatı olur; müşteri yalnızca adedi seçer."}
            {way === "weight" && "Yalnızca 1 kg fiyatı girilir. Müşteri 500 g, 750 g ve 1 kg arasından seçer; açılışta 1 kg seçilidir."}
            {way === "list" && "Kişi sayısı, boyut, porsiyon, paket gibi seçenekler; her birinin fiyatı ayrıdır."}
          </p>
        </div>
      </Panel>

      <Panel title="Fiyatlar">
        <div data-field="options" className="space-y-4 p-4">
          {way !== "list" ? (
            <div className="flex flex-wrap items-end gap-4">
              <PriceInput option={shown[0]} label={way === "weight" ? "1 kg fiyatı" : "Fiyat"} onPrice={(price) => setOption(shown[0].key, { price })} />
              {way === "single" && <UnitField />}
            </div>
          ) : (
            <>
              {on.length > 0 && (
                <ul className="divide-y divide-neutral-200 rounded-md border border-neutral-200">
                  {on.map((o) => (
                    <OptionRow key={o.key} option={o} options={options} onChange={(patch) => setOption(o.key, patch)} onList={set} />
                  ))}
                </ul>
              )}
              {on.length === 0 && <p className="text-[12.5px] text-neutral-600">Satışta seçenek yok. Aşağıdan seçenek ekleyin.</p>}
              <AddOption options={options} disabled={disabled} onAdd={(o) => set([...inList(options, salesUnit), o])} />
            </>
          )}
          {off.length > 0 && (
            <div>
              <p className={`${labelClass} mb-1.5`}>Satışta olmayanlar</p>
              <ul className="divide-y divide-neutral-200 rounded-md border border-dashed border-neutral-300">
                {off.map((o) => (
                  <OptionRow
                    key={o.key}
                    option={o}
                    options={options}
                    onChange={(patch) => (patch.on ? set(inList(shown, salesUnit).map((x) => (x.key === o.key ? { ...x, ...(x.key === "" ? { key: optionKeyFor(salesUnit ?? "Adet", options), label: salesUnit ?? "Adet" } : {}), on: true } : x))) : setOption(o.key, patch))}
                    onList={set}
                  />
                ))}
              </ul>
            </div>
          )}
          <FieldNotes field="options" hint={meta?.publishedAt ? "Yeni fiyat, kaydedildikten sonraki siparişlerde geçerlidir. Verilmiş siparişlerdeki ürün ve fiyat bilgisi değişmez." : undefined} />
        </div>
      </Panel>

      {sellableKeys(shown).length > 1 && <DefaultOption options={shown} />}
    </div>
  );
}

/** The price as it is typed; what can't be read stays in sight and holds the save back. */
function PriceInput({ option, label, onPrice }: { option: EditorOption; label: string; onPrice: (price: number | null) => void }) {
  const { revision } = useEditor();
  return <PriceText key={`${option.key}@${revision}`} option={option} label={label} onPrice={onPrice} />;
}

function PriceText({ option, label, onPrice }: { option: EditorOption; label: string; onPrice: (price: number | null) => void }) {
  const { locked, hold } = useEditor();
  const id = useId();
  const [text, setText] = useState(option.price === null ? "" : String(option.price).replace(".", ","));
  // an input that goes away takes what was wrong with it along
  useEffect(() => () => hold(`price:${option.key}`, null), [hold, option.key]);
  const bad = parsePrice(text) === undefined;
  return (
    <div>
      <label htmlFor={id} className={`${labelClass} mb-1`}>
        {label}
      </label>
      <span className="flex items-center gap-1.5">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          aria-label={`${optionName(option)} fiyatı (TL)`}
          aria-invalid={bad || undefined}
          className={`${inputClass} w-[120px] text-right tabular-nums sm:w-[120px]`}
          value={text}
          disabled={locked("options")}
          onChange={(e) => {
            setText(e.target.value);
            const price = parsePrice(e.target.value);
            hold(`price:${option.key}`, price === undefined ? `${optionName(option)} fiyatını ${PRICE_FORM}` : null);
            if (price !== undefined) onPrice(price);
          }}
        />
        <span className="text-[12.5px] text-neutral-500">TL</span>
      </span>
      {bad && <p className={`mt-1 ${errorClass}`}>Fiyatı {PRICE_FORM}</p>}
      {option.key === KG_KEY && option.price !== null && !bad && (
        <p className={`mt-1 tabular-nums ${hintClass}`}>
          {WEIGHT_STEPS.filter((w) => w.id !== KG_KEY)
            .map((w) => `${w.label}: ${formatTL(weightPrice(option.price!, w.grams))}`)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}

function UnitField() {
  const { draft, change, locked } = useEditor();
  const id = useId();
  const listed = draft.salesUnit === null || UNITS.includes(draft.salesUnit);
  const [other, setOther] = useState(false);
  const own = other || !listed;
  return (
    <div data-field="salesUnit" className="min-w-0">
      <label htmlFor={id} className={`${labelClass} mb-1`}>
        {EDITOR_FIELD.salesUnit.label}
      </label>
      <span className="flex flex-wrap gap-2">
        <select
          id={id}
          className={`${inputClass} w-[150px] sm:w-[150px]`}
          value={own ? "*" : (draft.salesUnit ?? "")}
          disabled={locked("salesUnit")}
          onChange={(e) => {
            setOther(e.target.value === "*");
            change({ salesUnit: e.target.value === "*" ? (listed ? null : draft.salesUnit) : e.target.value || null });
          }}
        >
          <option value="">Belirtilmedi</option>
          {UNITS.map((u) => (
            <option key={u}>{u}</option>
          ))}
          <option value="*">Diğer…</option>
        </select>
        {own && (
          <input
            aria-label="Satış birimi adı"
            className={`${inputClass} w-[150px] sm:w-[150px]`}
            maxLength={EDITOR_LIMITS.salesUnit}
            value={draft.salesUnit ?? ""}
            placeholder="Örn. Kavanoz"
            disabled={locked("salesUnit")}
            onChange={(e) => change({ salesUnit: e.target.value || null })}
          />
        )}
      </span>
      <FieldNotes field="salesUnit" hint={draft.salesUnit ? `Fiyatın yanında “1 ${draft.salesUnit.trim()}” yazar.` : "Boşsa fiyatın yanında birim yazmaz."} />
    </div>
  );
}

function OptionRow({ option: o, options, onChange, onList }: { option: EditorOption; options: EditorOption[]; onChange: (patch: Partial<EditorOption>) => void; onList: (next: EditorOption[]) => void }) {
  const { draft, base, locked, support, photoUrl, openTab } = useEditor();
  const id = useId();
  const disabled = locked("options");
  const name = optionName(o);
  const standard = o.key === KG_KEY ? "1 kg" : standardOptionLabel(o.key);
  const stored = base.options.some((x) => x.key === o.key && x.on);
  // a list with names of the product's own is shown as it stands; the site's standard sizes go smallest first
  const ordered = options.some((x) => x.label) && o.on;
  const same = options.filter((x) => x.on);
  const at = same.findIndex((x) => x.key === o.key);
  const move = (by: -1 | 1) => {
    const other = same[at + by];
    onList(options.map((x) => (x.key === o.key ? other : x.key === other.key ? o : x)));
  };
  const photos = draft.gallery.filter((g) => g.option === o.key);
  const canDelete = !o.on || !stored || !support.full;
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-3 px-3 py-3">
      {support.full && (
        <div className="max-sm:w-[96px]">
          <p className={`${labelClass} mb-1`}>Satışta</p>
          <StatusSwitch state={o.on ? "on" : "off"} saving={false} disabled={disabled} onToggle={() => onChange({ on: !o.on })} label={`${name} satışta`} words={SLOT_WORDS} />
        </div>
      )}
      <div className="min-w-0 flex-1 sm:min-w-[160px]">
        <label htmlFor={id} className={`${labelClass} mb-1`}>
          Seçenek adı
        </label>
        <input
          id={id}
          className={inputClass}
          maxLength={OPTION_LABEL_MAX}
          value={o.label ?? ""}
          placeholder={standard ?? "Örn. Porsiyon"}
          disabled={disabled || o.key === KG_KEY}
          onChange={(e) => onChange({ label: e.target.value || null })}
        />
        <p className={`mt-1 ${hintClass}`}>{o.key === KG_KEY ? "Müşteri 500 g, 750 g ve 1 kg arasından seçer." : standard ? "Boşsa sitenin standart adı kullanılır." : !o.label ? "Bu seçenek için ad gerekli." : ""}</p>
      </div>
      <PriceInput option={o} label="Fiyat" onPrice={(price) => onChange({ price })} />
      <div className="flex flex-col gap-1">
        <p className={labelClass}>Görseli</p>
        <button type="button" className={`${linkButton} flex min-h-9 items-center gap-1.5`} onClick={() => openTab("gorsel")}>
          {photos.slice(0, 3).map((g) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={g.image} src={photoUrl(g.image) ?? ""} alt="" className="h-9 w-9 rounded border border-neutral-200 object-cover" />
          ))}
          {photos.length > 3 && <span>+{photos.length - 3}</span>}
          {photos.length === 0 ? "Görsel ata" : "Değiştir"}
        </button>
      </div>
      <div className="flex items-center gap-1.5 self-end">
        {ordered && same.length > 1 && (
          <>
            <button type="button" className={`${smallButton} px-2.5`} disabled={disabled || at === 0} aria-label={`${name}: yukarı al`} onClick={() => move(-1)}>
              ↑
            </button>
            <button type="button" className={`${smallButton} px-2.5`} disabled={disabled || at === same.length - 1} aria-label={`${name}: aşağı al`} onClick={() => move(1)}>
              ↓
            </button>
          </>
        )}
        {canDelete && (
          <button
            type="button"
            className={smallButton}
            disabled={disabled}
            onClick={() => {
              if (base.options.some((x) => x.key === o.key) && !window.confirm(`“${name}” seçeneği üründen silinsin mi? Verilmiş siparişler değişmez.${photos.length > 0 ? " Görselleri ürünün genel görselleri arasına geçer." : ""}`)) return;
              onList(options.filter((x) => x.key !== o.key));
            }}
          >
            Sil
          </button>
        )}
      </div>
    </li>
  );
}

/** The sizes the category knows, 1 kg, or an option in Merkez's own words. */
function AddOption({ options, disabled, onAdd }: { options: EditorOption[]; disabled: boolean; onAdd: (o: EditorOption) => void }) {
  const { draft } = useEditor();
  const id = useId();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const kind = draft.categorySlug ? variantKindFor(draft.categorySlug) : "none";
  const has = (key: string) => options.some((o) => o.key === key);
  const quick = [...(kind === "none" || kind === "weight" ? [] : SIZE_OPTIONS[kind]), { id: KG_KEY, label: "Kilogram (1 kg)" }].filter((s) => !has(s.id));
  const full = options.length >= EDITOR_LIMITS.options;

  const addOwn = () => {
    const label = name.replace(/\s+/g, " ").trim();
    if (!label) return setProblem("Seçeneğin adını yazın.");
    if (/^(1\s*)?(kg|kilo|kilogram)$/i.test(label)) return setProblem("Kilogramla satış için “Kilogram (1 kg)” seçeneğini ekleyin.");
    if (options.some((o) => optionName(o).toLocaleLowerCase("tr") === label.toLocaleLowerCase("tr"))) return setProblem("Bu adla bir seçenek zaten var.");
    onAdd({ key: optionKeyFor(label, options), label, price: null, on: true });
    setName("");
    setProblem(null);
  };

  if (full) return <p className={hintClass}>Bir üründe en fazla {EDITOR_LIMITS.options} seçenek olabilir.</p>;
  return (
    <div className="space-y-2">
      <p className={labelClass}>Seçenek ekle</p>
      <div className="flex flex-wrap gap-1.5">
        {quick.map((s) => (
          <button key={s.id} type="button" className={smallButton} disabled={disabled} onClick={() => onAdd({ key: s.id, label: null, price: null, on: true })}>
            + {s.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          aria-label="Yeni seçeneğin adı"
          className={`${inputClass} w-[220px] sm:w-[220px]`}
          maxLength={OPTION_LABEL_MAX}
          placeholder="Örn. Porsiyon, 250 g, Büyük boy"
          value={name}
          disabled={disabled}
          onChange={(e) => {
            setName(e.target.value);
            setProblem(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            addOwn();
          }}
        />
        <button type="button" className={smallButton} disabled={disabled} onClick={addOwn}>
          Kendi seçeneğimi ekle
        </button>
      </div>
      {problem && <p role="alert" className={errorClass}>{problem}</p>}
    </div>
  );
}

function DefaultOption({ options }: { options: EditorOption[] }) {
  const { draft, change, locked } = useEditor();
  const id = useId();
  const keys = sellableKeys(options);
  const onlyWeight = keys.every((k) => WEIGHT_STEPS.some((w) => w.id === k));
  const named = (k: string) => optionName(options.find((o) => o.key === k) ?? { key: k });
  return (
    <Panel title={EDITOR_FIELD.defaultOption.label}>
      <div data-field="defaultOption" className="p-4">
        <label htmlFor={id} className="sr-only">
          {EDITOR_FIELD.defaultOption.label}
        </label>
        <select id={id} className={`${inputClass} sm:w-[280px]`} value={draft.defaultOption ?? ""} disabled={locked("defaultOption")} onChange={(e) => change({ defaultOption: e.target.value || null })}>
          <option value="">{onlyWeight ? "Otomatik: 1 kg" : "Otomatik: müşteri kendisi seçer"}</option>
          {keys.map((k) => (
            <option key={k} value={k}>
              {named(k)}
            </option>
          ))}
        </select>
        <FieldNotes field="defaultOption" hint="Ürün sayfası açıldığında seçili gelen ve ürün kartında fiyatı yazan seçenek." />
      </div>
    </Panel>
  );
}
