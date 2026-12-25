"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Container } from "@/components/shared/Container";
import { ProductCardGrid } from "@/components/catalog/ProductCardGrid";
import { useCartFlow } from "@/components/cart/CartFlowProvider";
import { formatTL } from "@/lib/cart-utils";
import { oldPriceShown, productMainCategory, type ProductDetail as ProductDetailType } from "@/lib/data";
import { useDelivery } from "@/lib/delivery/context";
import { cartHasBranchConflict } from "@/lib/cart-fulfillment";
import { getCart } from "@/lib/cart";
import { earliestLabel } from "@/lib/delivery/labels";
import { DeliveryPill } from "@/components/delivery/DeliveryPill";
import { ProductFulfillment, type FulfillmentSelection } from "./ProductFulfillment";
import { ProductAllergenSection } from "./ProductAllergenSection";
import { PurchaseBar } from "./PurchaseBar";
import { WorldFlavourStrip } from "./WorldFlavourStrip";
import { ProductMarks } from "@/components/catalog/ProductMarks";
import { worldCountryFor, worldInfoOf } from "@/lib/catalog/world-flavours";
import { isPhotoSrc as isPhoto } from "@/lib/product-images";
import { sizeGallery } from "@/lib/size-images";
import { defaultOption, hasMixedOptions, openingOption } from "@/lib/catalog/weight";
import { CARD_OPTION, CARD_MESSAGE_MAX, cardMessageLength, currentExtras, normalizeCardMessage } from "@/lib/birthday-card";

const VARIANT_TITLE: Record<string, string> = {
  serving: "Boyut Seçin",
  weight: "Gramaj Seçin",
  pack: "Ambalaj Seçin",
  none: "",
};

/** a choice still open on the page — "Sepete Ekle" leads to it (`data-step` marks each one) */
type OpenStep = "size" | "type" | "store" | "day" | "slot";

/** how long a press waits for the delivery answer before it says so */
const ANSWER_WAIT_MS = 10_000;

// same format as the cart and checkout: "₺1.050", kuruş whenever there is any ("₺525,50")
const tl = formatTL;

/** Merchandising labels only (Çok Satanlar is an icon on the photo) — delivery timing comes from the engine (see the pill below). */
function badgesFor(p: ProductDetailType): string[] {
  const out: string[] = [];
  if (p.customizable) out.push("Kişiye Özel");
  if (out.length < 2 && p.isNew) out.push("Yeni");
  return out.slice(0, 2);
}

export function ProductDetail({ product }: { product: ProductDetailType }) {
  const hasVariants = product.variants.length > 0;
  const hasCakeMessage = Boolean(product.customizable && product.maxCakeMessageLength);
  // the panel can say the product is handed over one way only
  const onlyWay = product.availableDeliveryTypes.length === 1 ? (product.availableDeliveryTypes[0] === "pickup" ? "pickup" : "delivery") : null;

  const { context: deliveryContext, isHydrated, isResolved, openSelector, rememberTime } = useDelivery();
  const { requestAdd } = useCartFlow();
  const router = useRouter();

  // the chosen thumbnail, kept per gallery: another size's photos start from their first
  const [activePick, setActivePick] = useState<{ gallery: string; index: number }>({ gallery: "", index: 0 });
  // a product sold only by weight opens with 1 kg chosen (500 g / 750 g one tap away), one with a default set in
  // the panel with that; any other waits for a choice.
  // Kept per product: moving to another product page shows that product's own default.
  const defaultVariant = openingOption(product.variants);
  const [variantChoice, setVariantChoice] = useState<{ productId: string; id: string | null }>({ productId: product.id, id: defaultVariant });
  const variantId = variantChoice.productId === product.id ? variantChoice.id : defaultVariant;
  const setVariantId = (id: string | null) => setVariantChoice({ productId: product.id, id });
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [extras, setExtras] = useState<string[]>([]);
  const [cardMessage, setCardMessage] = useState("");
  const uid = useId();
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  // sepette "Düzenle" (2026-12-20): /urunler/<slug>?duzenle=<line id> opens the page with that
  // line's choices; saving updates the same line (no second one), "Vazgeç" leaves the cart as it was
  const [editing, setEditing] = useState<{ id: string } | "missing" | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("duzenle");
    if (!id) return;
    const line = getCart().find((i) => i.id === id && i.slug === product.slug);
    // the URL is read once on arrival — a cart line is outside React state, so this is an external sync
    /* eslint-disable react-hooks/set-state-in-effect */
    if (!line) {
      setEditing("missing");
      return;
    }
    setEditing({ id });
    if (line.selectedVariant && product.variants.some((v) => v.id === line.selectedVariant)) {
      setVariantChoice({ productId: product.id, id: line.selectedVariant });
    }
    setMessage(line.customization.message ?? "");
    setNote(line.customization.note ?? "");
    setExtras(currentExtras(line.customization.extras).filter((x) => product.extraOptions.includes(x)));
    setCardMessage(line.customization.cardMessage ?? "");
    setQty(line.quantity);
    /* eslint-enable react-hooks/set-state-in-effect */
    // the line's own day and window show as chosen (they were the customer's choice, not ours)
    if (line.deliveryDate && line.deliveryTime) rememberTime(line.deliveryDate, line.deliveryTime);
    // once per product page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);
  const editId = editing && editing !== "missing" ? editing.id : null;
  const [fulfillment, setFulfillment] = useState<FulfillmentSelection | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const heroRef = useRef<HTMLDivElement>(null);

  const handleFulfillmentChange = useCallback((sel: FulfillmentSelection) => {
    setFulfillment(sel);
    setAddError(null);
  }, []);

  const selectedVariant = useMemo(
    () => product.variants.find((v) => v.id === variantId) ?? null,
    [product.variants, variantId],
  );
  // D16: the chosen size's price; before a choice, the card's price (its starting option)
  const unitPrice = selectedVariant?.price ?? product.cardPrice;
  // D21: a size's struck-through old price only with that size's price, and only above it (D18)
  const shownSize = selectedVariant ?? defaultOption(product.variants) ?? null;
  const oldPrice = shownSize?.oldPrice && oldPriceShown(shownSize.oldPrice, unitPrice) ? shownSize.oldPrice : null;
  const total = unitPrice * qty;
  // a size with its own photos (the panel's, else lib/size-images): they become the gallery; the first goes on the cart line
  const optionPhotos = selectedVariant ? product.optionPhotos[selectedVariant.id] : undefined;
  const variantGallery = optionPhotos?.map((p) => p.url) ?? sizeGallery(product.slug, selectedVariant?.id);
  const variantImage = variantGallery?.[0] ?? null;
  const gallery = variantGallery ?? product.images;
  const galleryKey = variantGallery ? `size:${selectedVariant?.id}` : "product";
  const activeImage = activePick.gallery === galleryKey && activePick.index < gallery.length ? activePick.index : 0;
  const setActiveImage = (index: number) => setActivePick({ gallery: galleryKey, index });
  const imageLabel = (i: number) => (gallery.length > 1 ? `${product.name} ${i + 1}` : product.imageLabels[i] ?? product.name);
  const imageAlt = (i: number) => (optionPhotos ? optionPhotos[i]?.alt : variantGallery ? undefined : product.imageAlts[i]) ?? product.name;
  const world = worldInfoOf(product);
  // "Kutlama Kartı" with a message of the customer's own under it (Pastalar, and any product the panel gave the card to)
  const cardField = product.cardMessage && product.extraOptions.includes(CARD_OPTION);

  // The one thing the order still needs, in the page's own order; null = ready to add.
  // "wait": the saved address or the delivery answer isn't in yet; "closed": nothing bookable at this branch
  const missing: OpenStep | "address" | "wait" | "closed" | null =
    hasVariants && !variantId
      ? "size"
      : !isHydrated
        ? "wait"
        : onlyWay && deliveryContext.fulfillmentType !== onlyWay
          ? "type"
          : !isResolved
            ? deliveryContext.fulfillmentType === "pickup"
              ? "store"
              : "address"
            : fulfillment?.canAddToCart
              ? null
              : (fulfillment?.missing ?? "wait");
  // once pressed with something missing, the open choice asks for itself — and then the next one
  const [guiding, setGuiding] = useState(false);
  const guide = guiding && missing !== null && missing !== "address" && missing !== "wait" && missing !== "closed" ? missing : null;
  // pressed before the delivery answer was in: carried on when it is
  const [waiting, setWaiting] = useState(false);

  /** takes the customer to the open choice; the page only moves if it isn't wholly on screen */
  const showStep = (step: OpenStep) => {
    setGuiding(true);
    const field = heroRef.current?.querySelector<HTMLElement>(`[data-step="${step}"]`);
    if (!field) return;
    const box = field.getBoundingClientRect();
    const bar = heroRef.current?.querySelector("[data-sticky-cta]")?.getBoundingClientRect();
    const floor = bar && bar.top > box.top ? bar.top : window.innerHeight;
    if (box.top < 92 || box.bottom > floor) field.scrollIntoView({ block: "center" });
    field.querySelector<HTMLElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  };

  const toggleExtra = (o: string) =>
    setExtras((cur) => (cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o]));

  const handleAdd = async () => {
    if (checking || !fulfillment?.canAddToCart || !fulfillment.branchId) return;
    setAddError(null);

    // one order = one branch
    if (cartHasBranchConflict(fulfillment.branchId, editId ? getCart().filter((i) => i.id !== editId) : undefined)) {
      setAddError(
        "Sepetinizde başka bir şubeden ürün var. Önce mevcut siparişi tamamlayın ya da sepeti boşaltın.",
      );
      return;
    }

    // revalidate against server truth — the last slot may have gone since the view loaded
    setChecking(true);
    try {
      const res = await fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "product",
          productId: product.id,
          productSlug: product.slug,
          variantId,
          quantity: qty,
          context: deliveryContext,
          date: fulfillment.date,
        }),
      });
      const check = (await res.json().catch(() => null)) as
        | { available?: boolean; slots?: { label: string; available: boolean }[]; earliestAvailableSlot?: { label: string } | null }
        | null;
      const slotOk =
        check?.available &&
        check.slots?.some((s) => s.label === fulfillment.slotLabel && s.available);
      if (!slotOk) {
        const earliest = check?.earliestAvailableSlot;
        setAddError(
          earliest
            ? `Seçtiğiniz saat aralığı az önce doldu. En erken ${earliest.label}.`
            : "Bu ürün seçtiğiniz teslimat koşullarında şu an uygun değil.",
        );
        return;
      }
    } catch {
      /* network hiccup — fall through and let the cart page re-check */
    } finally {
      setChecking(false);
    }

    const result = await requestAdd({
      line: {
        productId: product.id,
        slug: product.slug,
        productName: product.name,
        categoryName: product.categoryName,
        image: variantImage ?? product.images[0],
        selectedVariant: variantId,
        variantLabel: selectedVariant?.label ?? null,
        unitPrice,
        quantity: qty,
        // the page offers the quantity on every product, so the cart line does too (as when added from a card)
        quantityEnabled: true,
        customization: {
          // the cake writing only where the product takes one (an edited line keeps nothing stale)
          message: hasCakeMessage ? message.trim() || undefined : undefined,
          note: product.noteField ? note.trim() || undefined : undefined,
          extras,
          // only while "Kutlama Kartı" is ticked — unticked, the text stays on the page but isn't ordered;
          // ticked without a text: kept as empty, so the cart still offers to write one
          cardMessage: cardField && extras.includes(CARD_OPTION) ? normalizeCardMessage(cardMessage) : undefined,
        },
      },
      time: fulfillment.date && fulfillment.slotLabel ? { date: fulfillment.date, slotLabel: fulfillment.slotLabel } : null,
      replaceId: editId ?? undefined,
    });
    if (!result.ok) {
      if (result.message) setAddError(result.message);
      return;
    }
    if (editId) {
      router.push("/sepet");
      return;
    }
    setGuiding(false);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 2500);
  };

  const pressAdd = () => {
    if (missing === null) void handleAdd();
    else if (missing === "address") {
      // no branch yet: the address picker, as on every other "Sepete Ekle" — then the day asks for itself
      setGuiding(true);
      openSelector("cart");
    }
    else if (missing === "wait") setWaiting(true);
    else if (missing !== "closed") showStep(missing);
  };

  useEffect(() => {
    if (!waiting) return;
    if (missing !== "wait") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the customer's own press, carried on once the answer is in
      setWaiting(false);
      pressAdd();
      return;
    }
    const id = window.setTimeout(() => {
      setWaiting(false);
      setAddError("Teslimat bilgisi şu an alınamadı. Lütfen biraz sonra tekrar deneyin.");
    }, ANSWER_WAIT_MS);
    return () => window.clearTimeout(id);
    // only when the wait starts or the answer arrives — not on every other change of the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, missing]);

  const busy = checking || waiting;
  const badges = badgesFor(product);
  // same engine result as the date cards and calendar in ProductFulfillment
  const topDelivery = isResolved && fulfillment?.earliestDate ? earliestLabel(fulfillment.earliestDate) : null;

  // "Ürün Açıklaması" always shows (description, ingredients, allergens — or that
  // they aren't entered yet); other info sections without text are left out (D45)
  const description = descriptionOf(product);
  const infoSections = [
    { title: "Ürün Bilgilendirmesi", body: product.infoNote },
    { title: "Saklama & Tüketim", body: product.storageInfo },
    { title: "Teslimat Bilgileri", body: product.deliveryInfo },
  ].filter((section) => section.body.trim().length > 0);
  const noteFilled = message.trim().length > 0 || note.trim().length > 0;

  // the breadcrumb's main category (shared taxonomy)
  const mainCategory = productMainCategory(product.categorySlug);

  return (
    <Container className="pt-24 pb-14 md:pt-28 md:pb-16">
      {/* Breadcrumb */}
      <nav className="mb-4 flex flex-wrap items-center gap-1.5 font-sans text-[12px] text-taupe">
        <Link href="/lezzetlerimiz" className="hover:text-burgundy">Lezzetlerimiz</Link>
        {mainCategory && (
          <>
            <span>/</span>
            <Link href={`/lezzetlerimiz/${mainCategory.slug}`} className="hover:text-burgundy">
              {mainCategory.label}
            </Link>
          </>
        )}
        <span>/</span>
        <Link href={`/lezzetlerimiz/${product.categorySlug}`} className="hover:text-burgundy">
          {product.categoryName}
        </Link>
        <span>/</span>
        <span className="text-warm-brown">{product.name}</span>
      </nav>

      {/* Hero. Desktop: gallery | purchase column. Below lg the column's parts join the gallery in one
          flow (`contents`), so the purchase row can hold to the window's bottom over the whole section.
          --gap: the column's vertical rhythm — tighter on low screens, roomier on tall ones. */}
      <div
        ref={heroRef}
        className="flex flex-col [--gap:clamp(0.625rem,1.6svh,1.125rem)] lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12 xl:gap-14"
      >
        {/* Gallery — stays in view on desktop while the purchase column scrolls */}
        <div className="min-w-0 lg:sticky lg:top-28 lg:self-start">
          <div className="lg:mx-auto lg:max-w-[calc((100svh-12rem)*0.8)]">
            {(() => {
              const current = gallery[activeImage] ?? gallery[0];
              const photo = isPhoto(current);
              return (
                <div
                  className={`relative aspect-[4/5] overflow-hidden rounded-lg bg-gradient-to-br ${
                    photo ? "bg-cream-dark" : current
                  }`}
                >
                  {photo ? (
                    <Image
                      src={current}
                      alt={imageAlt(activeImage)}
                      fill
                      priority
                      sizes="(max-width: 1024px) 92vw, 640px"
                      className="object-cover"
                    />
                  ) : (
                    <>
                      <div
                        className="absolute inset-0"
                        style={{ background: `rgba(110,34,48,${activeImage * 0.045})` }}
                      />
                      <div className="absolute inset-0 flex items-center justify-center opacity-[0.12]">
                        <span className="font-serif text-8xl text-espresso select-none">
                          {product.name.charAt(0)}
                        </span>
                      </div>
                      <span className="absolute bottom-3 left-4 font-sans text-[12px] text-espresso/50">
                        {imageLabel(activeImage)}
                      </span>
                    </>
                  )}
                  <ProductMarks marks={product.marks} country={worldCountryFor(product)} size="detail" className="absolute left-3 top-3" />
                </div>
              );
            })()}

            {gallery.length > 1 && (
              <div className="mt-3 grid grid-cols-4 gap-2 sm:gap-3">
                {gallery.map((img, i) => {
                  const photo = isPhoto(img);
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setActiveImage(i)}
                      aria-label={`${imageLabel(i)} görselini göster`}
                      className={`relative aspect-square overflow-hidden rounded-md bg-gradient-to-br ${
                        photo ? "bg-cream-dark" : img
                      } transition-opacity ${
                        i === activeImage ? "ring-2 ring-burgundy" : "opacity-60 hover:opacity-100"
                      }`}
                    >
                      {photo ? (
                        <Image src={img} alt="" fill sizes="120px" className="object-cover" />
                      ) : (
                        <span
                          className="absolute inset-0"
                          style={{ background: `rgba(110,34,48,${i * 0.045})` }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Purchase column */}
        <div className="max-lg:contents lg:flex lg:min-w-0 lg:flex-col">
          <div className="min-w-0 max-lg:mt-5 [&_:is(a,button)]:scroll-my-28">
            {/* 01 category · 02 name · 03 label */}
            <p className="font-sans text-[12px] font-semibold uppercase leading-4 tracking-[0.14em] text-burgundy/55">
              {product.categoryName}
            </p>
            <h1 className="mt-1 font-serif text-[28px] md:text-[34px] font-semibold leading-[1.12] text-burgundy">
              {product.name}
            </h1>
            {(product.label || badges.length > 0) && (
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                {product.label && (
                  <span className="mr-1 border-b border-burgundy/35 pb-px font-sans text-[11.5px] font-semibold uppercase tracking-[0.14em] text-burgundy">
                    {product.label}
                  </span>
                )}
                {badges.map((b) => (
                  <span
                    key={b}
                    className="rounded-sm bg-burgundy/[0.07] px-2 py-0.5 font-sans text-[11px] font-semibold text-burgundy"
                  >
                    {b}
                  </span>
                ))}
              </div>
            )}

            {/* Dünya Lezzetleri: the collection, the country and its story */}
            {world && (
              <div className="mt-[var(--gap)]">
                <WorldFlavourStrip world={world} />
              </div>
            )}

            {/* 04 price · 05 the earliest delivery (said once, here) */}
            <div className="mt-[var(--gap)] flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="font-sans text-[24px] font-semibold leading-8 text-burgundy">
                {tl(unitPrice)}
                {/* what the single price is for, when the panel says so ("1 Kutu") */}
                {product.unit && <span className="ml-1.5 text-[13.5px] font-normal text-warm-brown">{product.unit}</span>}
              </p>
              {oldPrice && <span className="font-sans text-[15px] text-taupe line-through">{oldPrice}</span>}
              {topDelivery && <DeliveryPill label={topDelivery} />}
            </div>

            {editId && (
              <div className="mt-[var(--gap)] flex items-center gap-3 rounded-md border border-burgundy/20 bg-burgundy/[0.04] py-2 pl-3 pr-2">
                <p className="min-w-0 flex-1 font-sans text-[13px] leading-snug text-warm-brown">
                  Sepetinizdeki bu ürünü düzenliyorsunuz. Kaydettiğinizde sepetteki aynı satır güncellenir.
                </p>
                <Link
                  href="/sepet"
                  className="inline-flex h-10 shrink-0 items-center rounded-md border border-sand bg-cream-light px-3.5 font-sans text-[13.5px] font-semibold text-warm-brown transition-colors hover:border-burgundy/40 hover:text-burgundy"
                >
                  Vazgeç
                </Link>
              </div>
            )}
            {editing === "missing" && (
              <p className="mt-[var(--gap)] font-sans text-[12.5px] leading-snug text-warm-brown">
                Düzenlemek istediğiniz ürün sepetinizde bulunamadı; seçimleriniz yeni ürün olarak eklenir.
              </p>
            )}

            <div className="mt-[var(--gap)] space-y-[var(--gap)]">
              {/* 06 variants */}
              {hasVariants && (
                <div data-step="size">
                  <p
                    id={`${uid}-size`}
                    role={guide === "size" ? "alert" : undefined}
                    className={`mb-1.5 font-sans text-[13px] font-semibold leading-5 ${guide === "size" ? "text-chocolate-light" : "text-espresso"}`}
                  >
                    {guide === "size"
                      ? product.variantKind === "serving"
                        ? "Lütfen boyut seçin"
                        : "Lütfen bir seçenek seçin"
                      : hasMixedOptions(product.variants)
                        ? "Seçenekler"
                        : VARIANT_TITLE[product.variantKind]}
                  </p>
                  <div
                    role="group"
                    aria-labelledby={`${uid}-size`}
                    className={`grid gap-2 ${sizeColumns(product.variants)}`}
                  >
                    {product.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        aria-pressed={variantId === v.id}
                        onClick={() => setVariantId(v.id)}
                        className={`flex min-h-[44px] flex-wrap items-center justify-between gap-x-2 rounded-md border px-3 py-1.5 text-left transition-colors duration-150 ${
                          variantId === v.id
                            ? "border-burgundy bg-burgundy/[0.06] ring-1 ring-burgundy"
                            : guide === "size"
                              ? "border-burgundy/45 hover:border-burgundy"
                              : "border-sand hover:border-burgundy/40"
                        }`}
                      >
                        <span className="font-sans text-[13.5px] font-medium leading-5 text-espresso">{v.label}</span>
                        <span className="font-sans text-[13.5px] font-semibold leading-5 text-burgundy">{tl(v.price)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 07 fulfillment — branch routing + availability engine */}
              <ProductFulfillment
                productId={product.id}
                productSlug={product.slug}
                variantId={variantId}
                quantity={qty}
                only={onlyWay}
                guide={guide === "size" ? null : guide}
                onChange={handleFulfillmentChange}
              />
            </div>
          </div>

          {/* 08 quantity, total, "Sepete Ekle" — one row, held in view on every screen */}
          <PurchaseBar
            qty={qty}
            onQty={setQty}
            total={total}
            caption={selectedVariant?.label}
            label={busy ? (editId ? "Kaydediliyor…" : "Ekleniyor…") : editId ? "Değişiklikleri Kaydet" : added ? "Sepete Eklendi ✓" : "Sepete Ekle"}
            shortLabel={busy ? (editId ? "Kaydediliyor…" : "Ekleniyor…") : editId ? "Kaydet" : added ? "Eklendi ✓" : "Sepete Ekle"}
            onPress={pressAdd}
            busy={busy}
            disabled={missing === "closed"}
            error={addError}
          />

          {/* 09–12: optional fields and product information, collapsed */}
          <div className="min-w-0 border-t border-sand-light max-lg:mt-5 lg:mt-1 [&_:is(a,button,input,textarea)]:scroll-mb-28 [&_:is(a,button,input,textarea)]:scroll-mt-40">
            {product.extraOptions.length > 0 && (
              <Disclosure
                title="Ek Seçenekler"
                openWhen={Boolean(editId) && extras.length > 0}
                hint="İsteğe bağlı"
                meta={extras.length > 0 ? `${extras.length} seçili` : undefined}
              >
                <div className="space-y-1">
                  {product.extraOptions.map((o) => (
                    <div key={o}>
                      <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 font-sans text-[13.5px] text-warm-brown">
                        <input
                          type="checkbox"
                          checked={extras.includes(o)}
                          onChange={() => toggleExtra(o)}
                          className="h-4 w-4 accent-burgundy"
                        />
                        {o}
                      </label>
                      {o === CARD_OPTION && cardField && extras.includes(o) && (
                        <div className="mb-2 ml-[26px]">
                          <label htmlFor={`${uid}-card`} className="mb-1.5 block font-sans text-[13px] font-semibold text-espresso">
                            Kutlama Kartı Mesajınız
                          </label>
                          <textarea
                            id={`${uid}-card`}
                            value={cardMessage}
                            rows={3}
                            maxLength={CARD_MESSAGE_MAX * 2}
                            onChange={(e) => {
                              // at most CARD_MESSAGE_MAX characters as the customer sees them (Turkish letters, emoji = one)
                              const chars = [...e.target.value.replace(/\r\n?/g, "\n")];
                              setCardMessage(chars.length > CARD_MESSAGE_MAX ? chars.slice(0, CARD_MESSAGE_MAX).join("") : chars.join(""));
                            }}
                            placeholder="Karta yazılmasını istediğiniz mesajı giriniz."
                            aria-describedby={`${uid}-card-count`}
                            className="w-full resize-none break-words rounded-md border border-sand bg-cream-light px-3.5 py-2.5 font-sans text-[14px] font-normal text-espresso placeholder:text-taupe/60 focus:border-burgundy focus:outline-none"
                          />
                          <p id={`${uid}-card-count`} className="text-right font-sans text-[11px] text-taupe" aria-live="polite">
                            {cardMessageLength(cardMessage)} / {CARD_MESSAGE_MAX}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <p className="mt-2 font-sans text-[12px] text-taupe">Seçimleriniz ürünle birlikte sepete eklenir.</p>
              </Disclosure>
            )}

            {(hasCakeMessage || product.noteField) && (
              // the cake writing and this product's own note — the order-wide gift note is on the payment page
              <Disclosure
                title={!hasCakeMessage ? "Ürün Notu" : product.noteField ? "Pasta Yazısı ve Ürün Notu" : "Pasta Yazısı"}
                hint="İsteğe bağlı"
                meta={noteFilled ? "Eklendi" : undefined}
                openWhen={Boolean(editId) && noteFilled}
              >
                <div className="space-y-4">
                  {hasCakeMessage && (
                    <div>
                      <label className="mb-1.5 block font-sans text-[13px] font-semibold text-espresso">
                        Pasta Üzerine Yazı
                        <input
                          type="text"
                          value={message}
                          maxLength={product.maxCakeMessageLength ?? undefined}
                          onChange={(e) => setMessage(e.target.value)}
                          placeholder="İyi ki doğdun Ece"
                          className="mt-1.5 w-full rounded-md border border-sand bg-cream-light px-3.5 py-2.5 font-sans text-[14px] font-normal text-espresso placeholder:text-taupe/60 focus:border-burgundy focus:outline-none"
                        />
                      </label>
                      <p className="text-right font-sans text-[11px] text-taupe">
                        {message.length} / {product.maxCakeMessageLength}
                      </p>
                    </div>
                  )}
                  {product.noteField && (
                    <>
                      <label className="block font-sans text-[13px] font-semibold text-espresso">
                        Ürün Notu
                        <textarea
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          rows={3}
                          placeholder="Bu ürünün hazırlığıyla ilgili notunuzu ekleyebilirsiniz."
                          className="mt-1.5 w-full resize-none rounded-md border border-sand bg-cream-light px-3.5 py-2.5 font-sans text-[14px] font-normal text-espresso placeholder:text-taupe/60 focus:border-burgundy focus:outline-none"
                        />
                      </label>
                      <p className="font-sans text-[12px] text-taupe">Notunuz ürünle birlikte sepete eklenir.</p>
                    </>
                  )}
                </div>
              </Disclosure>
            )}

            <Disclosure title="Ürün Açıklaması">
              <ProductAllergenSection
                description={description || undefined}
                ingredients={product.ingredients}
                info={product.allergenInfo}
                legacyNote={product.allergens}
              />
            </Disclosure>

            {infoSections.map((section) => (
              <Disclosure key={section.title} title={section.title}>
                <p className="whitespace-pre-line font-sans text-[14px] leading-relaxed text-warm-brown">{section.body}</p>
              </Disclosure>
            ))}
          </div>
        </div>
      </div>

      {/* Related */}
      {product.relatedProducts.length > 0 && (
        <section className="mt-12 md:mt-14">
          <h2 className="mb-6 font-serif text-[24px] md:text-[28px] font-medium text-burgundy">
            Benzer Lezzetler
          </h2>
          <ProductCardGrid
            products={product.relatedProducts}
            className="grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-5 md:grid-cols-4 md:gap-x-6"
          />
        </section>
      )}

    </Container>
  );
}

/** The short description, then the long one; one of them alone (or the same text twice) is said once. */
function descriptionOf(p: Pick<ProductDetailType, "shortDescription" | "longDescription">): string {
  const parts = [p.shortDescription.trim(), p.longDescription.trim()].filter(Boolean);
  return [...new Set(parts)].join("\n\n");
}

/** The options side by side: one row where they fit (three weights), two columns otherwise; long names get a row each on phones. */
function sizeColumns(variants: { label: string }[]): string {
  if (variants.length === 1) return "grid-cols-1";
  if (variants.length === 3) return variants.every((v) => v.label.length <= 8) ? "grid-cols-3" : "grid-cols-1 sm:grid-cols-3";
  return "grid-cols-2";
}

/** Closed by default; the body slides open over ~220ms (grid-rows), the plus turns into a minus. */
function Disclosure({
  title,
  hint,
  meta,
  openWhen = false,
  children,
}: {
  title: string;
  hint?: string;
  meta?: string;
  /** opens it once this turns true (sepette "Düzenle": a section with the line's choices) */
  openWhen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opened by the parent's prop, once
    if (openWhen) setOpen(true);
  }, [openWhen]);
  const id = useId();
  return (
    <div className="border-b border-sand-light">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-[52px] w-full items-center gap-2.5 py-3 text-left"
      >
        <span className="font-sans text-[14.5px] font-semibold text-espresso">{title}</span>
        {hint && <span className="font-sans text-[12px] text-taupe">{hint}</span>}
        <span className="ml-auto flex items-center gap-3">
          {meta && (
            <span className="rounded-full bg-burgundy/[0.07] px-2 py-0.5 font-sans text-[11.5px] font-semibold text-burgundy">
              {meta}
            </span>
          )}
          <span aria-hidden className="relative h-3.5 w-3.5 text-burgundy">
            <span className="absolute left-0 top-1/2 h-[1.5px] w-full -translate-y-1/2 rounded bg-current" />
            <span
              className={`absolute left-1/2 top-0 h-full w-[1.5px] -translate-x-1/2 rounded bg-current transition-transform duration-[220ms] ease-out motion-reduce:transition-none ${
                open ? "scale-y-0" : "scale-y-100"
              }`}
            />
          </span>
        </span>
      </button>
      <div
        id={id}
        role="region"
        aria-label={title}
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-[220ms] ease-out motion-reduce:transition-none ${
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className="overflow-hidden">
          <div className="pb-5 pt-0.5">{children}</div>
        </div>
      </div>
    </div>
  );
}
