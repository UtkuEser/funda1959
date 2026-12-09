import { BrandLogo } from "@/components/shared/BrandLogo";
import { QR_MENU_PATH } from "@/lib/qr-menu/rules";

/** The QR menu's whole-page message: nothing to show yet, or the read failed. */
export function QrMenuMessage({ unavailable }: { unavailable: boolean }) {
  return (
    <main className="flex min-h-[100svh] flex-col items-center justify-center px-6 text-center">
      <BrandLogo height={48} priority className="h-11" />
      <h1 className="mt-8 font-serif text-[30px] font-semibold text-burgundy">
        {unavailable ? "Menü şu an açılamadı" : "Menü hazırlanıyor"}
      </h1>
      <p className="mt-2 max-w-xs text-[16px] leading-relaxed text-mocha">
        {unavailable ? "Lütfen birkaç saniye sonra sayfayı yenileyin." : "Lütfen daha sonra tekrar bakın."}
      </p>
      {unavailable && (
        <a
          href={QR_MENU_PATH}
          className="mt-6 rounded-full border border-burgundy px-5 py-2.5 text-[14px] font-medium text-burgundy active:bg-cream"
        >
          Yenile
        </a>
      )}
    </main>
  );
}

/** A thin gold rule with a small diamond in the middle. */
export function QrOrnament({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`flex items-center justify-center gap-2.5 text-gold ${className}`}>
      <span className="h-px w-10 bg-gradient-to-r from-transparent to-gold/70" />
      <span className="h-1.5 w-1.5 rotate-45 border border-gold/80" />
      <span className="h-px w-10 bg-gradient-to-l from-transparent to-gold/70" />
    </div>
  );
}
