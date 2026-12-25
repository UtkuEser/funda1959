"use client";

import dynamic from "next/dynamic";

/** loaded when a product is opened: the panel's other sections don't carry it */
export const ProductEditor = dynamic(() => import("./ProductEditor").then((m) => m.ProductEditor), {
  loading: () => (
    <p role="status" className="py-10 text-center text-[13px] text-neutral-500">
      Ürün açılıyor…
    </p>
  ),
});
