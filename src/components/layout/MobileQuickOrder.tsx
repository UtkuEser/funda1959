"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isNavItemActive, navItems } from "./navigation";
import { QuickOrderIcon } from "./DesktopNav";

/**
 * "Hızlı Sipariş" in the header below the wide-desktop menu (2026-12-23):
 * phones and tablets, where the menu is behind the hamburger. Right next to
 * the logo — the same bag mark, label and link as the desktop menu (it reads
 * `navItems`, so the address stays /hizli-siparis), nothing else of the quick
 * order is new. A burgundy-tinted pill so it reads as the one action of the
 * bar; when the width does not leave room for the words it is the mark alone
 * (the name stays for screen readers). On the page itself it is filled.
 * Hidden from `xl`: the desktop menu shows it there.
 */
export function MobileQuickOrder() {
  const pathname = usePathname();
  const item = navItems.find((i) => i.underLogo);
  if (!item) return null;
  const active = isNavItemActive(item, pathname);

  return (
    <Link
      href={item.href}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
      className={`group relative inline-flex h-9 w-10 shrink-0 items-center justify-center gap-[5px] rounded-full border font-sans text-[12px] font-semibold leading-none whitespace-nowrap transition-colors duration-200 max-[359px]:h-8 max-[359px]:w-[34px] min-[428px]:w-auto min-[428px]:px-2.5 md:h-10 md:px-3.5 md:text-[13.5px] xl:hidden before:absolute before:-inset-x-0.5 before:-inset-y-1 before:content-[''] ${
        active
          ? "border-burgundy bg-burgundy text-cream-light"
          : "border-burgundy/30 bg-burgundy/[0.06] text-burgundy hover:border-burgundy/55 hover:bg-burgundy/10"
      }`}
    >
      {/* two soft pulses once the page has loaded — the page already shown is not nudged */}
      {!active && <span aria-hidden className="qo-ring" />}
      <QuickOrderIcon className="h-5 w-[23px] shrink-0 transition-transform duration-200 ease-out group-hover:-translate-x-px motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 max-[359px]:h-[18px] max-[359px]:w-[21px]" />
      <span className="hidden min-[428px]:inline">{item.label}</span>
    </Link>
  );
}
