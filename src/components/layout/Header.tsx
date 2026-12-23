"use client";

import Link from "next/link";
import { useState, useCallback } from "react";
import { MobileMenu } from "./MobileMenu";
import { AddressNavButton, DesktopNav } from "./DesktopNav";
import { MobileQuickOrder } from "./MobileQuickOrder";
import { SearchOverlay } from "@/components/search/SearchOverlay";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { useCartCount } from "@/lib/use-cart";
import { useCartFlow } from "@/components/cart/CartFlowProvider";

/** one size, one stroke, one hit area for every header icon */
const ICON_BUTTON =
  "flex h-11 w-11 items-center justify-center rounded-md text-warm-brown transition-colors hover:bg-cream hover:text-burgundy max-xl:min-w-[34px] md:h-12 md:w-12";
const ICON = "h-[22px] w-[22px] md:h-6 md:w-6";

function Logo() {
  return (
    <Link href="/" className="flex items-center" aria-label="Funda 1959 anasayfa">
      <BrandLogo height={40} alt="Funda 1959" priority className="h-[34px] md:h-[40px]" />
    </Link>
  );
}

export function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const cartCount = useCartCount();
  const { openMiniCart } = useCartFlow();

  return (
    <>
      {/* fixed (sticky) on scroll; one hairline below, no shadow */}
      <header className="fixed top-0 left-0 right-0 z-30 border-b border-sand-light bg-cream-light">
        {/* one row: logo left, the menu in the middle (wide desktop), address + icons right */}
        <div className="mx-auto max-w-[1320px] px-5 max-[359px]:px-4 sm:px-8 lg:px-10">
          <div className="flex h-[68px] items-center justify-between gap-1 sm:gap-4 md:h-[76px] xl:h-[84px] xl:gap-6">
            {/* the logo and, below the wide-desktop menu, the quick-order pill right of it */}
            <div className="flex shrink-0 items-center gap-2.5 max-[359px]:gap-1.5">
              <Logo />
              <MobileQuickOrder />
            </div>

            <DesktopNav />

            <div className="flex min-w-0 items-center gap-0.5 max-[359px]:gap-0 sm:gap-1.5 xl:shrink-0 xl:gap-0.5">
              <AddressNavButton />
              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                aria-label="Ara"
                aria-expanded={searchOpen}
                className={ICON_BUTTON}
              >
                <svg className={ICON} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M21 21l-4.3-4.3M11 18a7 7 0 100-14 7 7 0 000 14z" />
                </svg>
              </button>
              {/* Hesabım — signed-out visitors are sent on to /giris by the page itself */}
              <Link href="/hesabim" aria-label="Hesabım" className={ICON_BUTTON}>
                <svg className={ICON} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M18 20v-1.2a4.8 4.8 0 00-4.8-4.8h-2.4A4.8 4.8 0 006 18.8V20M12 11a4 4 0 100-8 4 4 0 000 8z" />
                </svg>
              </Link>
              <Link
                href="/sepet"
                onClick={(e) => {
                  // a plain click opens the mini cart; a new tab / window still goes to /sepet
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  openMiniCart();
                }}
                aria-haspopup="dialog"
                aria-label={cartCount > 0 ? `Sepetim, ${cartCount} ürün` : "Sepetim"}
                className={`relative ${ICON_BUTTON}`}
              >
                <svg className={ICON} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M6 8h12l-1 12H7L6 8zM9 8V6a3 3 0 016 0v2" />
                </svg>
                {cartCount > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-burgundy px-1 font-sans text-[10px] font-semibold leading-none text-cream-light">
                    {cartCount}
                  </span>
                )}
              </Link>

              <button
                onClick={() => setMenuOpen(true)}
                className={`ml-1 text-burgundy max-[359px]:ml-0 xl:hidden ${ICON_BUTTON}`}
                aria-label="Menüyü aç"
                aria-expanded={menuOpen}
              >
                <svg className={ICON} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>

      </header>

      <MobileMenu isOpen={menuOpen} onClose={closeMenu} />
      <SearchOverlay open={searchOpen} onClose={closeSearch} />
    </>
  );
}
