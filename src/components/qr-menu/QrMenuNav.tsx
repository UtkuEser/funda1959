"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type NavCategory = { anchor: string; name: string };

/** the sticky header's height, also published as --qr-header for the sections' scroll-margin */
function headerHeight(bar: HTMLElement | null): number {
  const header = bar?.closest("header");
  const h = header ? Math.round(header.getBoundingClientRect().height) : 112;
  document.documentElement.style.setProperty("--qr-header", `${h}px`);
  return h;
}

/**
 * A main category's sub-category chips: one per category, the one being read
 * highlighted (follows the scroll), a tap jumps to that category's heading.
 * Sits inside the sticky header; the headings offset themselves with
 * scroll-margin.
 */
export function QrMenuNav({ categories }: { categories: NavCategory[] }) {
  const [active, setActive] = useState(categories[0]?.anchor ?? "");
  const barRef = useRef<HTMLDivElement>(null);
  // while a tapped jump is scrolling, the scroll position doesn't pick the chip
  const jumping = useRef(false);
  const jumpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offset = useRef(112);

  const pickFromScroll = useCallback(() => {
    if (jumping.current) return;
    let current = categories[0]?.anchor ?? "";
    for (const c of categories) {
      const el = document.getElementById(c.anchor);
      if (el && el.getBoundingClientRect().top <= offset.current + 12) current = c.anchor;
    }
    // at the very bottom the last category counts as read, however short it is
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      current = categories[categories.length - 1]?.anchor ?? current;
    }
    setActive(current);
  }, [categories]);

  useEffect(() => {
    let frame = 0;
    const onResize = () => {
      offset.current = headerHeight(barRef.current);
      onScroll();
    };
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        pickFromScroll();
      });
    };
    offset.current = headerHeight(barRef.current);
    pickFromScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (frame) cancelAnimationFrame(frame);
      if (jumpTimer.current) clearTimeout(jumpTimer.current);
    };
  }, [pickFromScroll]);

  // keep the highlighted chip in view inside the bar
  useEffect(() => {
    const bar = barRef.current;
    const chip = bar?.querySelector<HTMLElement>(`[data-anchor="${active}"]`);
    if (!bar || !chip) return;
    const left = chip.offsetLeft - (bar.clientWidth - chip.offsetWidth) / 2;
    bar.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, [active]);

  const jump = (e: React.MouseEvent<HTMLAnchorElement>, anchor: string) => {
    const el = document.getElementById(anchor);
    if (!el) return;
    e.preventDefault();
    setActive(anchor);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    jumping.current = true;
    if (jumpTimer.current) clearTimeout(jumpTimer.current);
    jumpTimer.current = setTimeout(() => {
      jumping.current = false;
    }, reduce ? 100 : 900);
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", `#${anchor}`);
  };

  if (categories.length === 0) return null;

  return (
    <nav aria-label="Alt kategoriler" className="border-t border-[#DCCDB2]/70">
      <div
        ref={barRef}
        className="flex gap-1.5 overflow-x-auto px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,transparent,#000_14px,#000_calc(100%-14px),transparent)]"
      >
        {categories.map((c) => {
          const isActive = c.anchor === active;
          return (
            <a
              key={c.anchor}
              href={`#${c.anchor}`}
              data-anchor={c.anchor}
              aria-current={isActive ? "true" : undefined}
              onClick={(e) => jump(e, c.anchor)}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-[14px] font-medium leading-none transition-colors ${
                isActive
                  ? "border-burgundy/80 bg-burgundy/[.08] text-burgundy"
                  : "border-[#D9C9AD] bg-[#F7F0E4]/80 text-warm-brown active:bg-cream"
              }`}
            >
              {c.name}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
