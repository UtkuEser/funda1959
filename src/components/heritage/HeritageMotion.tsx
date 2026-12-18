"use client";

import { useLayoutEffect } from "react";

/**
 * Scroll reveals for "1959'dan Bugüne": every [data-reveal] element below the
 * fold waits hidden (data-state="wait") and eases in once it scrolls into
 * view (data-state="in"); the transitions live in heritage.module.css.
 *
 * Progressive by design — the server HTML is fully visible. Nothing is hidden
 * without JavaScript, with reduced motion, or for anything already on screen
 * (or above it) when the page mounts. It runs before paint, so a client-side
 * navigation never flashes content that then disappears. No scroll handlers:
 * one IntersectionObserver; the parallax is CSS scroll-driven animation.
 */
export function HeritageMotion() {
  useLayoutEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-heritage]");
    if (!root || !("IntersectionObserver" in window)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const targets = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]"));
    const showLine = window.innerHeight * 0.9;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          el.dataset.state = "in";
          observer.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );

    for (const el of targets) {
      if (el.getBoundingClientRect().top < showLine) continue; // on screen or above it: stays as rendered
      el.dataset.state = "wait";
      observer.observe(el);
    }

    return () => {
      observer.disconnect();
      for (const el of targets) delete el.dataset.state;
    };
  }, []);

  return null;
}
