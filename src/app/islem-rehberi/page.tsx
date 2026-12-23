import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Container } from "@/components/shared/Container";
import { JsonLd } from "@/components/seo/JsonLd";
import { isOrderIntakeOpen } from "@/lib/orders/engine";
import { MIN_DELIVERY_ORDER_TL } from "@/lib/order-rules";
import { formatTL } from "@/lib/cart-utils";
import { generateBreadcrumbSchema } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "İşlem Rehberi – Online Sipariş Adımları",
  description:
    "Funda 1959'dan online sipariş verirken izleyeceğiniz adımlar: adres veya mağaza seçimi, ürün ve teslimat zamanı, sepet, ödeme ve sipariş takibi.",
  path: "/islem-rehberi",
});

// whether orders are being taken is decided per deployment, as the checkout does
export const dynamic = "force-dynamic";

const link =
  "font-semibold text-burgundy underline decoration-burgundy/35 underline-offset-[3px] transition-colors hover:decoration-burgundy";

function L({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={link}>
      {children}
    </Link>
  );
}

/**
 * İşlem Rehberi — how an online order goes, step by step. Every sentence
 * describes what the screens do today (address / "Mağazadan Teslim", "Bugün
 * Teslim", the cart's delivery time and minimum, the order page's fields, the
 * contracts above the payment, the order code and tracking). It states no
 * lead time, fee, payment provider or return term: those are shown on the
 * screens, or live in the legal texts that are still being supplied.
 */
export default function ProcessGuidePage() {
  const intakeOpen = isOrderIntakeOpen();
  const steps: { title: string; body: ReactNode }[] = [
    {
      title: "Teslimat yöntemini seçin",
      body: (
        <>
          Ana sayfada ilçe ve mahalle bilginizi girerek adresinize uygun ürünleri ve teslimat seçeneklerini görürsünüz.
          Mağazadan teslim almak isterseniz Mağazadan Teslim’i seçip şubenizi belirleyebilirsiniz. Açık adresinizi sipariş
          adımında gireceksiniz.
        </>
      ),
    },
    {
      title: "Ürününüzü seçin",
      body: (
        <>
          <L href="/lezzetlerimiz">Lezzetlerimiz</L> sayfasındaki kategorilere göz atın; ürün adını biliyorsanız{" "}
          <L href="/hizli-siparis">Hızlı Sipariş</L> sayfasını kullanabilirsiniz. Ürün sayfasında boyut veya gramaj
          seçeneğini belirleyin. Bazı ürünlerde Mum Ekle, Kutlama Kartı ve Ürün Notu gibi isteğe bağlı seçenekler bulunur;
          seçimleriniz ürünle birlikte sepete eklenir.
        </>
      ),
    },
    {
      title: "Teslimat gününü ve saatini görün",
      body: (
        <>
          Adresinizi ya da mağazanızı seçtiğinizde ürün sayfasında teslimat günü ve saatleri gösterilir. Ürün listelerindeki
          Bugün Teslim seçeneği, bugün teslim edilebilen ürünleri gösterir; uygunluk stok durumuna ve teslimat saatlerine
          göre değişir. Sepetinizde birden fazla ürün varsa gönderim zamanı, sepetteki en geç seçime göre belirlenir.
        </>
      ),
    },
    {
      title: "Sepetinizi kontrol edin",
      body: (
        <>
          <L href="/sepet">Sepetinizde</L> ürünleri, seçimlerinizi ve teslimat zamanlarını kontrol edip düzenleyebilirsiniz.
          Adrese teslim siparişlerinde minimum sipariş tutarı {formatTL(MIN_DELIVERY_ORDER_TL)} olup teslimat ücreti bu
          tutara dahil değildir; mağazadan teslimde bu koşul aranmaz. Teslimat ücreti adresinizin bulunduğu bölgeye göre
          belirlenir ve sipariş tamamlanmadan önce gösterilir.
        </>
      ),
    },
    {
      title: "Bilgilerinizi girin",
      body: (
        <>
          Siparişinizi üye olarak ya da giriş yapmadan verebilirsiniz. Sipariş sayfasında ad soyad, telefon ve e-posta
          bilgilerinizi; adrese teslimde açık adresinizi girersiniz. Üyeler kayıtlı bilgilerini tek dokunuşla doldurabilir.
          İsterseniz sipariş notu ekleyebilirsiniz.
        </>
      ),
    },
    {
      title: "Ödemeyi tamamlayın",
      body: (
        <>
          Ödeme adımında kredi veya banka kartıyla online ödeme yapılır. Siparişi tamamlamadan önce Ön Bilgilendirme Formu
          ve Mesafeli Satış Sözleşmesi, ödeme alanındaki bağlantılardan okunabilir. Funda Puan ile ilgili ayrıntılar için{" "}
          <L href="/kampanyalar/funda-puan">Funda Puan</L> sayfasına bakabilirsiniz.
        </>
      ),
    },
    {
      title: "Siparişinizi takip edin",
      body: (
        <>
          Siparişiniz alındığında ekranda Sipariş Kodunuz gösterilir; kodu not almanızı öneririz.{" "}
          <L href="/siparis-takip">Sipariş Takibi</L> sayfasında bu kodla siparişinizin durumunu sorgulayabilirsiniz.
          Üyeler siparişlerini Hesabım bölümünde de görüntüleyebilir.
        </>
      ),
    },
  ];

  return (
    <Container className="pt-24 pb-20 md:pt-28 md:pb-24">
      <JsonLd
        data={generateBreadcrumbSchema([
          { name: "Ana Sayfa", path: "/" },
          { name: "İşlem Rehberi", path: "/islem-rehberi" },
        ])}
      />
      <div className="mx-auto max-w-[760px]">
        <nav aria-label="Sayfa yolu" className="font-sans text-[12.5px] text-taupe">
          <Link href="/" className="transition-colors hover:text-burgundy">
            Ana Sayfa
          </Link>
          <span aria-hidden className="mx-1.5">/</span>
          <span>İşlem Rehberi</span>
        </nav>
        <h1 className="mt-5 font-serif text-[30px] font-semibold leading-[1.12] text-burgundy md:text-[38px]">İşlem Rehberi</h1>
        <p className="mt-3 font-sans text-[15px] leading-relaxed text-warm-brown">
          Funda 1959&apos;dan online sipariş vermek için izleyeceğiniz adımlar aşağıdadır. Ekranlardaki seçenekler adresinize
          ve seçtiğiniz ürünlere göre değişebilir.
        </p>

        {!intakeOpen && (
          <p
            role="status"
            className="mt-5 rounded-md border border-burgundy/15 bg-burgundy/[0.03] px-4 py-3 font-sans text-[13.5px] leading-relaxed text-warm-brown"
          >
            Online sipariş alımı çok yakında başlıyor. Siparişleriniz için <L href="/subeler">mağazalarımızı</L> arayabilirsiniz.
          </p>
        )}

        <ol className="mt-9 space-y-8">
          {steps.map((step, i) => (
            <li key={step.title}>
              <p className="font-sans text-[12px] font-semibold tracking-[0.14em] text-burgundy/50">
                {String(i + 1).padStart(2, "0")}
              </p>
              <h2 className="mt-1 font-serif text-[21px] font-semibold leading-snug text-burgundy md:text-[23px]">{step.title}</h2>
              <p className="mt-2 font-sans text-[14.5px] leading-[1.7] text-warm-brown">{step.body}</p>
            </li>
          ))}
        </ol>

        <section aria-labelledby="guide-more" className="mt-12 border-t border-sand-light pt-8">
          <h2 id="guide-more" className="font-serif text-[21px] font-semibold leading-snug text-burgundy md:text-[23px]">
            Teslimat, iptal ve iade
          </h2>
          <p className="mt-2 font-sans text-[14.5px] leading-[1.7] text-warm-brown">
            Teslimat, iptal ve iade koşulları için <L href="/yasal/teslimat-iptal-iade">Teslimat, İptal ve İade</L> sayfasına
            bakabilirsiniz. Kişisel verilerinize ilişkin bilgilendirme <L href="/yasal/kvkk-ve-gizlilik">KVKK ve Gizlilik</L>{" "}
            sayfasındadır.
          </p>
          <h2 className="mt-8 font-serif text-[21px] font-semibold leading-snug text-burgundy md:text-[23px]">Yardım</h2>
          <p className="mt-2 font-sans text-[14.5px] leading-[1.7] text-warm-brown">
            Şube bilgileri için <L href="/subeler">Şubelerimiz</L>, genel sorularınız için <L href="/iletisim">İletişim</L>{" "}
            sayfasını kullanabilirsiniz. Sık sorulan sorulara ana sayfanın alt bölümündeki{" "}
            <L href="/#sikca-sorulan-sorular">SSS</L> alanından ulaşabilirsiniz.
          </p>
        </section>
      </div>
    </Container>
  );
}
