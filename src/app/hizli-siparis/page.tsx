import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/metadata";
import { QuickOrderPage } from "@/components/quick-order/QuickOrderPage";
import { getQuickOrderPage, toQuickOrderQuery } from "@/lib/quick-order-server";
import { visibleListings } from "@/lib/catalog/server";

export const metadata: Metadata = pageMetadata({
  title: "Hızlı Sipariş – Pasta ve Tatlı Siparişi",
  description:
    "Funda 1959'un günlük lezzetlerini hızlıca seçin, adedini belirleyin ve tek adımda sepete ekleyin. Giriş yapmadan pratik sipariş.",
  path: "/hizli-siparis",
});

// current prices (SUPABASE_PLAN.md, D5): read per request, never from the build
export const dynamic = "force-dynamic";

export default async function HizliSiparisPage() {
  // only the first page of "Tümü" goes into the page; the rest (other
  // categories, search, further rows) is asked for by the list as needed
  const initial = await getQuickOrderPage(toQuickOrderQuery({}, null));
  return <QuickOrderPage initial={initial} visible={visibleListings()} />;
}
