import type { Metadata } from "next";
import { HeroSection } from "@/components/home/HeroSection";
import { AddressBar } from "@/components/home/AddressBar";
import { resolveHeroSlides } from "@/lib/hero-media";
import { CampaignsSection, loadHomepageCampaigns } from "@/components/home/CampaignsSection";
import { CategoryGrid } from "@/components/home/CategoryGrid";
import { CustomCakeRequestSection } from "@/components/home/CustomCakeRequestSection";
import { BestSellers } from "@/components/home/BestSellers";
import { InstagramContentSection } from "@/components/home/InstagramContentSection";
import { isContactFormOpen } from "@/lib/contact/config";
import { PricesProvider } from "@/lib/pricing/prices-context";
import { CatalogProvider } from "@/lib/catalog/catalog-context";
import { getStorefrontData, visibleListings } from "@/lib/catalog/server";
import { JsonLd } from "@/components/seo/JsonLd";
import { faqPageSchema, organizationSchema, websiteSchema } from "@/lib/schema";
import { FAQ_SECTION_ID, faqAnswerText } from "@/lib/seo/faq";
import { homeFaq } from "@/lib/seo/faq-home";
import { SITE_NAME } from "@/lib/seo/site";

/**
 * The homepage keeps the root layout's description and its share card; its
 * search title also says what the site is for (an online order from an Ankara
 * patisserie), and it adds its canonical and its share address (Next.js
 * replaces the whole openGraph object, so every share field is repeated here).
 */
export const metadata: Metadata = {
  // absolute: the brand is already in it, the layout's " | Funda 1959" template must not repeat it
  title: { absolute: "Funda 1959 | Ankara Pastane – Online Pasta ve Tatlı Siparişi" },
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "tr_TR",
    siteName: SITE_NAME,
    title: "Funda 1959 | Ankara'nın Köklü Cafe & Patisserie",
    description:
      "1959'dan beri Ankara'nın tatlı anlarında. Özel gün pastaları, yaş pastalar ve daha fazlası.",
    url: "/",
  },
};

/**
 * Campaigns, prices (and social content) are read per request — from
 * Supabase when configured — so an admin edit shows up without a rebuild.
 */
export const dynamic = "force-dynamic";

/**
 * Fixed order: hero -> branch -> campaigns -> categories -> custom cake request
 * form -> best sellers -> social videos -> footer (its "SSS" column is the FAQ).
 * (The cake finder stays on /ozel-gun.)
 */
export default async function HomePage() {
  // eslint-disable-next-line react-hooks/purity
  const nowMs = Date.now();
  // independent reads, fetched together rather than one after the other
  const [{ prices, products, hidden, extras }, campaigns] = await Promise.all([getStorefrontData(), loadHomepageCampaigns(new Date(nowMs))]);
  return (
    <>
      <JsonLd data={[organizationSchema(), websiteSchema()]} />
      {/* the footer's "SSS" prints these very questions and answers (lib/seo/faq-home.ts) */}
      <JsonLd data={faqPageSchema(homeFaq(isContactFormOpen()).map((i) => ({ question: i.question, answer: faqAnswerText(i) })), FAQ_SECTION_ID)} />
      <HeroSection slides={resolveHeroSlides()} />
      <AddressBar />
      {/* header "Fırsatlar" target; each card opens its own page (/kampanyalar/<slug>) */}
      <div id="kampanyalar" className="scroll-mt-[68px] md:scroll-mt-[76px] lg:scroll-mt-[125px]">
        <CampaignsSection active={campaigns} nowMs={nowMs} />
      </div>
      <CategoryGrid visible={visibleListings()} />
      <CatalogProvider products={products} hidden={hidden} extras={extras}>
        {/* same gate as the /iletisim form: open on test data, closed on Production */}
        <CustomCakeRequestSection open={isContactFormOpen()} />
        <PricesProvider prices={prices}>
          <BestSellers />
        </PricesProvider>
      </CatalogProvider>
      <InstagramContentSection />
    </>
  );
}
