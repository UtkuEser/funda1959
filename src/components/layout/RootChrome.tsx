"use client";

import { usePathname } from "next/navigation";
import { DeliveryProvider } from "@/lib/delivery/context";
import { AddressSelectorDialog } from "@/components/delivery/AddressSelectorDialog";
import { CartAddressWatcher } from "@/components/cart/CartAddressWatcher";
import { CartFlowProvider } from "@/components/cart/CartFlowProvider";
import { isQrMenuPath } from "@/lib/qr-menu/rules";
import { SiteChrome } from "./SiteChrome";
import { VisibleListingsProvider } from "@/lib/catalog/use-visible-listings";
import { KeyboardFocusHelper } from "./KeyboardFocusHelper";

/**
 * The shop's providers and chrome around every page — except the in-store QR
 * menu (/qr-menu), which is its own experience: no shop header or footer, no
 * cart, no address picker, and none of their requests (the delivery-area
 * map the address provider loads on start).
 */
export function RootChrome({
  children,
  visibleListings = null,
  requestFormOpen = false,
}: {
  children: React.ReactNode;
  visibleListings?: string[] | null;
  /** the custom-cake request form is open on this deployment (only the homepage footer's SSS reads it) */
  requestFormOpen?: boolean;
}) {
  const pathname = usePathname() ?? "";
  if (isQrMenuPath(pathname)) return <>{children}</>;
  return (
    <VisibleListingsProvider value={visibleListings}>
      <DeliveryProvider>
        <CartFlowProvider>
          <SiteChrome requestFormOpen={requestFormOpen}>{children}</SiteChrome>
        </CartFlowProvider>
        <AddressSelectorDialog />
        <CartAddressWatcher />
        <KeyboardFocusHelper />
      </DeliveryProvider>
    </VisibleListingsProvider>
  );
}
