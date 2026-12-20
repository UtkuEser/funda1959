"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { listBranches } from "@/lib/branch";
import type { AdminUser } from "@/lib/admin/access";
import { isSectionAllowed } from "@/lib/admin/section-access";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { NotificationBell, OrderNotifierProvider, usePendingOrders } from "./OrderNotifier";

const NAV = [
  { key: "overview", label: "Genel Bakış" },
  { key: "orders", label: "Siparişler" },
  { key: "stock", label: "Şube Stokları" },
  { key: "prices", label: "Ürün Bilgisi" },
  { key: "campaigns", label: "Kampanyalar" },
  { key: "funda-puan", label: "Funda Puan" },
  { key: "contact", label: "İletişim Talepleri" },
  { key: "qr-menu", label: "QR Menü" },
  { key: "zones", label: "Teslimat Bölgeleri" },
  { key: "slots", label: "Teslimat Slotları" },
  { key: "branches", label: "Şubeler" },
] as const;

const TITLES: Record<string, string> = { ...Object.fromEntries(NAV.map((n) => [n.key, n.label])), "product-new": "Ürün Ekle", "product-edit": "Ürün Düzenle" };

/** a screen opened from a menu section keeps that section highlighted */
const PARENT: Record<string, string> = { "product-new": "prices", "product-edit": "prices" };

/** the number of orders waiting for confirmation, next to "Siparişler" */
function PendingCount() {
  const n = usePendingOrders();
  if (!n?.pending) return null;
  return (
    <span aria-label={`${n.pending} onay bekleyen sipariş`} className="ml-1.5 inline-block min-w-[20px] rounded-full bg-neutral-900 px-1.5 text-center text-[11px] font-semibold leading-[18px] text-white tabular-nums">
      {n.pending}
    </span>
  );
}

function Chrome({ children, user }: { children: React.ReactNode; user: AdminUser }) {
  return (
    <OrderNotifierProvider user={user}>
      <ChromeInner user={user}>{children}</ChromeInner>
    </OrderNotifierProvider>
  );
}

function ChromeInner({ children, user }: { children: React.ReactNode; user: AdminUser }) {
  const router = useRouter();
  const params = useSearchParams();
  const section = params.get("section") ?? "overview";
  const branch = params.get("branch") ?? "";
  const isSuper = user.role === "SUPER_ADMIN";
  const [loggingOut, setLoggingOut] = useState(false);

  const hrefFor = (nextSection: string) => {
    const q = new URLSearchParams();
    q.set("section", nextSection);
    if (branch) q.set("branch", branch);
    return `/admin?${q.toString()}`;
  };

  const setParam = (key: string, value: string) => {
    const q = new URLSearchParams(params.toString());
    if (value) q.set(key, value);
    else q.delete(key);
    router.push(`/admin?${q.toString()}`);
  };

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/admin/auth/logout", { method: "POST" });
    } finally {
      // Full navigation — no stale client-router cache after the session goes away.
      window.location.href = isSuper ? "/merkez-giris" : "/admin-giris";
    }
  };

  const branches = listBranches();
  const navItems = NAV.filter((item) => isSectionAllowed(user.role, item.key));
  const roleLabel = isSuper ? "Merkez Yönetim" : "Şube Yöneticisi";

  return (
    <div data-allow-image-tools className="min-h-screen bg-white text-neutral-900">
      <div className="mx-auto flex max-w-[1600px]">
        {/* Sidebar */}
        <aside className="hidden w-[232px] shrink-0 border-r border-neutral-200 md:block">
          <div className="sticky top-0 flex h-screen flex-col">
            <div className="border-b border-neutral-200 px-5 py-4">
              <BrandLogo height={32} className="h-8" />
              <p className="mt-1.5 text-[12px] uppercase tracking-[0.14em] text-neutral-400">Admin</p>
            </div>
            <nav className="flex-1 overflow-y-auto p-2">
              {navItems.map((item) => {
                const active = (PARENT[section] ?? section) === item.key;
                return (
                  <Link
                    key={item.key}
                    href={hrefFor(item.key)}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center rounded-md px-3 py-2 text-[13.5px] transition-colors ${
                      active
                        ? "bg-neutral-100 font-semibold text-neutral-900"
                        : "font-medium text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
                    }`}
                  >
                    {item.label}
                    {item.key === "orders" && <PendingCount />}
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-neutral-200 px-4 py-3">
              <p className="text-[12.5px] font-semibold text-neutral-800">{user.name}</p>
              {!isSuper && <p className="text-[11px] text-neutral-400">{roleLabel}</p>}
              <button
                type="button"
                onClick={logout}
                disabled={loggingOut}
                className="mt-2 text-[12px] font-medium text-neutral-500 underline decoration-neutral-300 underline-offset-2 hover:text-neutral-900 disabled:opacity-60"
              >
                {loggingOut ? "Çıkış yapılıyor…" : "Çıkış Yap"}
              </button>
            </div>
          </div>
        </aside>

        {/* Main */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Topbar */}
          <header className="sticky top-0 z-10 flex h-[60px] items-center justify-between gap-4 border-b border-neutral-200 bg-white px-4 md:px-6">
            <div className="flex items-center gap-3">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-neutral-400 md:hidden">
                Admin
              </span>
              <h1 className="text-[16px] font-semibold md:text-[18px]">
                {TITLES[section] ?? "Operasyon Paneli"}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              {isSuper && (section === "stock" || section === "slots" || section === "overview" || section === "orders") ? (
                <label className="flex items-center gap-1.5 text-[12px] text-neutral-500">
                  <span className="hidden sm:inline">Şube</span>
                  <select
                    value={branch}
                    onChange={(e) => setParam("branch", e.target.value)}
                    className="h-8 rounded-md border border-neutral-300 bg-white px-2 text-[12.5px] font-medium text-neutral-900 focus:border-neutral-900 focus:outline-none"
                  >
                    <option value="">Tümü</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name.replace("Funda 1959 ", "")}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <NotificationBell />
              <span className="flex items-center gap-1.5 text-[12px] text-neutral-500">
                <span className="hidden sm:inline">{isSuper ? "" : "Şube"}</span>
                <span className="rounded-md border border-neutral-200 bg-neutral-50 px-2 py-1 text-[12.5px] font-semibold text-neutral-900">
                  {user.name}
                </span>
              </span>
            </div>
          </header>

          {/* Mobile nav (compact) */}
          <div className="flex gap-1 overflow-x-auto border-b border-neutral-200 px-3 py-2 md:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {navItems.map((item) => (
              <Link
                key={item.key}
                href={hrefFor(item.key)}
                className={`flex shrink-0 items-center rounded-md px-2.5 py-1 text-[12.5px] ${
                  (PARENT[section] ?? section) === item.key
                    ? "bg-neutral-100 font-semibold"
                    : "text-neutral-600"
                }`}
              >
                {item.label}
                {item.key === "orders" && <PendingCount />}
              </Link>
            ))}
            <button
              type="button"
              onClick={logout}
              disabled={loggingOut}
              className="ml-auto shrink-0 rounded-md px-2.5 py-1 text-[12.5px] font-medium text-neutral-500 disabled:opacity-60"
            >
              Çıkış
            </button>
          </div>

          <main className="flex-1 px-4 py-6 md:px-6 md:py-7">
            <div className="mx-auto max-w-[1400px]">{children}</div>
          </main>
        </div>
      </div>
    </div>
  );
}

export function AdminShell({ children, user }: { children: React.ReactNode; user: AdminUser }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <Chrome user={user}>{children}</Chrome>
    </Suspense>
  );
}
