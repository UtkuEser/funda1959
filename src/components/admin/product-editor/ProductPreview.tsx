"use client";

import { useEffect, useState } from "react";
import { ProductGridCard } from "@/components/catalog/ProductGridCard";
import { ProductDetail } from "@/components/product/ProductDetail";
import { getCatalogProductBySlug, getProductDetail, setPublishedProducts } from "@/lib/data";
import { EMPTY_DELIVERY_CONTEXT } from "@/lib/availability/types";
import { DeliveryStateContext, type DeliveryContextApi } from "@/lib/delivery/context";
import { PREVIEW_PRODUCT, PREVIEW_READY, type PreviewProduct } from "./preview-data";

/** a visitor who hasn't chosen an address: nothing is asked of the server, nothing can be stored */
const VISITOR: DeliveryContextApi = {
  context: EMPTY_DELIVERY_CONTEXT,
  isHydrated: true,
  isResolved: false,
  areasReady: true,
  addressStatus: "none",
  branch: null,
  branchName: null,
  branchChangeToken: 0,
  chosenTime: null,
  chosenTimeExpired: false,
  rememberTime: () => {},
  forgetTime: () => {},
  setDeliveryAddress: () => {},
  setDeliveryDistrict: () => {},
  selectPickupBranch: () => {},
  setFulfillmentType: () => {},
  reset: () => {},
  selector: { open: false, reason: null },
  openSelector: () => {},
  closeSelector: () => {},
};

/**
 * "Müşteri Görünümünü Önizle": the shop's own card and product page, drawn from
 * what is on the editor's screen. The editor sends it (same origin only); it is
 * registered in this window's catalog alone and never leaves the browser.
 */
export function ProductPreview() {
  const [shown, setShown] = useState<PreviewProduct | null>(null);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent || e.data?.type !== PREVIEW_PRODUCT) return;
      setShown(e.data.preview as PreviewProduct);
    };
    window.addEventListener("message", onMessage);
    window.parent.postMessage({ type: PREVIEW_READY }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (!shown) return <p className="p-6 font-sans text-[14px] text-taupe">Önizleme hazırlanıyor…</p>;
  setPublishedProducts([shown.product], [], { [shown.product.id]: shown.extra });
  const card = getCatalogProductBySlug(shown.product.slug);
  const detail = getProductDetail(shown.product.slug);
  if (!card || !detail) return <p className="p-6 font-sans text-[14px] text-taupe">Bu ürün önizlenemiyor.</p>;
  return (
    <DeliveryStateContext.Provider value={VISITOR}>
      <div
        className="bg-cream-light"
        onClickCapture={(e) => {
          // a look, not a visit: links stay where they are
          if (!(e.target as Element).closest("a")) return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <section aria-label="Ürün kartı" className="border-b border-sand-light px-5 py-6 sm:px-8">
          <p className="mb-3 font-sans text-[12px] font-semibold uppercase tracking-[0.12em] text-taupe">Listelerde</p>
          <div inert className="w-[46vw] max-w-[270px]">
            <ProductGridCard product={card} />
          </div>
        </section>
        <ProductDetail product={detail} />
      </div>
    </DeliveryStateContext.Provider>
  );
}
