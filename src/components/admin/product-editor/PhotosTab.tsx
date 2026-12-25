"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { EDITOR_LIMITS, sellableKeys, type EditorPhoto } from "@/lib/catalog/editor-fields";
import { EDITOR_FIELD, optionName } from "@/lib/catalog/editor-words";
import { IMAGE_RULES, imageProblem } from "@/lib/catalog/rules";
import { sizeGallery } from "@/lib/size-images";
import { Panel } from "../ui";
import { errorClass, FieldNotes, hintClass, inputClass, labelClass, linkButton, smallButton, TextField } from "./controls";
import { useEditor } from "./context";

/** where an uploaded photo goes: the main photo, further ones (of an option), or in place of another one */
type Target = { kind: "main" } | { kind: "add"; option: string | null } | { kind: "replace"; photo: EditorPhoto };
type Upload = { id: string; file: File; url: string; target: Target; state: "running" | "failed" | "refused"; message: string | null };

/** an early answer in the browser; the server checks the file's content again */
async function problemOf(file: File, url: string): Promise<string | null> {
  if (!(IMAGE_RULES.types as readonly string[]).includes(file.type)) return "Yalnızca JPEG, PNG veya WebP görsel yüklenebilir.";
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    return "Görsel okunamadı.";
  }
  return imageProblem({ width: img.naturalWidth, height: img.naturalHeight, bytes: file.size, animated: false });
}

const samePlace = (a: EditorPhoto, b: EditorPhoto) => a.image === b.image && a.option === b.option;

/** Uploads one after the other, in the order they were chosen; each photo takes its place once it is stored. */
function useUploads() {
  const { change, hold, addPhoto } = useEditor();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const queue = useRef(Promise.resolve());
  const running = uploads.some((u) => u.state === "running");
  useEffect(() => hold("upload", running ? "Görsel yükleniyor; yükleme bitince kaydedin." : null), [hold, running]);

  const place = (target: Target, image: string) =>
    change((d) => {
      if (target.kind === "main") return { imageId: image };
      if (target.kind === "replace") return { gallery: d.gallery.map((g) => (samePlace(g, target.photo) ? { ...g, image } : g)) };
      if (target.option === null && d.imageId === null) return { imageId: image };
      return { gallery: [...d.gallery, { image, alt: null, option: target.option }] };
    });

  const run = async (u: Upload) => {
    const stop = (state: "failed" | "refused", message: string) => setUploads((cur) => cur.map((x) => (x.id === u.id ? { ...x, state, message } : x)));
    const problem = await problemOf(u.file, u.url);
    if (problem) return stop("refused", problem);
    const form = new FormData();
    form.set("clientUploadId", u.id);
    form.set("file", u.file);
    try {
      const res = await fetch("/api/admin/products/image", { method: "POST", body: form });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; image?: { id: string; url: string }; error?: string } | null;
      if (!res.ok || !data?.ok || !data.image) return stop("failed", data?.error ?? "Görsel kaydedilemedi.");
      addPhoto(data.image.id, data.image.url);
      place(u.target, data.image.id);
      URL.revokeObjectURL(u.url);
      setUploads((cur) => cur.filter((x) => x.id !== u.id));
    } catch {
      stop("failed", "Bağlantı kurulamadı; tekrar deneyin.");
    }
  };
  const enqueue = (u: Upload) => {
    queue.current = queue.current.then(() => run(u));
  };

  return {
    uploads,
    running,
    start(files: File[], target: Target) {
      const added = files.map((file): Upload => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), target, state: "running", message: null }));
      setUploads((cur) => [...cur, ...added]);
      added.forEach(enqueue);
    },
    retry(u: Upload) {
      setUploads((cur) => cur.map((x) => (x.id === u.id ? { ...x, state: "running", message: null } : x)));
      enqueue(u);
    },
    dismiss(u: Upload) {
      URL.revokeObjectURL(u.url);
      setUploads((cur) => cur.filter((x) => x.id !== u.id));
    },
  };
}

/** A button that opens the file chooser. */
function PickButton({ children, label, multiple = false, disabled, onPick }: { children: ReactNode; label?: string; multiple?: boolean; disabled: boolean; onPick: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={smallButton} disabled={disabled} aria-label={label} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple={multiple}
        accept={IMAGE_RULES.types.join(",")}
        aria-label={label ?? String(children)}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length > 0) onPick(files);
        }}
      />
    </>
  );
}

function Square({ url, alt = "", className }: { url: string | null; alt?: string; className: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={alt} className={`${className} shrink-0 rounded-md border border-neutral-200 bg-neutral-50 object-cover`} />
  ) : (
    <span className={`${className} flex shrink-0 items-center justify-center rounded-md border border-dashed border-neutral-300 bg-neutral-50 p-2 text-center text-[11.5px] text-neutral-500`}>Görsel yok</span>
  );
}

const RULES = `Kare görsel, ${IMAGE_RULES.minSide}–${IMAGE_RULES.maxSide} piksel, en fazla 4 MB (JPEG, PNG veya WebP). Görseller sitede otomatik küçültülerek sunulur.`;

export function PhotosTab() {
  const { draft, change, locked, support, meta, photoUrl } = useEditor();
  const { uploads, start, retry, dismiss } = useUploads();
  const keys = [...new Set([...draft.options.map((o) => o.key), ...sellableKeys(draft.options)])].filter((k) => k !== "");
  const nameOf = (key: string) => optionName(draft.options.find((o) => o.key === key) ?? { key });
  const room = draft.gallery.length < EDITOR_LIMITS.photos;
  const off = locked("gallery");
  const own = draft.gallery.filter((g) => g.option === null);

  const removeMain = () =>
    change((d) => {
      const next = d.gallery.find((g) => g.option === null);
      return next ? { imageId: next.image, imageAlt: next.alt, gallery: d.gallery.filter((g) => g !== next) } : { imageId: null, ...(d.imageAlt === null ? {} : { imageAlt: null }) };
    });

  return (
    <div className="space-y-5">
      <Panel title={EDITOR_FIELD.imageId.label}>
        <div data-field="imageId" className="grid gap-5 p-4 sm:grid-cols-[220px_minmax(0,1fr)]">
          <Square url={draft.imageId && photoUrl(draft.imageId)} alt={draft.imageAlt ?? draft.name} className="aspect-square w-full max-w-[220px]" />
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <PickButton disabled={locked("imageId")} onPick={(files) => start(files.slice(0, 1), { kind: "main" })}>
                {draft.imageId ? "Ana görseli değiştir" : "Ana görsel yükle"}
              </PickButton>
              {draft.imageId && (
                <button type="button" className={smallButton} disabled={locked("imageId")} onClick={removeMain}>
                  Ana görseli kaldır
                </button>
              )}
            </div>
            <FieldNotes field="imageId" hint={<>Ürün kartında, aramada ve ürün sayfasında ilk sırada görünür. {RULES}{own.length > 0 && " Kaldırılırsa ilk ek görsel ana görsel olur."}{!draft.imageId && " Görseli olmayan ürünün yerinde sitede Funda logosu görünür."}</>} />
            <TextField field="imageAlt" max={EDITOR_LIMITS.imageAlt} placeholder={draft.name} hint="Görseli göremeyen ziyaretçiler ve arama motorları için kısa tarif. Boşsa ürün adı kullanılır." />
          </div>
        </div>
      </Panel>

      {uploads.length > 0 && (
        <ul aria-live="polite" className="divide-y divide-neutral-200 rounded-md border border-neutral-200 bg-white">
          {uploads.map((u) => (
            <li key={u.id} className="flex items-center gap-3 px-3 py-2">
              <Square url={u.url} className="h-12 w-12" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] text-neutral-900">{u.file.name}</span>
                {u.state === "running" ? <span className={hintClass}>Yükleniyor…</span> : <span role="alert" className={errorClass}>{u.message}</span>}
              </span>
              {u.state === "failed" && (
                <button type="button" className={smallButton} onClick={() => retry(u)}>
                  Tekrar dene
                </button>
              )}
              {u.state !== "running" && (
                <button type="button" className={linkButton} onClick={() => dismiss(u)}>
                  Kapat
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Panel
        title={EDITOR_FIELD.gallery.label}
        action={
          <PickButton multiple disabled={off || !room} onPick={(files) => start(files, { kind: "add", option: null })}>
            Görsel ekle
          </PickButton>
        }
      >
        <div data-field="gallery" className="space-y-4 p-4">
          {own.length > 0 && <PhotoList photos={own} keys={keys} nameOf={nameOf} start={start} />}
          <FieldNotes
            field="gallery"
            hint={own.length > 0 ? "Ürün sayfasında ana görselden sonra bu sırayla görünür." : "Ek görsel yok. Ürün sayfasında ana görselin altında küçük görseller olarak sıralanır; birden fazla dosya birlikte seçilebilir."}
          />
          {!room && <p className={errorClass}>En fazla {EDITOR_LIMITS.photos} ek görsel olabilir.</p>}
        </div>
      </Panel>

      {keys.length > 0 && support.full && (
        <Panel title="Seçeneklere özel görseller">
          <div className="divide-y divide-neutral-200">
            <p className={`px-4 py-3 ${hintClass}`}>
              Müşteri görseli olan bir seçeneği seçince ürün sayfasında onun görselleri gösterilir ve sepete ilk görseli eklenir. Görseli olmayan seçenekte ürünün genel görselleri kalır.
            </p>
            {keys.map((key) => {
              const photos = draft.gallery.filter((g) => g.option === key);
              const inCode = meta && photos.length === 0 ? sizeGallery(meta.slug, key) : null;
              return (
                <div key={key} className="space-y-3 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13.5px] font-semibold text-neutral-900">
                      {nameOf(key)} <span className="font-normal text-neutral-500">· {photos.length > 0 ? `${photos.length} görsel` : inCode ? "sitede kayıtlı görselleri var" : "özel görseli yok"}</span>
                    </p>
                    <PickButton multiple label={`${nameOf(key)}: görsel ekle`} disabled={off || !room} onPick={(files) => start(files, { kind: "add", option: key })}>
                      Görsel ekle
                    </PickButton>
                  </div>
                  {inCode && (
                    <div className="flex flex-wrap items-center gap-2">
                      {inCode.map((url) => (
                        <Square key={url} url={url} className="h-14 w-14" />
                      ))}
                      <span className={`${hintClass} min-w-[180px] flex-1`}>Bu görseller sitenin kendi dosyalarından gelir. Buradan görsel eklerseniz onların yerine sizinkiler gösterilir.</span>
                    </div>
                  )}
                  {photos.length > 0 && <PhotoList photos={photos} keys={keys} nameOf={nameOf} start={start} />}
                </div>
              );
            })}
          </div>
        </Panel>
      )}
    </div>
  );
}

/** Photos of one place (the product's own, or one option's), in their order. */
function PhotoList({ photos, keys, nameOf, start }: { photos: EditorPhoto[]; keys: string[]; nameOf: (key: string) => string; start: (files: File[], target: Target) => void }) {
  const { draft, change, locked, photoUrl } = useEditor();
  const id = useId();
  const off = locked("gallery");
  const patch = (photo: EditorPhoto, fields: Partial<EditorPhoto>) => change((d) => ({ gallery: d.gallery.map((g) => (samePlace(g, photo) ? { ...g, ...fields } : g)) }));
  const remove = (photo: EditorPhoto) => change((d) => ({ gallery: d.gallery.filter((g) => !samePlace(g, photo)) }));
  const swap = (a: EditorPhoto, b: EditorPhoto) => change((d) => ({ gallery: d.gallery.map((g) => (samePlace(g, a) ? b : samePlace(g, b) ? a : g)) }));
  const makeMain = (photo: EditorPhoto) =>
    change((d) => ({
      imageId: photo.image,
      imageAlt: photo.alt,
      gallery: d.gallery.flatMap((g) => (samePlace(g, photo) ? (d.imageId ? [{ image: d.imageId, alt: d.imageAlt, option: null }] : []) : [g])),
    }));
  return (
    <ol className="divide-y divide-neutral-200 rounded-md border border-neutral-200">
      {photos.map((photo, i) => {
        const what = `${photo.option === null ? "Ek görsel" : `${nameOf(photo.option)} görseli`} ${i + 1}`;
        return (
          <li key={`${photo.image}|${photo.option ?? ""}`} className="flex gap-3 p-3">
            <Square url={photoUrl(photo.image)} alt={photo.alt ?? what} className="h-20 w-20 sm:h-24 sm:w-24" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label htmlFor={`${id}-${i}-a`} className={`${labelClass} mb-1`}>
                    Alternatif metin
                  </label>
                  <input
                    id={`${id}-${i}-a`}
                    className={inputClass}
                    maxLength={EDITOR_LIMITS.imageAlt}
                    value={photo.alt ?? ""}
                    placeholder={draft.name}
                    disabled={off}
                    onChange={(e) => patch(photo, { alt: e.target.value || null })}
                  />
                </div>
                {keys.length > 0 && (
                  <div>
                    <label htmlFor={`${id}-${i}-o`} className={`${labelClass} mb-1`}>
                      Nerede gösterilsin
                    </label>
                    <select
                      id={`${id}-${i}-o`}
                      className={inputClass}
                      value={photo.option ?? ""}
                      disabled={off}
                      onChange={(e) => {
                        const option = e.target.value || null;
                        // the photo may be there already: once is enough
                        if ((option === null && draft.imageId === photo.image) || draft.gallery.some((g) => g.image === photo.image && g.option === option)) remove(photo);
                        else patch(photo, { option });
                      }}
                    >
                      <option value="">Ürünün genel görselleri</option>
                      {keys.map((k) => (
                        <option key={k} value={k}>
                          Yalnızca: {nameOf(k)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={`${smallButton} px-2.5`} disabled={off || i === 0} aria-label={`${what}: öne al`} onClick={() => swap(photo, photos[i - 1])}>
                  ↑
                </button>
                <button type="button" className={`${smallButton} px-2.5`} disabled={off || i === photos.length - 1} aria-label={`${what}: arkaya al`} onClick={() => swap(photo, photos[i + 1])}>
                  ↓
                </button>
                {photo.option === null && (
                  <button type="button" className={smallButton} disabled={off} aria-label={`${what}: ana görsel yap`} onClick={() => makeMain(photo)}>
                    Ana görsel yap
                  </button>
                )}
                <PickButton label={`${what}: değiştir`} disabled={off} onPick={(files) => start(files.slice(0, 1), { kind: "replace", photo })}>
                  Değiştir
                </PickButton>
                <button type="button" className={smallButton} disabled={off} aria-label={`${what}: kaldır`} onClick={() => remove(photo)}>
                  Kaldır
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
