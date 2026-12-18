"use client";

import type { ReactNode } from "react";
import { legalDocHref, type LegalDocSlug } from "@/lib/legal/documents";
import { useLegal } from "./legal-context";

/**
 * A legal text's name, underlined: opens the text in a window over the page
 * (the form keeps what was typed). Its own address stays the link, so a
 * middle / Cmd-click or a page without the window opens /yasal/… instead.
 */
export function LegalLink({
  slug,
  children,
  className = "font-semibold text-burgundy decoration-burgundy/35 hover:decoration-burgundy",
}: {
  slug: LegalDocSlug;
  children: ReactNode;
  className?: string;
}) {
  const legal = useLegal();
  return (
    <a
      href={legalDocHref(slug)}
      aria-haspopup={legal ? "dialog" : undefined}
      onClick={(e) => {
        if (!legal || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        legal.openDoc(slug);
      }}
      className={`underline underline-offset-[3px] transition-colors ${className}`}
    >
      {children}
    </a>
  );
}
