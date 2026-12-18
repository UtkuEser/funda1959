"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isNavItemActive, navItems, productNavGroups, type NavItem } from "./navigation";
import { useVisibleListings } from "@/lib/catalog/use-visible-listings";
import { useDelivery } from "@/lib/delivery/context";

const CLOSE_DELAY_MS = 180;
/** minimum distance between the open panel and the viewport edge */
const EDGE_GAP = 24;

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={`h-3 w-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** The current page is marked by colour alone — burgundy, no underline. */
function linkClass(active: boolean) {
  return `inline-flex items-center gap-1 py-3 font-sans text-[15px] whitespace-nowrap transition-colors duration-200 2xl:text-[16px] ${
    active ? "font-medium text-burgundy" : "text-warm-brown hover:text-burgundy"
  }`;
}

/**
 * A menu item with a grouped panel (Ürünler). Opens on hover, on keyboard
 * focus and on the chevron button (click stays open until an outside click,
 * Escape or a link is chosen). The panel starts at the item's left edge and
 * is nudged inward only as far as needed to stay on screen.
 */
function DropdownItem({ item, active }: { item: NavItem & { groups: NonNullable<NavItem["groups"]> }; active: boolean }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [shift, setShift] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** set while Escape hands focus back to the toggle, so that focus doesn't reopen */
  const returningFocus = useRef(false);
  const panelId = `nav-panel-${item.label}`;
  // the product menu leaves out categories without products (asked once per page load)
  const visible = useVisibleListings();
  const groups = item.label === "Ürünler" ? productNavGroups(visible) : item.groups;

  const cancelClose = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  const close = useCallback(() => {
    cancelClose();
    setOpen(false);
    setPinned(false);
  }, []);
  const scheduleClose = () => {
    if (pinned) return;
    cancelClose();
    timer.current = setTimeout(close, CLOSE_DELAY_MS);
  };

  // keep the panel on screen: left-aligned to the item, clamped to the viewport
  const place = useCallback(() => {
    const root = rootRef.current;
    const panel = panelRef.current;
    if (!root || !panel) return;
    const left = root.getBoundingClientRect().left;
    const width = panel.offsetWidth;
    const clamped = Math.max(EDGE_GAP, Math.min(left, window.innerWidth - EDGE_GAP - width));
    setShift(Math.round(clamped - left));
  }, []);
  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);
  useEffect(() => {
    if (!open) return;
    const onResize = () => place();
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    window.addEventListener("resize", onResize);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open, place, close]);
  useEffect(() => cancelClose, []);

  return (
    <div
      ref={rootRef}
      className="relative flex items-center"
      onMouseEnter={() => {
        cancelClose();
        setOpen(true);
      }}
      onMouseLeave={scheduleClose}
      onFocus={() => {
        if (returningFocus.current) return;
        cancelClose();
        setOpen(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          close();
          returningFocus.current = true;
          toggleRef.current?.focus();
          returningFocus.current = false;
        }
      }}
    >
      <Link href={item.href} className={linkClass(active || open)} aria-current={active ? "page" : undefined} onClick={close}>
        {item.label}
      </Link>
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${item.label} menüsünü ${open ? "kapat" : "aç"}`}
        onClick={() => {
          if (open && pinned) close();
          else {
            setOpen(true);
            setPinned(true);
          }
        }}
        className={`-mr-1 ml-0.5 flex h-8 w-6 items-center justify-center rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 ${
          active || open ? "text-burgundy" : "text-warm-brown/70 hover:text-burgundy"
        }`}
      >
        <Chevron open={open} />
      </button>

      {open && (
        <div
          id={panelId}
          className="absolute left-0 top-full z-40 pt-2"
          style={{ transform: `translateX(${shift}px)` }}
          onMouseEnter={cancelClose}
        >
          <div
            ref={panelRef}
            className="w-max max-w-[calc(100vw-3rem)] rounded-xl border border-sand-light bg-cream-light px-7 pb-4 pt-5 shadow-[0_14px_30px_-24px_rgba(42,35,32,0.4)] 2xl:px-8 2xl:pt-6"
          >
            {/* three columns, each a stack of its groups (1st, 4th, 7th … in the first column): same columns and order
                as a row grid, without the empty space a tall group leaves under its row neighbours */}
            <div className="grid grid-cols-[repeat(3,minmax(9.5rem,max-content))] gap-x-11 2xl:gap-x-14">
              {[0, 1, 2].map((col) => (
                <div key={col} className="flex flex-col gap-y-4 2xl:gap-y-5">
                  {groups
                    .filter((_, i) => i % 3 === col)
                    .map((group) => (
                      <div key={group.label}>
                        <Link
                          href={group.href}
                          onClick={close}
                          className="block whitespace-nowrap font-serif text-[16px] font-semibold leading-snug text-burgundy transition-colors hover:text-chocolate-light focus-visible:outline-none focus-visible:underline 2xl:text-[17px]"
                        >
                          {group.label}
                        </Link>
                        <ul className="mt-1">
                          {group.links.map((link) => (
                            <li key={link.href}>
                              <Link
                                href={link.href}
                                onClick={close}
                                className={`block whitespace-nowrap py-[3px] font-sans text-[13.5px] leading-[1.35] transition-colors duration-150 hover:text-burgundy focus-visible:text-burgundy focus-visible:underline focus-visible:outline-none 2xl:text-[14px] ${
                                  link.label.startsWith("Tüm ") ? "font-medium text-burgundy/85" : "text-warm-brown"
                                }`}
                              >
                                {link.label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                </div>
              ))}
            </div>
            {item.allLink && (
              <div className="mt-4 border-t border-sand-light pt-3">
                <Link
                  href={item.allLink.href}
                  onClick={close}
                  className="inline-flex items-center gap-1.5 rounded-md py-0.5 font-sans text-[13.5px] font-semibold text-burgundy transition-colors hover:text-chocolate-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 2xl:text-[14px]"
                >
                  {item.allLink.label}
                  <span aria-hidden>→</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The quick-order mark: speed lines, a cake box with its handle and a slice
 * with a cherry — a thin outline drawn in the text colour (burgundy).
 */
function QuickOrderIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 40 28"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {/* speed lines */}
      <path d="M2.5 13.5H7M1 18H7.5M3.5 22.5H7.5" />
      {/* box: strap handle, body, ribbon band */}
      <path d="M13.5 11.5V9.8a3.5 3.5 0 0 1 7 0v1.7" />
      <rect x="8.8" y="11.5" width="16.4" height="13.5" rx="1.6" />
      <path d="M8.8 15.6h16.4" />
      {/* slice with a cream layer and a cherry */}
      <path d="M27 25h11.5v-9L27 20.8Z" />
      <path d="M27.3 23l11.2-1.7" />
      <circle cx="34.4" cy="15.9" r="1.5" />
      <path d="M35.2 14.6c.4-1.5 1.3-2.3 2.6-2.6" />
    </svg>
  );
}

/** "Hızlı Sipariş" (first in the menu): the quick-order mark, then the label in bold burgundy. */
function QuickOrderNav() {
  const pathname = usePathname();
  return (
    <>
      {navItems
        .filter((item) => item.underLogo)
        .map((item) => {
          const active = isNavItemActive(item, pathname);
          return (
            <Link
              key={item.label}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className="group inline-flex items-center gap-1.5 rounded py-3 font-sans text-[15px] font-bold whitespace-nowrap text-burgundy transition-colors duration-200 hover:text-chocolate-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 2xl:text-[16px]"
            >
              <QuickOrderIcon className="h-[22px] w-[31px] shrink-0 2xl:h-6 2xl:w-[34px]" />
              {item.label}
            </Link>
          );
        })}
    </>
  );
}

/** "Adres: <mahalle>" / "Adres seçin" on the right of the header (wide desktop) — opens the address picker. */
export function AddressNavButton() {
  const { openSelector, context, addressStatus, isHydrated } = useDelivery();
  const item = navItems.find((i) => i.action === "address");
  if (!item) return null;
  const neighborhood = addressStatus !== "none" ? context.neighborhood : null;
  // capped width, long names end in "…"; hidden until the stored choice is read, so it doesn't flash "Adres seçin"
  // the wrapper does the hiding: linkClass's inline-flex would win over a "hidden" on the button itself
  return (
    <div className="mr-2 hidden min-w-0 max-w-[10rem] xl:flex 2xl:max-w-[13rem]">
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={neighborhood ? `Adres: ${context.district}, ${neighborhood}. Değiştir` : "Adres seçin"}
      title={neighborhood ? `${context.district}, ${neighborhood}` : undefined}
      onClick={() => openSelector()}
      className={`${linkClass(false)} min-w-0 max-w-full rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40`}
    >
      <span className={`flex min-w-0 items-baseline gap-1 ${isHydrated ? "" : "invisible"}`}>
        {neighborhood ? (
          <>
            <span className="shrink-0">{item.label}:</span>
            <span className="min-w-0 truncate font-medium text-burgundy">{neighborhood}</span>
          </>
        ) : (
          `${item.label} seçin`
        )}
      </span>
    </button>
    </div>
  );
}

/** The menu of the single-row header (wide desktop): "Hızlı Sipariş", then the pages. */
export function DesktopNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Ana menü" className="hidden min-w-0 flex-1 items-center justify-center gap-x-7 xl:flex 2xl:gap-x-9">
      <QuickOrderNav />
      {navItems.filter((item) => !item.underLogo && item.action !== "address").map((item) => {
        const active = isNavItemActive(item, pathname);

        if (item.pending) {
          return (
            <span
              key={item.label}
              aria-disabled="true"
              title={`${item.label}: ${item.pending}`}
              className="inline-flex cursor-default items-center gap-1.5 py-3 font-sans text-[15px] whitespace-nowrap text-taupe xl:text-[16px]"
            >
              {item.label}
              <span className="rounded-full bg-sand-light px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-taupe">
                {item.pending}
              </span>
            </span>
          );
        }

        if (item.groups) {
          return <DropdownItem key={item.label} item={{ ...item, groups: item.groups }} active={active} />;
        }

        return (
          <Link key={item.label} href={item.href} aria-current={active ? "page" : undefined} className={linkClass(active)}>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
