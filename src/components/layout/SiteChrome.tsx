"use client";

import { usePathname } from "next/navigation";
import { Header } from "./Header";
import { Footer } from "./Footer";
import { LegalProvider } from "@/components/legal/LegalProvider";

/**
 * Renders the public site chrome (header + footer) everywhere except the admin
 * area, which ships its own shell in src/app/admin/layout.tsx.
 */
export function SiteChrome({ children, requestFormOpen = false }: { children: React.ReactNode; requestFormOpen?: boolean }) {
  const pathname = usePathname();
  // /admin (and /admin-giris) and /merkez-giris get their own minimal auth
  // chrome — never the public Header/Footer.
  if (pathname?.startsWith("/admin") || pathname?.startsWith("/merkez-giris")) {
    return <>{children}</>;
  }
  // the legal windows (texts, cookie panel) belong to the public site only
  return (
    <LegalProvider>
      <Header />
      {/* pages offset themselves for the header's 76px row; on wide desktop the
          single-row header (logo, menu, icons) is 84px — the 8px more reserved here once */}
      <main className="xl:pt-2">{children}</main>
      <Footer requestFormOpen={requestFormOpen} />
    </LegalProvider>
  );
}
