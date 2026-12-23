import { formatTL } from "@/lib/cart-utils";
import { MIN_DELIVERY_ORDER_TL } from "@/lib/order-rules";
import { buildHomeFaq, type FaqItem } from "./faq";

/**
 * The homepage questions. The footer prints them and the homepage's FAQPage
 * structured data repeats them: both read this one list, so what search
 * engines are told is what a visitor can read.
 */
export function homeFaq(requestFormOpen: boolean): FaqItem[] {
  return buildHomeFaq({ requestFormOpen, deliveryMinimum: formatTL(MIN_DELIVERY_ORDER_TL) });
}
