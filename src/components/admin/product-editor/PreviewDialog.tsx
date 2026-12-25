"use client";

import { useEffect, useRef, useState } from "react";
import { Choice, smallButton } from "./controls";
import { PREVIEW_PATH, PREVIEW_PRODUCT, PREVIEW_READY, type PreviewProduct } from "./preview-data";

const WIDTH = { phone: 390, desktop: 1280 } as const;
type Screen = keyof typeof WIDTH;

/** The product as customers will see it once saved, on a phone and on a computer. */
export function PreviewDialog({ preview, onClose }: { preview: PreviewProduct; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [screen, setScreen] = useState<Screen>("phone");
  const [room, setRoom] = useState({ width: 0, height: 0 });

  useEffect(() => {
    dialog.current?.showModal();
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(() => setRoom({ width: el.clientWidth, height: el.clientHeight }));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow || e.data?.type !== PREVIEW_READY) return;
      frame.current.contentWindow?.postMessage({ type: PREVIEW_PRODUCT, preview }, window.location.origin);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [preview]);

  const width = WIDTH[screen];
  // a computer's page on a smaller screen: the whole page, made smaller
  const scale = room.width > 0 ? Math.min(1, room.width / width) : 1;
  return (
    <dialog
      ref={dialog}
      aria-label="Müşteri görünümü"
      onClose={onClose}
      className="m-auto h-[94dvh] max-h-none w-[96vw] max-w-[1360px] rounded-lg bg-neutral-100 p-0 text-neutral-900 backdrop:bg-black/50"
    >
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-neutral-200 bg-white px-4 py-2.5">
          <p className="mr-auto min-w-0 text-[13.5px] font-semibold">
            Müşteri görünümü <span className="block text-[12px] font-normal text-neutral-500 sm:inline">ekrandaki bilgilerle; kaydedilmemiş değişiklikler dahil</span>
          </p>
          <Choice
            name="Ekran"
            value={screen}
            options={[
              { value: "phone", label: "Telefon" },
              { value: "desktop", label: "Bilgisayar" },
            ]}
            onChange={setScreen}
          />
          <button type="button" className={smallButton} onClick={() => dialog.current?.close()}>
            Kapat
          </button>
        </div>
        {/* "clip": something scrolled into view inside the page can't push the page aside */}
        <div ref={box} className="min-h-0 flex-1 overflow-hidden" style={{ overflow: "clip" }}>
          <iframe
            ref={frame}
            src={PREVIEW_PATH}
            title="Müşteri görünümü önizlemesi"
            className="origin-top-left border-0 bg-white"
            style={{ width, height: room.height / scale, transform: `scale(${scale})`, marginLeft: Math.max(0, (room.width - width * scale) / 2) }}
          />
        </div>
      </div>
    </dialog>
  );
}
