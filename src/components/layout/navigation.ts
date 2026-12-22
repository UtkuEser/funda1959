import type { NavIconName } from "@/lib/product-taxonomy";
import { categoryTree } from "@/lib/catalog/taxonomy";

export type NavChild = { label: string; href: string };
export type { NavIconName };

/** A labelled column inside a dropdown: a main category (its title links to it) and its sub-categories. */
export type NavGroup = { label: string; href: string; links: NavChild[] };
export type NavItem = {
  label: string;
  href: string;
  /** grouped dropdown content */
  groups?: NavGroup[];
  /** trailing "see everything" link under the groups */
  allLink?: NavChild;
  /** path prefixes that mark this item as the current page */
  activeFor?: string[];
  /**
   * Shown but not yet linkable — no working flow behind it. Rendered disabled
   * with this short note instead of pointing at a fake or unrelated page.
   */
  pending?: string;
  /** opens a site-wide UI instead of navigating ("address" = the address picker) */
  action?: "address";
  /** desktop: shown under the logo (left end of the menu row), not in the centred menu; the mobile drawer lists it as usual */
  underLogo?: boolean;
};

/**
 * Shared top navigation — consumed by the desktop menu row and the mobile
 * drawer so both stay in sync. Links only point to routes that exist.
 * "Fırsatlar" opens the home page's campaign section (its cards open the
 * campaign pages, /kampanyalar/<slug>, where Fırsatlar shows as current). "Adres" opens the shared address picker (district -> neighbourhood).
 * "Hızlı Sipariş" is the quick order list (same cart and checkout) — on
 * desktop it sits under the logo; the cake finder is reached from /ozel-gun
 * (footer "Kutlamalar"), not from the header.
 */
/**
 * The Ürünler menu's columns: the shared category taxonomy
 * (lib/catalog/taxonomy.ts) — main categories with their sub-categories.
 * `visible`: listing slugs that have products; empty categories are left out
 * (null = not known yet / could not be read: everything is shown).
 */
export function productNavGroups(visible: ReadonlySet<string> | null): NavGroup[] {
  return categoryTree(visible).map((m) => ({
    label: m.label,
    href: m.href,
    links: m.subs.map((s) => ({ label: s.label, href: s.href })),
  }));
}

export const navItems: NavItem[] = [
  { label: "Ana Sayfa", href: "/", activeFor: [] },
  {
    label: "Ürünler",
    href: "/lezzetlerimiz",
    activeFor: ["/lezzetlerimiz", "/urunler", "/hediyelikler"],
    // the columns come from the category taxonomy (productNavGroups), filtered by what has products
    groups: productNavGroups(null),
    allLink: { label: "Tüm Ürünler", href: "/lezzetlerimiz" },
  },
  // not "/hizli-siparis-odeme" (the payment step): prefixes match whole path segments
  { label: "Hızlı Sipariş", href: "/hizli-siparis", activeFor: ["/hizli-siparis"], underLogo: true },
  { label: "Fırsatlar", href: "/#kampanyalar", activeFor: ["/kampanyalar"] },
  { label: "1959'dan Bugüne", href: "/hikayemiz", activeFor: ["/hikayemiz"] },
  { label: "İletişim", href: "/iletisim", activeFor: ["/iletisim", "/subeler"] },
  { label: "Adres", href: "", action: "address" },
];

/** Ana Sayfa is current only on "/" itself; others by their path prefixes. */
export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.pending || item.action) return false;
  if (item.href === "/") return pathname === "/";
  return (item.activeFor ?? []).some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
