"use client";

import { useMemo, useState } from "react";
import { Panel } from "@/components/admin/ui";
import { encodeQr, qrSvg } from "@/lib/qr-menu/qrcode";

const buttonClass =
  "inline-flex h-8 items-center rounded-md border border-neutral-300 bg-white px-3 text-[12.5px] font-medium text-neutral-800 hover:border-neutral-900 disabled:cursor-not-allowed disabled:opacity-50";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The code drawn module by module onto a canvas — a sharp PNG for print. */
function pngOf(text: string, modulePx = 32): Promise<Blob | null> {
  const modules = encodeQr(text);
  const quiet = 4;
  const n = modules.length + quiet * 2;
  const canvas = document.createElement("canvas");
  canvas.width = n * modulePx;
  canvas.height = n * modulePx;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000000";
  modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) ctx.fillRect((x + quiet) * modulePx, (y + quiet) * modulePx, modulePx, modulePx);
    }),
  );
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/**
 * The fixed menu address and its QR code. The code holds only the address:
 * categories, items, prices and photos change behind it, so a printed code
 * never has to be reprinted for a menu change.
 */
export function QrCodePanel({
  menuUrl,
  temporary,
  previewPath,
  visibleCount,
}: {
  menuUrl: string;
  temporary: boolean;
  previewPath: string;
  visibleCount: number;
}) {
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const svg = useMemo(() => {
    try {
      return qrSvg(menuUrl, 1024);
    } catch {
      return null;
    }
  }, [menuUrl]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(menuUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Adres kopyalanamadı; elle seçip kopyalayın.");
    }
  };

  const downloadPng = async () => {
    setError(null);
    const blob = await pngOf(menuUrl).catch(() => null);
    if (!blob) {
      setError("PNG hazırlanamadı; SVG olarak indirin.");
      return;
    }
    download(blob, "funda1959-qr-menu.png");
  };

  return (
    <Panel title="Menü Adresi ve QR Kod">
      <div className="flex flex-col gap-5 p-4 sm:flex-row sm:items-start">
        <div className="shrink-0">
          {svg ? (
            // eslint-disable-next-line @next/next/no-img-element -- generated SVG (data URL)
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
              alt={`QR kod: ${menuUrl}`}
              width={168}
              height={168}
              className="h-[168px] w-[168px] rounded border border-neutral-200"
            />
          ) : (
            <span className="flex h-[168px] w-[168px] items-center justify-center rounded border border-dashed border-neutral-300 p-3 text-center text-[12px] text-neutral-500">
              QR kod oluşturulamadı.
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-3 text-[13px] text-neutral-700">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-neutral-500">Sabit menü adresi</p>
            <p className="mt-1 break-all font-mono text-[13px] text-neutral-900">{menuUrl}</p>
          </div>

          {temporary && (
            <p className="rounded-md border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
              Bu adres, panelin şu an açıldığı adres. Basılacak QR kod için canlı sitenin adresi sunucu ayarına (PUBLIC_SITE_URL) yazılmalı;
              bu kodu masaya basmayın.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <a href={previewPath} target="_blank" rel="noopener noreferrer" className={buttonClass}>
              Menüyü Önizle ↗
            </a>
            <button type="button" className={buttonClass} onClick={copy}>
              {copied ? "Kopyalandı" : "Adresi Kopyala"}
            </button>
            <button
              type="button"
              className={buttonClass}
              disabled={!svg}
              onClick={() => svg && download(new Blob([svg], { type: "image/svg+xml" }), "funda1959-qr-menu.svg")}
            >
              SVG İndir
            </button>
            <button type="button" className={buttonClass} disabled={!svg} onClick={downloadPng}>
              PNG İndir
            </button>
          </div>
          {error && <p className="text-[12px] font-medium text-neutral-900">{error}</p>}

          <ul className="list-disc space-y-1 pl-4 text-[12px] text-neutral-500">
            <li>
              QR kod yalnızca bu adresi içerir. Ürün, fiyat veya görsel değişince kodu yeniden basmak gerekmez. Basmadan önce bir telefonla
              okutup menünün açıldığını kontrol edin.
            </li>
            <li>
              Önizleme müşterinin gördüğünü gösterir: yalnızca yayındaki kategorilerin görünür ürünleri ({visibleCount} ürün). Hiç yoksa
              “Menü hazırlanıyor” görünür.
            </li>
            <li>Adres kopyalanıp paylaşılırsa QR okutmadan da açılır; menü herkese açık içeriktir, giriş gerektirmez.</li>
          </ul>
        </div>
      </div>
    </Panel>
  );
}
