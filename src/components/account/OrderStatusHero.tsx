"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { OrderStatus } from "@/lib/order";
import { timelineStatus } from "@/lib/order-status";

/*
 * The order's current status — and only that (2026-12 revize): one centred
 * motion, a title and a line. Bekliyor → Onaylandı → Yolda → Teslim Edildi;
 * a pickup order is never "Yolda". An order recorded in a former in-between
 * step (Hazırlanıyor, Teslime Hazır) is shown as Onaylandı, as in the panel.
 *
 * Custom SVG, bordo on krem, 112 px. Bekliyor (three dots in turn), Onaylandı
 * (circle + tick drawn, a breath, a soft return — every 3.6 s) and Yolda (the
 * courier riding on) each run a real loop; Teslim Edildi plays once and then
 * stays completely still — the 30 s refresh stops there and never replays it.
 * İptal Edildi does not move. With reduced motion every mark is shown still.
 * When the status changes (the page asks again every 30 s while it is open),
 * the old motion fades out and the new one comes in.
 */

type Shown = "new" | "confirmed" | "out_for_delivery" | "delivered" | "cancelled";

const COPY: Record<Shown, { title: string; text: string }> = {
  new: { title: "Bekliyor", text: "Siparişiniz bize ulaştı. Şubemizin onayı bekleniyor." },
  confirmed: { title: "Onaylandı", text: "Siparişiniz onaylandı ve özenle hazırlanıyor." },
  out_for_delivery: { title: "Yolda", text: "Siparişiniz yola çıktı. Çok yakında sizinle buluşacak." },
  delivered: { title: "Teslim Edildi", text: "Siparişiniz başarıyla teslim edildi. Afiyet olsun." },
  cancelled: { title: "İptal Edildi", text: "Siparişiniz iptal edildi." },
};

function shownOf(status: OrderStatus, deliveryType: "delivery" | "pickup"): Shown {
  const s = timelineStatus(status);
  // a pickup order has no "Yolda"; should one ever carry it, it reads as approved
  if (s === "out_for_delivery" && deliveryType === "pickup") return "confirmed";
  return s === "preparing" || s === "ready" ? "confirmed" : (s as Shown);
}

const SWAP_MS = 320;
const REFRESH_MS = 30_000;

export function OrderStatusHero({ status, deliveryType }: { status: OrderStatus; deliveryType: "delivery" | "pickup" }) {
  const shown = shownOf(status, deliveryType);
  const [current, setCurrent] = useState<Shown>(shown);
  const [leaving, setLeaving] = useState<Shown | null>(null);

  // the old motion fades out, then the new one comes in
  useEffect(() => {
    if (shown === current) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLeaving(current);
    const id = window.setTimeout(() => {
      setLeaving(null);
      setCurrent(shown);
    }, SWAP_MS);
    return () => window.clearTimeout(id);
  }, [shown, current]);

  // while the order can still move on, the page asks again now and then (only when visible)
  const router = useRouter();
  const final = shown === "delivered" || shown === "cancelled";
  useEffect(() => {
    if (final) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [final, router]);

  const view = leaving ?? current;
  return (
    <div className="flex flex-col items-center px-2 py-4 text-center" aria-live="polite">
      <div key={view} className={leaving ? "os-leave" : "os-enter"}>
        <div className="mx-auto h-[112px] w-[112px]" aria-hidden>
          <Motion kind={view} />
        </div>
        <p className={`mt-5 font-serif text-[24px] font-semibold leading-tight md:text-[26px] ${view === "cancelled" ? "text-espresso" : "text-burgundy"}`}>
          {COPY[view].title}
        </p>
        <p className="mx-auto mt-2 max-w-[340px] font-sans text-[14.5px] leading-relaxed text-warm-brown">{COPY[view].text}</p>
      </div>
    </div>
  );
}

const B = "var(--color-burgundy)";
const K = "var(--color-cream-light)";

function Motion({ kind }: { kind: Shown }) {
  switch (kind) {
    case "new":
      // three dots inside the circle, one after another, without a pause
      return (
        <svg viewBox="0 0 120 120" className="h-full w-full" fill="none">
          <circle cx="60" cy="60" r="54" stroke={B} strokeOpacity={0.16} strokeWidth={1.5} />
          <circle cx="60" cy="60" r="44" fill={B} fillOpacity={0.05} />
          {[42, 60, 78].map((cx, i) => (
            <circle key={cx} className={`os-dot os-dot-${i}`} cx={cx} cy="62" r="6" fill={B} />
          ))}
        </svg>
      );
    case "confirmed":
      // a 3.6 s loop: the circle draws, the tick draws, a short breath, a soft return, again
      return (
        <svg viewBox="0 0 120 120" className="h-full w-full overflow-visible" fill="none">
          <circle className="os-c-halo" cx="60" cy="60" r="54" fill={B} fillOpacity={0.07} />
          <g className="os-c-group">
            <circle className="os-c-ring" cx="60" cy="60" r="44" stroke={B} strokeWidth={2.2} strokeLinecap="round" transform="rotate(-90 60 60)" />
            <path className="os-c-tick" d="M42 61.5l12.5 12.5 24-26" stroke={B} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </svg>
      );
    case "out_for_delivery":
      return (
        <svg viewBox="0 0 120 120" className="h-full w-full" fill="none">
          <defs>
            <clipPath id="os-road-clip">
              <circle cx="60" cy="60" r="52" />
            </clipPath>
          </defs>
          <circle cx="60" cy="60" r="54" stroke={B} strokeOpacity={0.14} strokeWidth={1.5} />
          <g clipPath="url(#os-road-clip)">
            <circle cx="60" cy="60" r="52" fill={B} fillOpacity={0.04} />
            {/* the road: dashes running past */}
            <line className="os-road" x1="4" y1="86" x2="116" y2="86" stroke={B} strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" strokeDasharray="12 9" />
            <line className="os-road os-road-far" x1="4" y1="93" x2="116" y2="93" stroke={B} strokeOpacity={0.18} strokeWidth={1.5} strokeLinecap="round" strokeDasharray="6 14" />
            {/* speed lines behind the courier */}
            {[52, 61, 70].map((y, i) => (
              <line key={y} className={`os-speed os-speed-${i}`} x1="11" y1={y} x2={i === 1 ? 27 : 23} y2={y} stroke={B} strokeWidth={2} strokeLinecap="round" />
            ))}
            {/* a minimal courier scooter with its delivery box */}
            <g transform="translate(3 0)">
            <g className="os-drift">
            <g className="os-ride">
              <rect x="33" y="44" width="18" height="15" rx="2.5" fill={K} stroke={B} strokeWidth={2.2} />
              <path d="M42 44v5" stroke={B} strokeWidth={2} strokeLinecap="round" />
              <path d="M37 66c0-4.6 3.6-6.5 9-6.5h13.5l6 10.5h13.4" stroke={B} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
              <path d="M80 77.5l-5.6-25.5" stroke={B} strokeWidth={2.4} strokeLinecap="round" />
              <path d="M70.5 51.5h8.5" stroke={B} strokeWidth={2.4} strokeLinecap="round" />
              {[44, 80].map((cx) => (
                <g key={cx}>
                  <circle cx={cx} cy="77.5" r="7.2" fill={K} stroke={B} strokeWidth={2.4} />
                  <circle className="os-wheel" cx={cx} cy="77.5" r="3.6" stroke={B} strokeWidth={1.6} strokeDasharray="3.2 2.45" />
                </g>
              ))}
            </g>
            </g>
            </g>
          </g>
        </svg>
      );
    case "delivered":
      return (
        <svg viewBox="0 0 120 120" className="h-full w-full overflow-visible" fill="none">
          {/* one burst, then nothing moves */}
          <circle className="os-burst" cx="60" cy="60" r="50" stroke={B} strokeWidth={1.5} />
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <g key={deg} transform={`rotate(${deg} 60 60)`}>
              <circle className="os-spark" cx="60" cy="8" r="2.2" fill={B} />
            </g>
          ))}
          <circle className="os-pop" cx="60" cy="60" r="46" fill={B} />
          <path className="os-check-done" d="M40 61.5l14 14 26-28.5" stroke={K} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      // cancelled: still
      return (
        <svg viewBox="0 0 120 120" className="h-full w-full" fill="none">
          <circle cx="60" cy="60" r="46" stroke="var(--color-taupe)" strokeWidth={2} />
          <path d="M45 60h30" stroke="var(--color-taupe)" strokeWidth={3} strokeLinecap="round" />
        </svg>
      );
  }
}
