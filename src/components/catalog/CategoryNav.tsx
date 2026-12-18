"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { NavMain } from "@/lib/catalog/taxonomy";

/**
 * The two-level category menu of the product listing and Hızlı Sipariş —
 * built from the shared taxonomy (lib/catalog/taxonomy.ts), empty categories
 * already left out by the caller (`categoryTree(visible)`).
 *
 * Desktop: a side list. "Tüm Ürünler", then the main categories; only the
 * selected main category is open, showing its sub-categories slightly
 * indented. Choosing another main category closes the previous one.
 * Phones: a row of main categories; the selected one's sub-categories appear
 * in a second row — never every sub-category at once.
 *
 * Links (listing pages: real addresses, so Back and reload keep the choice,
 * no full page load) or buttons (Hızlı Sipariş: `onSelect`).
 */
export type CategoryNavProps = {
  tree: NavMain[];
  /** the selected main category's slug ("tumu" = all products) */
  activeMain: string;
  /** the selected sub-category's slug, or null (the whole main category) */
  activeSub: string | null;
  /** buttons instead of links: called with "tumu", a main or a sub slug */
  onSelect?: (slug: string) => void;
  allHref?: string;
  /** "bar": the phone rows only; "side": the desktop side list only; "both" (default): each at its size */
  variant?: "bar" | "side" | "both";
  className?: string;
};

const EASE =
  "duration-200 ease-[cubic-bezier(0.22,0.61,0.36,1)] motion-reduce:transition-none";

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className={`h-3.5 w-3.5 shrink-0 transition-transform ${EASE} ${open ? "rotate-90" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  );
}

type ItemProps = {
  slug: string;
  href: string;
  current: boolean;
  className: string;
  onClick?: () => void;
  onSelect?: (slug: string) => void;
  children: ReactNode;
};

function NavItem({
  slug,
  href,
  current,
  className,
  onClick,
  onSelect,
  children,
}: ItemProps) {
  return onSelect ? (
    <button
      type="button"
      aria-pressed={current}
      onClick={() => {
        onClick?.();
        onSelect(slug);
      }}
      className={className}
    >
      {children}
    </button>
  ) : (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      onClick={onClick}
      className={className}
    >
      {children}
    </Link>
  );
}

export function CategoryNav({
  tree,
  activeMain,
  activeSub,
  onSelect,
  allHref = "/lezzetlerimiz",
  variant = "both",
  className = "",
}: CategoryNavProps) {
  // the main category opened by a click shows its sub-categories at once,
  // before the new listing arrives; otherwise the selected one is open
  const [opening, setOpening] = useState<string | null>(null);
  const [lastActive, setLastActive] = useState(activeMain);
  if (lastActive !== activeMain) {
    setLastActive(activeMain);
    setOpening(null);
  }
  const openMain = opening ?? activeMain;

  const activeTree = tree.find((m) => m.slug === openMain) ?? null;

  // phones: a selected item past the edge of its row is scrolled into the
  // row's view (the row only, never the page)
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const rows = barRef.current?.querySelectorAll<HTMLElement>("[data-nav-row]") ?? [];
    for (const row of rows) {
      const on = row.querySelector<HTMLElement>('[aria-current="page"], [aria-pressed="true"]');
      if (!on) continue;
      const r = row.getBoundingClientRect();
      const o = on.getBoundingClientRect();
      if (o.left < r.left || o.right > r.right) {
        row.scrollLeft += o.left - r.left - (r.width - o.width) / 2;
      }
    }
  }, [openMain, activeSub]);

  return (
    <nav aria-label="Kategoriler" className={className}>
      {/* Phones and tablets: main categories, then the selected one's sub-categories */}
      {variant !== "side" && (
        <div ref={barRef} className={variant === "both" ? "lg:hidden" : ""}>
          <div data-nav-row className="-mx-1 flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <NavItem
              onSelect={onSelect}
              slug="tumu"
              href={allHref}
              current={activeMain === "tumu"}
              onClick={() => setOpening(null)}
              className={pill(activeMain === "tumu")}
            >
              Tüm Ürünler
            </NavItem>
            {tree.map((m) => (
              <NavItem
                onSelect={onSelect}
                key={m.slug}
                slug={m.slug}
                href={m.href}
                current={openMain === m.slug}
                onClick={() => setOpening(m.slug)}
                className={pill(openMain === m.slug)}
              >
                {m.label}
              </NavItem>
            ))}
          </div>
          {activeTree && activeTree.subs.length > 0 && (
            <div data-nav-row className="-mx-1 mt-1.5 flex gap-1 overflow-x-auto border-t border-sand-light/70 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <NavItem
                onSelect={onSelect}
                slug={activeTree.slug}
                href={activeTree.href}
                current={activeMain === activeTree.slug && activeSub === null}
                className={subPill(
                  activeMain === activeTree.slug && activeSub === null,
                )}
              >
                Tümü
              </NavItem>
              {activeTree.subs.map((s) => (
                <NavItem
                  onSelect={onSelect}
                  key={s.slug}
                  slug={s.slug}
                  href={s.href}
                  current={activeSub === s.slug}
                  className={subPill(activeSub === s.slug)}
                >
                  {s.label}
                </NavItem>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Desktop: the side list */}
      {variant !== "bar" && (
        <ul className={variant === "both" ? "hidden lg:block" : ""}>
          <li>
            <NavItem
              onSelect={onSelect}
              slug="tumu"
              href={allHref}
              current={activeMain === "tumu"}
              onClick={() => setOpening(null)}
              className={mainRow(activeMain === "tumu")}
            >
              <span>Tüm Ürünler</span>
            </NavItem>
          </li>
          {tree.map((m) => {
            const open = openMain === m.slug;
            const current = activeMain === m.slug;
            return (
              <li key={m.slug}>
                <NavItem
                  onSelect={onSelect}
                  slug={m.slug}
                  href={m.href}
                  current={current && activeSub === null}
                  onClick={() => setOpening(m.slug)}
                  className={mainRow(current || open)}
                >
                  <span className="min-w-0">{m.label}</span>
                  {m.subs.length > 0 && (
                    <span
                      className={
                        current || open ? "text-burgundy" : "text-taupe"
                      }
                    >
                      <Chevron open={open} />
                    </span>
                  )}
                </NavItem>
                {m.subs.length > 0 && (
                  <div
                    className={`grid transition-[grid-template-rows,opacity] ${EASE} ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                    // closed: out of the tab order and hidden from screen readers
                    inert={!open}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <ul className="mb-2 ml-3 mt-0.5 border-l border-sand-light pl-2">
                        {m.subs.map((s) => {
                          const on = activeSub === s.slug;
                          return (
                            <li key={s.slug}>
                              <NavItem
                                onSelect={onSelect}
                                slug={s.slug}
                                href={s.href}
                                current={on}
                                className={subRow(on)}
                              >
                                {s.label}
                              </NavItem>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}

const pill = (on: boolean) =>
  `shrink-0 whitespace-nowrap rounded-md px-3.5 py-2 font-sans text-[14px] transition-colors ${
    on
      ? "bg-burgundy/[0.07] font-semibold text-burgundy"
      : "font-medium text-warm-brown hover:text-burgundy"
  }`;

const subPill = (on: boolean) =>
  `shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 font-sans text-[13px] transition-colors ${
    on
      ? "bg-burgundy/[0.06] font-semibold text-burgundy"
      : "font-medium text-taupe hover:text-burgundy"
  }`;

const mainRow = (on: boolean) =>
  `flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left font-sans text-[14.5px] transition-colors ${
    on
      ? "font-semibold text-burgundy"
      : "font-medium text-warm-brown hover:text-burgundy"
  }`;

const subRow = (on: boolean) =>
  `relative block w-full rounded-md px-2.5 py-1.5 text-left font-sans text-[13.5px] transition-colors ${
    on
      ? "bg-burgundy/[0.06] font-semibold text-burgundy before:absolute before:-left-[9px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-burgundy"
      : "text-warm-brown hover:text-burgundy"
  }`;
