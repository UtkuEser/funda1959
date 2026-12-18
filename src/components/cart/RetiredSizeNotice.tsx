/**
 * A cart line with a size no longer sold (1.5 kg, 2026-12-18): the order
 * waits until the customer chooses another gram amount themselves — the
 * line is never changed for them.
 */
export function RetiredSizeNotice({ className = "" }: { className?: string }) {
  return (
    <p className={`rounded-md border border-sand bg-cream px-3.5 py-2.5 font-sans text-[12.5px] leading-relaxed text-warm-brown ${className}`}>
      Sepetinizdeki bir ürünün seçtiğiniz gramajı artık sunulmuyor. Siparişi tamamlamak için ürün sayfasından yeni bir gramaj seçin ve eski satırı kaldırın.
    </p>
  );
}
