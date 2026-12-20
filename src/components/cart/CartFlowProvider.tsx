"use client";

/**
 * One way into the cart for every "Sepete Ekle" (product page, quick order,
 * catalog cards) and the mini cart around it (2026-12 brief).
 *
 * The delivery time of a new line is, in this order: the one chosen on the
 * product page; the cart's own shipping time; the time the customer chose
 * last (remembered for the session, see delivery/context). With none of
 * them the customer chooses one (DeliveryTimeSheet) — a time is never
 * picked for the customer. The whole cart plus the new line is then checked
 * on the server at that time (lib/cart-time). If the order's shipping time
 * would change, the customer decides (TimeConflictDialog); only then are the
 * lines re-stamped. After an add the mini cart opens — the customer stays on
 * the page.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addToCart, getCart, replaceItem, type CartItem } from "@/lib/cart";
import { keepCartFulfillment, stampCartFulfillment, toCartDeliveryType } from "@/lib/cart-fulfillment";
import { checkTimeFit, openCartTime, sameTime, type DeliveryTime, type NewLine, type TimeFit } from "@/lib/cart-time";
import { useDelivery } from "@/lib/delivery/context";
import { DeliveryTimeSheet } from "./DeliveryTimeSheet";
import { MiniCart } from "./MiniCart";
import { TimeConflictDialog, type ConflictChoice } from "./TimeConflictDialog";

/** a cart line without its delivery stamp — the flow adds that */
export type LineInput = Omit<CartItem, "id" | "deliveryType" | "deliveryDate" | "deliveryTime" | "branch" | "addedAt">;

export type AddResult = { ok: true } | { ok: false; message?: string };

type Api = {
  /**
   * add a line through the delivery-time flow; resolves once added, refused or cancelled.
   * `replaceId` (sepette "Düzenle"): the same checks, then that line is updated in place — no second line.
   */
  requestAdd: (input: { line: LineInput; time?: DeliveryTime | null; replaceId?: string }) => Promise<AddResult>;
  openMiniCart: () => void;
  closeMiniCart: () => void;
  /** the customer changes the whole order's method / place / day + window (mini cart, checkout) */
  changeDeliveryTime: () => Promise<boolean>;
};

const Ctx = createContext<Api | null>(null);

type PickerState = { line: NewLine | null; title: string; lead?: string; confirmLabel: string; initial: DeliveryTime | null; resolve: (t: DeliveryTime | null) => void };
type ConflictState = { fit: Extract<TimeFit, { kind: "conflict" }>; productName: string; resolve: (c: ConflictChoice) => void };

const toNewLine = (l: LineInput): NewLine => ({ productId: l.productId, productSlug: l.slug, variantId: l.selectedVariant, quantity: l.quantity });

export function CartFlowProvider({ children }: { children: ReactNode }) {
  const delivery = useDelivery();
  const live = useRef(delivery);
  useEffect(() => {
    live.current = delivery;
  });
  const [miniOpen, setMiniOpen] = useState(false);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const busy = useRef(false);

  const pickTime = useCallback(
    (p: Omit<PickerState, "resolve">) => new Promise<DeliveryTime | null>((resolve) => setPicker({ ...p, resolve })),
    [],
  );

  const commit = useCallback((line: LineInput, time: DeliveryTime, branchId: string, moveAll: boolean, replaceId?: string): boolean => {
    const { context, rememberTime } = live.current;
    const stamp = { branchId, deliveryType: context.fulfillmentType, date: time.date, slotLabel: time.slotLabel };
    const old = replaceId ? getCart().find((i) => i.id === replaceId) : undefined;
    if (replaceId && !old) return false;
    if (getCart().some((i) => i.id !== replaceId)) {
      // the customer agreed to move the order: every line goes out at the new time; otherwise only the branch / type are stamped
      if (moveAll) stampCartFulfillment(stamp);
      else keepCartFulfillment(stamp);
    }
    const next = {
      ...line,
      deliveryType: toCartDeliveryType(context.fulfillmentType),
      deliveryDate: time.date,
      deliveryTime: time.slotLabel,
      branch: branchId,
      addedAt: old?.addedAt ?? Date.now(),
    };
    if (replaceId) {
      if (!replaceItem(replaceId, next)) return false;
    } else addToCart(next);
    rememberTime(time.date, time.slotLabel);
    // an edit goes back to the cart page (the caller); an add opens the mini cart
    if (!replaceId) setMiniOpen(true);
    return true;
  }, []);

  const requestAdd = useCallback<Api["requestAdd"]>(
    async ({ line, time: given, replaceId }) => {
      const lost = { ok: false as const, message: "Düzenlediğiniz ürün sepetinizde bulunamadı; sepet sayfasından tekrar deneyin." };
      const saveLabel = replaceId ? "Bu Zamanla Kaydet" : "Bu Zamanla Sepete Ekle";
      if (busy.current) return { ok: false };
      const { isResolved, openSelector, chosenTime } = live.current;
      if (!isResolved) {
        openSelector("cart");
        return { ok: false };
      }
      busy.current = true;
      try {
        const newLine = toNewLine(line);
        const others = replaceId ? getCart().filter((i) => i.id !== replaceId) : undefined;
        let time: DeliveryTime | null = given ?? openCartTime(others) ?? (chosenTime ? { date: chosenTime.date, slotLabel: chosenTime.slotLabel } : null);
        if (!time) {
          time = await pickTime({
            line: newLine,
            title: "Teslimat zamanı seçin",
            lead: `${line.productName} için teslimat gününü ve saatini seçin. Seçiminiz sonraki ürünlerde de kullanılır.`,
            confirmLabel: saveLabel,
            initial: null,
          });
          if (!time) return { ok: false };
        }
        for (let round = 0; round < 3; round += 1) {
          const fit = await checkTimeFit({ line: newLine, context: live.current.context, chosen: time, exceptId: replaceId });
          if (fit.kind === "error") return { ok: false, message: fit.message };
          if (fit.kind === "fits") {
            return commit(line, fit.time, fit.branchId, false, replaceId) ? { ok: true } : lost;
          }
          const choice = await new Promise<ConflictChoice>((resolve) => setConflict({ fit, productName: line.productName, resolve }));
          if (!choice) return { ok: false };
          if (choice === "pick") {
            const picked = await pickTime({
              line: newLine,
              title: "Teslimat zamanı seçin",
              lead: "Yalnızca siparişinizin tamamının birlikte gönderilebileceği saatler seçilebilir.",
              confirmLabel: saveLabel,
              initial: time,
            });
            if (!picked) return { ok: false };
            time = picked;
            continue;
          }
          // the chosen option was checked for the whole order a moment ago; a time that is not the
          // cart's own moves every line, with the customer's consent given just now
          if (!fit.branchId) return { ok: false, message: "Uygunluk kontrol edilemedi. Lütfen tekrar deneyin." };
          return commit(line, choice.time, fit.branchId, choice.moveAll && !sameTime(choice.time, fit.cartTime), replaceId) ? { ok: true } : lost;
        }
        return { ok: false, message: "Teslimat zamanı belirlenemedi. Lütfen tekrar deneyin." };
      } finally {
        busy.current = false;
      }
    },
    [commit, pickTime],
  );

  const openMiniCart = useCallback(() => setMiniOpen(true), []);
  const closeMiniCart = useCallback(() => setMiniOpen(false), []);

  // "Değiştir" in the mini cart: a new time for the whole order, only on the customer's choice
  const changeCartTime = useCallback(async () => {
    const t = await pickTime({
      line: null,
      title: "Teslimat zamanını değiştir",
      lead: "Seçtiğiniz zaman sepetinizdeki tüm ürünler için geçerli olur.",
      confirmLabel: "Bu Zamanı Kullan",
      initial: openCartTime(),
    });
    if (!t) return false;
    const { context, rememberTime } = live.current;
    if (!context.branchId) return false;
    stampCartFulfillment({ branchId: context.branchId, deliveryType: context.fulfillmentType, date: t.date, slotLabel: t.slotLabel });
    rememberTime(t.date, t.slotLabel);
    return true;
  }, [pickTime]);

  const api = useMemo<Api>(
    () => ({ requestAdd, openMiniCart, closeMiniCart, changeDeliveryTime: changeCartTime }),
    [requestAdd, openMiniCart, closeMiniCart, changeCartTime],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      {miniOpen && <MiniCart onClose={closeMiniCart} onChangeTime={() => void changeCartTime()} />}
      {picker && (
        <DeliveryTimeSheet
          title={picker.title}
          lead={picker.lead}
          line={picker.line}
          initial={picker.initial}
          confirmLabel={picker.confirmLabel}
          onConfirm={(t) => {
            picker.resolve(t);
            setPicker(null);
          }}
          onClose={() => {
            picker.resolve(null);
            setPicker(null);
          }}
        />
      )}
      {conflict && (
        <TimeConflictDialog
          fit={conflict.fit}
          productName={conflict.productName}
          onChoose={(c) => {
            conflict.resolve(c);
            setConflict(null);
          }}
        />
      )}
    </Ctx.Provider>
  );
}

export function useCartFlow(): Api {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCartFlow must be used within <CartFlowProvider>");
  return ctx;
}
