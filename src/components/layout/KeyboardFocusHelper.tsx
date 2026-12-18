"use client";

import { useEffect } from "react";

const NOT_TYPED = new Set(["checkbox", "radio", "range", "file", "button", "submit", "reset", "hidden", "color", "image"]);

function isTextEntry(el: Element | null): el is HTMLElement {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  if (el instanceof HTMLInputElement) return !NOT_TYPED.has(el.type) && !el.readOnly;
  return el instanceof HTMLElement && el.isContentEditable;
}

/**
 * Touch screens only: when the on-screen keyboard opens (or the visible area
 * shrinks), the focused field is brought into the visible part of the page
 * if the keyboard or a sticky bar would cover it. Desktop browsers (a fine
 * pointer) are never touched. Renders nothing.
 */
export function KeyboardFocusHelper() {
  useEffect(() => {
    if (!window.matchMedia("(hover: none) and (pointer: coarse)").matches) return;
    const vv = window.visualViewport;
    let timer: number | undefined;

    const reveal = () => {
      const el = document.activeElement;
      if (!isTextEntry(el)) return;
      const r = el.getBoundingClientRect();
      const top = vv ? vv.offsetTop : 0;
      const height = vv ? vv.height : window.innerHeight;
      // room for a sticky header above and a little air above the keyboard
      if (r.bottom > top + height - 12 || r.top < top + 64) el.scrollIntoView({ block: "center", behavior: "smooth" });
    };
    const later = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(reveal, ms);
    };
    const onFocus = (e: FocusEvent) => {
      if (isTextEntry(e.target as Element)) later(350); // after the keyboard has slid in
    };
    // a pinch zoom also resizes the visual viewport: leave the page where the person put it
    const onResize = () => {
      if (vv && Math.abs(vv.scale - 1) > 0.01) return;
      later(60);
    };

    document.addEventListener("focusin", onFocus);
    vv?.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusin", onFocus);
      vv?.removeEventListener("resize", onResize);
    };
  }, []);
  return null;
}
