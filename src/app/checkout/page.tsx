import type { Metadata } from "next";
import { CheckoutPage } from "@/components/checkout/CheckoutPage";
import { getCheckoutMember } from "@/lib/customer-auth/next";
import { isOrderIntakeOpen } from "@/lib/orders/engine";
import { orderExtrasSupported } from "@/lib/orders/capabilities";

export const metadata: Metadata = {
  title: "Siparişinizi Tamamlayın",
  robots: { index: false, follow: false },
};

// the demo order button is decided per request from the deployment (VERCEL_ENV), not frozen at build time
export const dynamic = "force-dynamic";

export default async function Checkout() {
  // a signed-in member's profile and saved addresses (D24); guests get null and check out the same way
  const [member, extrasEnabled] = await Promise.all([getCheckoutMember(), orderExtrasSupported()]);
  // local development and Vercel Preview (test data) only — never Production, where POST /api/orders is closed too
  // recipient + invoice only once the database can store them (0021)
  return <CheckoutPage member={member} demoOrdersEnabled={isOrderIntakeOpen()} extrasEnabled={extrasEnabled} />;
}
