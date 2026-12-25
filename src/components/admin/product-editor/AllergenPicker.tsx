"use client";

import { useId, useState } from "react";
import { ALLERGEN_BY_ID, checkDetails, NUT_BY_ID } from "@/lib/catalog/allergens";
import { EDITOR_LIMITS, type EditorAllergens } from "@/lib/catalog/editor-fields";
import { normalize } from "@/lib/search";
import { AllergenIcon } from "@/components/product/AllergenIcon";
import { hintClass, inputClass, labelClass, smallButton } from "./controls";

type Level = "contains" | "may";

const LISTS = {
  contains: { ids: "contains", nuts: "nutsContain", own: "customContains" },
  may: { ids: "mayContain", nuts: "nutsMayContain", own: "customMayContain" },
} as const;

/** One allergen of the list: an entry of the registry, or a kind of tree nut. */
type Item = { id: string; nut: boolean; label: string };
const allergen = (id: string, label = ALLERGEN_BY_ID.get(id)?.fullLabel ?? id): Item => ({ id, nut: false, label });
const nut = (id: string, label = NUT_BY_ID.get(id)?.label ?? id): Item => ({ id, nut: true, label });

const ITEMS: Item[] = [
  allergen("gluten"),
  allergen("egg"),
  allergen("milk"),
  allergen("soy"),
  allergen("peanut"),
  nut("pistachio"),
  nut("hazelnut"),
  nut("almond"),
  nut("walnut"),
  nut("other_nuts", "Diğer sert kabuklu yemişler"),
  allergen("tree_nuts", "Sert kabuklu yemişler (türü belirtilmeden)"),
  allergen("sesame"),
  allergen("mustard"),
  allergen("celery"),
  allergen("fish"),
  allergen("crustaceans"),
  allergen("molluscs"),
  allergen("lupin"),
  allergen("sulphites", "Kükürt dioksit ve sülfitler"),
];

/** the plain "tree nuts" entry counts only while no kind is named */
const has = (a: EditorAllergens, level: Level, item: Item): boolean => {
  const l = LISTS[level];
  return item.nut ? a[l.nuts].includes(item.id) : a[l.ids].includes(item.id) && (item.id !== "tree_nuts" || a[l.nuts].length === 0);
};

/** Ordered and complete by the same rules a save applies (a nut kind implies tree nuts, "içerir" wins). */
function tidy(a: EditorAllergens): EditorAllergens {
  const r = checkDetails({ allergens: a });
  return r.ok ? { ...r.value.allergens, warning: a.warning, customContains: a.customContains, customMayContain: a.customMayContain } : a;
}

/** `stored`: the product's allergens before this visit — its unspecified "tree nuts" isn't lost with a kind that was added and taken out again. */
function put(a: EditorAllergens, level: Level, item: Item, on: boolean, stored: EditorAllergens): EditorAllergens {
  const l = LISTS[level];
  const next: EditorAllergens = { ...a };
  const drop = (list: string[]) => list.filter((x) => x !== item.id);
  if (!item.nut) next[l.ids] = on ? [...a[l.ids], item.id] : drop(a[l.ids]);
  else {
    next[l.nuts] = on ? [...a[l.nuts], item.id] : drop(a[l.nuts]);
    const unspecified = stored[l.ids].includes("tree_nuts") && stored[l.nuts].length === 0;
    if (next[l.nuts].length === 0 && !unspecified) next[l.ids] = next[l.ids].filter((x) => x !== "tree_nuts");
  }
  return tidy(next);
}

/** "İçerir" or "Eser miktarda içerebilir": what is chosen, and a searchable list to choose from. */
export function AllergenPicker({ level, value, stored, onChange, disabled, ownLocked }: { level: Level; value: EditorAllergens; stored: EditorAllergens; onChange: (a: EditorAllergens) => void; disabled: boolean; ownLocked: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const title = level === "contains" ? "İçerir" : "Eser miktarda içerebilir";
  const l = LISTS[level];
  const chosen = ITEMS.filter((i) => has(value, level, i));
  const own = value[l.own];
  const q = normalize(query);
  const found = ITEMS.filter((i) => q === "" || normalize(i.label).includes(q));
  const typed = query.replace(/\s+/g, " ").trim();
  const canAdd =
    typed.length >= EDITOR_LIMITS.ownAllergenMin &&
    !found.some((i) => normalize(i.label) === q) &&
    ![...value.customContains, ...value.customMayContain].some((x) => normalize(x) === q) &&
    own.length < EDITOR_LIMITS.ownAllergens;
  const addOwn = () => {
    onChange({ ...value, [l.own]: [...own, typed] });
    setQuery("");
  };

  const chip = (key: string, icon: string, label: string, remove: () => void) => (
    <li key={key} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-neutral-300 bg-white py-1 pl-1.5 pr-1 text-[13px] text-neutral-900">
      <AllergenIcon id={icon} size={24} />
      {label}
      <button type="button" disabled={disabled} onClick={remove} aria-label={`${label}: ${title} listesinden çıkar`} className="flex h-7 w-7 items-center justify-center rounded-full text-[16px] leading-none text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50">
        ×
      </button>
    </li>
  );

  return (
    <div role="group" aria-labelledby={`${id}-t`} className="rounded-md border border-neutral-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${id}-t`} className={labelClass}>
          {title}
        </p>
        <button type="button" className={smallButton} disabled={disabled} aria-expanded={open} aria-controls={`${id}-l`} onClick={() => setOpen((v) => !v)}>
          {open ? "Listeyi kapat" : "Alerjen ekle"}
        </button>
      </div>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {chosen.map((i) => chip(i.id, i.nut ? "tree_nuts" : i.id, i.label, () => onChange(put(value, level, i, false, stored))))}
        {own.map((name) => chip(`own-${name}`, name, name, () => onChange({ ...value, [l.own]: own.filter((x) => x !== name) })))}
        {chosen.length + own.length === 0 && <li className="text-[12.5px] text-neutral-500">Seçilen alerjen yok.</li>}
      </ul>
      {open && (
        <div id={`${id}-l`} className="mt-3 border-t border-neutral-100 pt-3">
          <input
            type="search"
            aria-label={`${title}: alerjen ara`}
            placeholder="Alerjen ara veya kendi adınızı yazın…"
            className={inputClass}
            value={query}
            maxLength={EDITOR_LIMITS.ownAllergenMax}
            disabled={disabled}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (canAdd && found.length === 0 && !ownLocked) addOwn();
            }}
          />
          <div className="mt-2 grid gap-x-3 sm:grid-cols-2">
            {found.map((i) => {
              const elsewhere = level === "may" && has(value, "contains", i);
              return (
                <label key={i.id} className={`flex min-h-10 items-center gap-2.5 rounded px-1.5 text-[13px] sm:min-h-9 ${elsewhere ? "text-neutral-400" : "cursor-pointer text-neutral-800 hover:bg-neutral-50"}`}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-neutral-900"
                    checked={has(value, level, i)}
                    disabled={disabled || elsewhere}
                    onChange={(e) => onChange(put(value, level, i, e.target.checked, stored))}
                  />
                  <span>
                    {i.label}
                    {elsewhere && <span className="text-[11.5px]"> · “İçerir” listesinde</span>}
                  </span>
                </label>
              );
            })}
          </div>
          {canAdd && (
            <button type="button" disabled={disabled || ownLocked} onClick={addOwn} className={`${smallButton} mt-2`}>
              Özel alerjen olarak ekle: “{typed}”
            </button>
          )}
          {ownLocked && <p className={`${hintClass} mt-1`}>Listede olmayan bir alerjen veritabanı güncellemesinden (migration 0029) sonra eklenebilir.</p>}
        </div>
      )}
    </div>
  );
}
