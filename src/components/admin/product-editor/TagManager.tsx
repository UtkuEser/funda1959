"use client";

import { useState } from "react";
import { TAG_LIMITS, type ProductTag } from "@/lib/catalog/tags";
import { MarkIcon } from "@/components/catalog/ProductMarks";
import { hintClass, inputClass, smallButton } from "./controls";

const without = <T,>(map: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(map).filter(([k]) => k !== key));

/**
 * The shop's labels: create, rename, (de)activate and delete; the three badges
 * can only be switched on or off. Saved right away, apart from the product
 * being edited. Deleting a label never deletes a product.
 */
export function TagManager({ tags, disabled, onTags }: { tags: ProductTag[]; disabled: boolean; onTags: (t: ProductTag[]) => void }) {
  const [newName, setNewName] = useState("");
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const off = disabled || busy;

  const call = async (method: "POST" | "PATCH" | "DELETE", body: Record<string, unknown>, ok: (removed: number) => string): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/product-tags", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => null)) as { tags?: ProductTag[]; removedFromProducts?: number; error?: string } | null;
      if (!res.ok || !data?.tags) {
        setMessage(data?.error ?? "İşlem yapılamadı. Lütfen tekrar deneyin.");
        return false;
      }
      onTags(data.tags);
      setMessage(ok(Number(data.removedFromProducts) || 0));
      return true;
    } catch {
      setMessage("Bağlantı kurulamadı; değişiklik yapılmadı.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    if (newName.trim().length >= TAG_LIMITS.nameMin && (await call("POST", { name: newName }, () => "Etiket eklendi."))) setNewName("");
  };

  return (
    <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3">
      <ul className="space-y-1.5">
        {tags.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-2 rounded bg-white px-2 py-1.5">
            {edit[t.id] !== undefined ? (
              <>
                <input
                  aria-label={`${t.name} yeni adı`}
                  className={`${inputClass} min-w-0 flex-1`}
                  value={edit[t.id]}
                  maxLength={TAG_LIMITS.nameMax}
                  onChange={(e) => setEdit((cur) => ({ ...cur, [t.id]: e.target.value }))}
                />
                <button
                  type="button"
                  className={smallButton}
                  disabled={off}
                  onClick={async () => {
                    if (await call("PATCH", { id: t.id, name: edit[t.id] }, () => "Etiket adı değişti.")) setEdit((cur) => without(cur, t.id));
                  }}
                >
                  Adı kaydet
                </button>
                <button type="button" className={smallButton} onClick={() => setEdit((cur) => without(cur, t.id))}>
                  Vazgeç
                </button>
              </>
            ) : (
              <>
                <span className="min-w-0 flex-1 text-[13px] text-neutral-900">
                  {t.mark && <MarkIcon mark={t.mark} className="mr-1.5 inline h-4 w-4 align-[-3px] text-[#6E2230]" />}
                  {t.name}{" "}
                  <span className="text-[11.5px] text-neutral-500">
                    · {t.mark && "rozet · "}
                    {t.productCount} ürün{t.active ? "" : " · pasif"}
                  </span>
                </span>
                {!t.mark && (
                  <button type="button" className={smallButton} disabled={off} aria-label={`${t.name}: adını değiştir`} onClick={() => setEdit((cur) => ({ ...cur, [t.id]: t.name }))}>
                    Adını değiştir
                  </button>
                )}
                <button
                  type="button"
                  className={smallButton}
                  disabled={off}
                  aria-label={`${t.name}: ${t.active ? "pasifleştir" : "etkinleştir"}`}
                  onClick={() => void call("PATCH", { id: t.id, active: !t.active }, () => (t.active ? "Etiket pasif: atanmış ürünlerde kalır ama sitede görünmez." : "Etiket yeniden etkin."))}
                >
                  {t.active ? "Pasifleştir" : "Etkinleştir"}
                </button>
                {!t.mark && (
                  <button
                    type="button"
                    className={smallButton}
                    disabled={off}
                    aria-label={`${t.name}: sil`}
                    onClick={() => {
                      const warn = t.productCount > 0 ? ` ${t.productCount} üründen kaldırılacak; ürünler silinmez.` : "";
                      if (window.confirm(`“${t.name}” etiketi silinsin mi?${warn}`)) void call("DELETE", { id: t.id }, (n) => `Etiket silindi${n > 0 ? `; ${n} üründen kaldırıldı` : ""}. Ürünler silinmedi.`);
                    }}
                  >
                    Sil
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          aria-label="Yeni etiket adı"
          className={`${inputClass} min-w-0 flex-1`}
          placeholder="Yeni etiket adı"
          value={newName}
          maxLength={TAG_LIMITS.nameMax}
          disabled={disabled}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void add();
          }}
        />
        <button type="button" className={smallButton} disabled={off || newName.trim().length < TAG_LIMITS.nameMin} onClick={() => void add()}>
          Etiket ekle
        </button>
      </div>
      {message && (
        <p role="status" className="mt-2 text-[12px] font-medium text-neutral-800">
          {message}
        </p>
      )}
      <p className={`mt-2 ${hintClass}`}>Bu listedeki değişiklikler bütün site için ve hemen geçerlidir. Üç rozet silinemez; pasifleştirilen rozet ürünlerde kayıtlı kalır ama sitede görünmez.</p>
    </div>
  );
}
