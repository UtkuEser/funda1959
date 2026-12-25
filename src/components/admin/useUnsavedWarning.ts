"use client";

import { useEffect, useRef } from "react";

/**
 * Asks before unsaved changes are lost: links inside the panel, the browser's
 * back button, reloading and closing the page. (A link opened in a new tab or a file download leaves the
 * page as it is and is never asked about.)
 */
export function useUnsavedWarning(unsaved: boolean, question: string) {
  const now = useRef({ unsaved, question });
  useEffect(() => {
    now.current = { unsaved, question };
  });
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!now.current.unsaved) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (!now.current.unsaved || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.getAttribute("href")?.startsWith("#")) return;
      if (a.href === window.location.href) return;
      if (!window.confirm(now.current.question)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // back / forward: heard before the router's own listener; staying means going back to this entry
    let returning = false;
    const onPopState = (e: PopStateEvent) => {
      if (returning) {
        returning = false;
        e.stopImmediatePropagation();
        return;
      }
      if (!now.current.unsaved || window.confirm(now.current.question)) return;
      e.stopImmediatePropagation();
      returning = true;
      window.history.forward();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState, true);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("popstate", onPopState, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, []);
}
