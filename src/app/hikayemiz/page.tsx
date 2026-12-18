import type { Metadata } from "next";
import { HeritageStory } from "@/components/heritage/HeritageStory";
import { ARCHIVE_PHOTOS } from "@/lib/heritage/archive-photos";
import { generateBreadcrumbSchema, organizationReference } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo/metadata";
import { absoluteUrl } from "@/lib/seo/site";
import { JsonLd } from "@/components/seo/JsonLd";

const TITLE = "1959'dan Bugüne";
const DESCRIPTION =
  "Çamlıhemşin'den Moskova'ya, Yalta'dan Ankara'ya uzanan bir aile yolculuğu: 1959'da Akay'da açılan ilk Funda Pastanesi'nden bugüne Funda 1959'un hikâyesi.";

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/hikayemiz",
  type: "article",
});

/** AboutPage, about the same organization the homepage describes (lib/schema.ts) */
function aboutPageSchema() {
  const opening = ARCHIVE_PHOTOS.opening;
  return {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: TITLE,
    url: absoluteUrl("/hikayemiz"),
    description: DESCRIPTION,
    inLanguage: "tr-TR",
    ...(opening.src ? { primaryImageOfPage: { "@type": "ImageObject", url: absoluteUrl(opening.src) } } : {}),
    breadcrumb: generateBreadcrumbSchema([
      { name: "Ana Sayfa", path: "/" },
      { name: TITLE, path: "/hikayemiz" },
    ]),
    about: organizationReference({
      foundingDate: "1959",
      foundingLocation: {
        "@type": "Place",
        name: "Akay, Ankara",
        address: { "@type": "PostalAddress", addressLocality: "Ankara", addressCountry: "TR" },
      },
      founder: ["Bülent Tarakçı", "Günhan Tarakçı", "Hüseyin Kutlu", "Bekir Kutlu"].map((name) => ({
        "@type": "Person",
        name,
      })),
    }),
  };
}

export default function HikayemizPage() {
  return (
    <>
      <JsonLd data={aboutPageSchema()} />
      <HeritageStory />
    </>
  );
}
