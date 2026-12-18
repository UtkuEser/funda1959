"use client";

import { useEffect } from "react";

/**
 * Site-wide image protection (2026-12 brief) — one place, so every image the
 * shop shows now or later (product, slider, campaign, category, corporate,
 * branch, social …) is covered without changes to its component.
 *
 * Only images: right-click, long-press menus and dragging are stopped on
 * <img> (and <picture> / <svg> marked as images); text, links, buttons,
 * keyboard shortcuts and developer tools are untouched. No warning is shown.
 * The CSS half (globals.css, "image protection") stops selection, drag
 * ghosts and the iOS long-press "save" sheet before any script runs.
 *
 * Opt out with `data-allow-image-tools` on an element or an ancestor: the
 * admin panel (image management) and the customer's own upload preview.
 *
 * This makes saving harder; it cannot stop a screenshot, the network panel
 * or a direct request for the file — see the report for server options.
 */
const PROTECTED = "img, picture, [data-protect-image]";
const ALLOWED = "[data-allow-image-tools]";

function protectedTarget(t: EventTarget | null): boolean {
  if (!(t instanceof Element)) return false;
  return Boolean(t.closest(PROTECTED)) && !t.closest(ALLOWED);
}

export function ImageProtection() {
  useEffect(() => {
    const stop = (e: Event) => {
      if (protectedTarget(e.target)) e.preventDefault();
    };
    // dragging a link that wraps a photo carries the photo too (some browsers report the link as the target)
    const stopDrag = (e: DragEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      const link = t?.closest("a");
      if (protectedTarget(t) || (link && link.querySelector(PROTECTED) && !link.closest(ALLOWED))) e.preventDefault();
    };
    // capture: runs before any component handler, and a card's own handlers still get the event
    document.addEventListener("contextmenu", stop, true);
    document.addEventListener("dragstart", stopDrag, true);
    return () => {
      document.removeEventListener("contextmenu", stop, true);
      document.removeEventListener("dragstart", stopDrag, true);
    };
  }, []);
  return null;
}
