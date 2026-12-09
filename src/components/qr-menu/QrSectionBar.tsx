"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef } from "react";

type BarSection = { slug: string; name: string; href: string };

// useLayoutEffect warns during server rendering; the effect only matters in the browser
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The main categories across the top of a section page: the open one is
 * marked (and kept in view inside the bar). Opening another main category
 * starts it at its top — the previous page's scroll position is not kept
 * (unless the address names a heading, #…).
 */
export function QrSectionBar({ sections, active }: { sections: BarSection[]; active: string }) {
  const barRef = useRef<HTMLDivElement>(null);

  useBrowserLayoutEffect(() => {
    if (!window.location.hash) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [active]);

  useEffect(() => {
    const bar = barRef.current;
    const tab = bar?.querySelector<HTMLElement>(`[data-slug="${active}"]`);
    if (!bar || !tab) return;
    bar.scrollTo({ left: Math.max(0, tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2) });
  }, [active]);

  return (
    <nav aria-label="Ana kategoriler">
      <div
        ref={barRef}
        className="flex gap-1 overflow-x-auto px-3 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,transparent,#000_14px,#000_calc(100%-14px),transparent)]"
      >
        {sections.map((s) => {
          const on = s.slug === active;
          return (
            <Link
              key={s.slug}
              href={s.href}
              scroll={false}
              data-slug={s.slug}
              aria-current={on ? "page" : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-[7px] text-[13px] uppercase leading-none tracking-[0.12em] transition-colors ${
                on ? "bg-burgundy font-semibold text-cream-light shadow-sm" : "font-medium text-warm-brown active:bg-[#E4D7C0]"
              }`}
            >
              {s.name}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
