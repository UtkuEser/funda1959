"use client";

import { usePathname } from "next/navigation";
import { DeliveryProvider } from "@/lib/delivery/context";
import { AddressSelectorDialog } from "@/components/delivery/AddressSelectorDialog";
import { CartAddressWatcher } from "@/components/cart/CartAddressWatcher";
import { isQrMenuPath } from "@/lib/qr-menu/rules";
import { SiteChrome } from "./SiteChrome";

/**
 * The shop's providers and chrome around every page — except the in-store QR
 * menu (/qr-menu), which is its own experience: no shop header or footer, no
 * cart, no address picker, and none of their requests (the delivery-area
 * map the address provider loads on start).
 */
export function RootChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  if (isQrMenuPath(pathname)) return <>{children}</>;
  return (
    <DeliveryProvider>
      <SiteChrome>{children}</SiteChrome>
      <AddressSelectorDialog />
      <CartAddressWatcher />
    </DeliveryProvider>
  );
}
