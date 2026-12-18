import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ARCHIVE_PHOTOS } from "@/lib/heritage/archive-photos";
import { ArchivePhoto } from "./ArchivePhoto";
import { HeritageMotion } from "./HeritageMotion";
import s from "./heritage.module.css";

/**
 * "1959'dan Bugüne" — the family history, set as an editorial story in five
 * parts. All text is server-rendered HTML; the motion only enhances it.
 * The copy is the family's own text, unabridged: only line breaks and
 * typographic emphasis (years, the names of the pastry shops) are added.
 */

/** stagger offset for elements that come into view together */
const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** the name of a pastry shop or restaurant — set in italic, suffix in roman */
function Name({ children }: { children: ReactNode }) {
  return <span className={s.name}>{children}</span>;
}

/** a year inside a sentence */
function Yr({ children }: { children: ReactNode }) {
  return <span className={s.yr}>{children}</span>;
}

/** a year opening its paragraph */
function RunIn({ children }: { children: ReactNode }) {
  return <span className={s.runIn}>{children}</span>;
}

/** a large year, set digit by digit so it can rise into view (decorative: the text names the year) */
function Year({ value, className }: { value: string; className: string }) {
  return (
    <span className={className} aria-hidden data-reveal="digits">
      {Array.from(value).map((digit, i) => (
        <span key={i} className={s.digitMask}>
          <span className={s.digit} style={{ "--i": i } as CSSProperties}>
            {digit}
          </span>
        </span>
      ))}
    </span>
  );
}

/** chapter running head: number, hairline, time and place */
function Folio({ no, children, tone = "paper" }: { no: string; children: ReactNode; tone?: "paper" | "night" }) {
  return (
    <div className={`${s.folio} ${tone === "night" ? s.folioNight : ""}`} data-reveal="up">
      <span className={s.folioNo} aria-hidden>
        {no}
      </span>
      <span className={s.folioRule} aria-hidden />
      <p className={s.folioMeta}>{children}</p>
    </div>
  );
}

/** the "|" of the source text, as a hairline */
function Sep() {
  return (
    <>
      <span className={s.sep} aria-hidden />
      <span className={s.srOnly}>, </span>
    </>
  );
}

function Heading({ id, children, className = "" }: { id: string; children: ReactNode; className?: string }) {
  return (
    <h2 id={id} className={`${s.h2} ${s.mask} ${className}`} data-reveal="mask">
      <span className={s.mi}>{children}</span>
    </h2>
  );
}

export function HeritageStory() {
  const { opening, craft, founding, family } = ARCHIVE_PHOTOS;

  return (
    <div className={s.root} data-heritage>
      <HeritageMotion />

      {/* ───────────── 1 · Açılış ve kökler ───────────── */}
      <section className={s.opening} aria-labelledby="hikaye-baslik">
        <div className={`${s.wrap} ${s.openingGrid}`}>
          <header className={s.openingIntro}>
            <p className={`${s.eyebrow} ${s.intro}`} style={d(0)}>
              Funda 1959 · Tarihçe
            </p>
            <h1 id="hikaye-baslik" className={s.h1}>
              <span className={s.line}>
                <span className={s.lineInner} style={d(120)}>
                  1959’dan
                </span>
              </span>
              <span className={s.line}>
                <span className={s.lineInner} style={d(230)}>
                  Bugüne
                </span>
              </span>
            </h1>
            <p className={`${s.subtitle} ${s.intro}`} style={d(420)}>
              <span>Bir ailenin hikâyesi,</span> <span>Ankara’nın lezzet geleneği.</span>
            </p>
            <p className={`${s.lede} ${s.intro}`} style={d(520)}>
              Çamlıhemşin’den Moskova’ya, Yalta’dan Ankara’ya uzanan bir yolculuk… Kuşaklar boyunca aktarılan
              ustalığın, emeğin ve aynı tutkuyla sürdürülen bir aile geleneğinin hikâyesi.
            </p>
          </header>

          <div className={s.openingMedia}>
            <div className={s.sticky}>
              <ArchivePhoto
                photo={opening}
                numeral="I"
                motion="intro"
                eager
                className={s.openingFigure}
                sizes="(min-width: 1024px) 560px, (min-width: 640px) 520px, calc(100vw - 40px)"
              />
            </div>
          </div>

          <article className={s.chapterOne} aria-labelledby="bolum-kokler">
            <Folio no="01">
              1800’lü yıllar
              <Sep />
              Çamlıhemşin – Moskova
            </Folio>
            <Heading id="bolum-kokler" className={s.h2Compact}>
              Hikâyenin başladığı yer
            </Heading>
            <div className={s.prose}>
              <p className={s.dropcap} data-reveal="up">
                Hikâyemiz, 1800’lü yıllarda Rize’nin Çamlıhemşin ilçesinde başlıyor. Bölgenin zorlu coğrafi koşulları
                ve sınırlı geçim imkânları, birçok aileyi yeni bir hayat kurmak üzere farklı ülkelere yönlendiriyordu.
              </p>
              <p data-reveal="up">
                Abdülhamit Tarakçı ve oğlu Hurşit Tarakçı da bu yolculuğa çıkanlar arasındaydı. Moskova’ya yerleşerek
                fırıncılığa başladılar ve bugün hâlâ devam eden aile mesleğinin temellerini attılar.
              </p>
              <p data-reveal="up">
                Yıllar içerisinde edindikleri tecrübeyi memleketlerine taşıdılar. Hurşit Tarakçı’nın babasından
                devraldığı meslek, sonraki kuşakların hayatına da yön verecekti.
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* ───────────── 2 · Fırıncılıktan pastacılığa ───────────── */}
      <section className={s.craft} aria-labelledby="bolum-pastacilik">
        <div className={`${s.wrap} ${s.grid}`}>
          <div className={s.full}>
            <Folio no="02">Moskova – Yalta – Samsun</Folio>
          </div>
          <Heading id="bolum-pastacilik" className={s.craftHead}>
            Fırıncılıktan <span className={s.accent}>pastacılığa</span>
          </Heading>
          <ArchivePhoto
            photo={craft}
            numeral="II"
            motion="reveal"
            className={s.craftFigure}
            sizes="(min-width: 1024px) 55vw, calc(100vw - 40px)"
          />
          <div className={`${s.prose} ${s.craftText}`}>
            <p data-reveal="up">
              Ailenin fırıncılıkla başlayan yolculuğu, İsmail ve Yunus Tarakçı kardeşlerle devam etti. Ardından Tevfik
              ve Mehmet Ali Tarakçı’nın da katılmasıyla aile mesleği yeni bir döneme girdi.
            </p>
            <p data-reveal="up" style={d(90)}>
              Moskova’dan ayrılarak Karadeniz kıyısındaki Yalta’ya yerleşen Tarakçı kardeşler, burada fırıncılıktan
              pastacılığa geçiş yaparak <Name>Vatan Pastanesi</Name>’ni açtılar. Gördükleri ilgi üzerine ikinci
              işletmeleri olan <Name>Dilber Pastanesi</Name>’ni de hizmete sundular.
            </p>
            <p data-reveal="up">
              Rus İhtilali’nin ardından değişen koşullar, aileyi Türkiye’ye dönmeye yöneltti. İsmail Tarakçı, büyük
              zorlukların ardından Samsun’a yerleşerek <Name>Ulus Pastanesi</Name>’ni açtı. Daha sonra kardeşi Mehmet
              Ali Tarakçı bu işletmeyi devraldı.
            </p>
            <p data-reveal="up" style={d(90)}>
              Mehmet Ali ve Tevfik Tarakçı kardeşler, pastacılık alanındaki çalışmalarını sürdürürken Tevfik Tarakçı
              kendi yolunu çizerek <Name>Sümer Pastanesi</Name>’ni kurdu.
            </p>
          </div>
        </div>
      </section>

      {/* ───────────── 3 · Ankara’da yeni bir dönem — 1948 … 1959 ───────────── */}
      <section aria-labelledby="bolum-ankara">
        <div className={`${s.wrap} ${s.grid} ${s.prelude}`}>
          <div className={s.full}>
            <Folio no="03">
              1948 – 1959
              <Sep />
              Ankara
            </Folio>
          </div>
          <Heading id="bolum-ankara" className={s.preludeHead}>
            Ankara’da yeni bir dönem
          </Heading>
          <div className={`${s.prose} ${s.preludeFirst}`}>
            <p data-reveal="up">
              Dedelerinden, babalarından ve amcalarından öğrendikleri mesleği sürdüren üçüncü kuşak temsilcileri Besim
              ve İbrahim Tarakçı, Ankara’ya gelerek <Name>Kartal Pastanesi</Name>’ni açtılar. Ardından{" "}
              <Name>Musuri Lokantası</Name> ile ticari hayatlarına devam ettiler.
            </p>
          </div>
          <Year value="1948" className={s.year1948} />
          <div className={`${s.prose} ${s.preludeSecond}`}>
            <p data-reveal="up" style={d(160)}>
              1948 yılında İbrahim Tarakçı, Ankara’da <Name>Meram Pastanesi</Name>’ni kurdu. Kardeşi Bülent Tarakçı
              ile birlikte uzun yıllar pastacılık alanında çalışarak aileden gelen birikimi geliştirdiler.
            </p>
          </div>
        </div>

        <div className={s.night}>
          <span className={s.veil} aria-hidden />
          <div className={`${s.wrap} ${s.grid}`}>
            <Year value="1959" className={s.year1959} />
            <p className={s.statement} data-reveal="up" style={d(520)}>
              1959 yılında ise bugün bildiğimiz Funda’nın hikâyesi başladı.
            </p>
            <span className={s.nightRule} aria-hidden data-reveal="rule" style={d(300)} />
            <ArchivePhoto
              photo={founding}
              numeral="III"
              motion="reveal"
              className={s.foundingFigure}
              sizes="(min-width: 1024px) 55vw, calc(100vw - 40px)"
            />
            <div className={`${s.prose} ${s.proseNight} ${s.foundingText}`}>
              <p data-reveal="up">
                Bülent Tarakçı, kardeşi Günhan Tarakçı, Hüseyin ve Bekir Kutlu ile birlikte Ankara’nın Akay semtinde
                ilk <Name>Funda Pastanesi</Name>’ni açtı.
              </p>
              <p data-reveal="up" style={d(90)}>
                Akay’da kapılarını açan Funda, zaman içerisinde Ankara’nın pastacılık kültürünün bir parçası hâline
                geldi. Kutlamalara, aile buluşmalarına ve günlük hayatın küçük mutluluklarına eşlik etti.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ───────────── 4 · Büyüyen bir aile ───────────── */}
      <section className={s.family} aria-labelledby="bolum-aile">
        <div className={`${s.wrap} ${s.grid}`}>
          <div className={s.full}>
            <Folio no="04">1959’dan günümüze</Folio>
          </div>
          <Heading id="bolum-aile" className={s.familyHead}>
            Büyüyen bir <span className={s.accent}>aile</span>
          </Heading>
          <ArchivePhoto
            photo={family}
            numeral="IV"
            motion="reveal"
            className={s.familyFigure}
            sizes="(min-width: 1024px) 72vw, calc(100vw - 40px)"
          />
          <p className={s.lead} data-reveal="up">
            Akay’da başlayan Funda yolculuğu, Çankaya ve Gaziosmanpaşa şubelerinin açılmasıyla büyüdü.
          </p>
          <div className={`${s.prose} ${s.columns}`}>
            <p data-reveal="up">
              <RunIn>1984</RunIn> yılında Bülent Tarakçı’nın vefatının ardından çocukları aile geleneğini sürdürdü.
              İlerleyen yıllarda AŞTİ’de açılan yeni şube ile Funda daha geniş bir kitleye ulaştı.
            </p>
            <p data-reveal="up" style={d(90)}>
              Değişen yaşam alışkanlıklarına ve misafirlerinin beklentilerine uyum sağlayan Funda, Gaziosmanpaşa
              şubesini yenileyerek geleneksel pastacılık anlayışını modern bir mekân deneyimiyle buluşturdu.
            </p>
            <p data-reveal="up" style={d(180)}>
              <RunIn>2010</RunIn> yılında Çayyolu Yaşamkent, <Yr>2018</Yr> yılında Ümitköy Galleria, <Yr>2019</Yr>{" "}
              yılında Angora ve <Yr>2020</Yr> yılında Panora AVM şubeleriyle büyümesini sürdürdü.
            </p>
            <p data-reveal="up">
              <RunIn>2024</RunIn> yılında Emine Tarakçı ve ailesi, Gaziosmanpaşa ve Panora şubelerini devralarak
              Funda’nın köklü geleneğini devam ettirdi.
            </p>
            <p data-reveal="up" style={d(90)}>
              <RunIn>2025</RunIn> yılında İncek TONA Residence şubesinin açılmasıyla bu hikâyeye yeni bir sayfa daha
              eklendi.
            </p>
          </div>
        </div>
      </section>

      {/* ───────────── 5 · Bugün ve yarın ───────────── */}
      <section className={s.coda} aria-labelledby="bolum-bugun">
        <div className={`${s.wrap} ${s.grid}`}>
          <Heading id="bolum-bugun" className={s.codaHead}>
            Bugün ve <span className={s.accent}>Yarın</span>
          </Heading>
          <div className={s.letter}>
            <div className={s.prose}>
              <p data-reveal="up">
                Bugün Gaziosmanpaşa, Panora ve İncek TONA şubelerimizde, kuşaklar boyunca bize aktarılan pastacılık
                kültürünü yaşatmaya devam ediyoruz.
              </p>
              <p data-reveal="up" style={d(90)}>
                Geçmişten gelen tariflerimizi koruyor, yeni lezzetler keşfediyor ve her gün aynı özenle üretiyoruz.
              </p>
              <p data-reveal="up">
                Bir doğum günü pastasında, sevdiklerinizle paylaştığınız bir kutu çikolatada ya da kahvenize eşlik eden
                küçük bir kurabiyede, ailemizden bize kalan bu birikimin izleri var.
              </p>
              <p data-reveal="up" style={d(90)}>
                Moskova’da küçük bir fırında başlayan hikâyemiz, bugün Ankara’da sizlerle devam ediyor.
              </p>
            </div>
            <p className={s.closing} data-reveal="up">
              Nice güzel anıları birlikte paylaşmak dileğiyle.
            </p>
            <div className={s.signature} data-reveal="up" style={d(200)}>
              <Image
                src="/logo/funda_logo_transparent.png"
                alt="Funda 1959"
                width={1885}
                height={640}
                sizes="200px"
                className={s.signatureImg}
                style={{ height: "auto" }}
              />
            </div>
            <div className={s.codaFoot} data-reveal="up">
              <Link href="/subeler" className={s.discover}>
                Şubelerimizi Keşfedin
                <span className={s.arrow} aria-hidden>
                  →
                </span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
