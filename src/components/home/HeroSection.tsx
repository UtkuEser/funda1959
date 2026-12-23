"use client";

import Link from "next/link";
import Image, { getImageProps } from "next/image";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { ResolvedHeroSlide } from "@/lib/hero-slides";
import { HeroVisual } from "./HeroVisual";

const AUTOPLAY_MS = 7500;

const pad2 = (n: number) => String(n).padStart(2, "0");

/*
 * 2026-12-22 revize: the visuals are 7:3 and carry their own words (kicker,
 * headline, line) on their left, so the whole composition is shown on every
 * screen — one aspect-[7/3] box, never cropped or stretched — and nothing is
 * written over it. Desktop (lg+): the slide's button sits on the visual just
 * under its printed words (slide.ctaTop), the quiet number + progress rail in
 * the visual's empty left margin. Phones/tablets: buttons and progress under
 * the visual. The crossfade and the autoplay are unchanged.
 *
 * 2026-12-23: the phone visuals (4:5, /public/home/hero/mobil) and the
 * previous / next buttons. The buttons sit where nothing is printed or
 * pictured, measured on every visual:
 * - phones: on the visual, left and right, at its middle (the empty band
 *   between the words and the products);
 * - tablets: at the end of the progress row under the visual;
 * - desktop: a pair under the progress rail, in the visual's empty left margin.
 */

function ArrowRight() {
  return (
    <svg aria-hidden className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function Chevron({ dir }: { dir: "prev" | "next" }) {
  return (
    <svg aria-hidden className="h-[18px] w-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d={dir === "prev" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
    </svg>
  );
}

/** previous / next slide — the same button in each place, styled by `className` */
function NavButton({ dir, onClick, className }: { dir: "prev" | "next"; onClick: () => void; className: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dir === "prev" ? "Önceki slayt" : "Sonraki slayt"}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-burgundy transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-burgundy ${className}`}
    >
      <Chevron dir={dir} />
    </button>
  );
}

/** on the visual (phones): a cream disc that reads on wall, curtain and light alike */
// (a little smaller under 360 px, where the second visual's flowers come close to the left one)
const ON_VISUAL =
  "bg-cream-light/85 shadow-[0_1px_4px_rgba(60,30,30,0.18)] ring-1 ring-burgundy/10 backdrop-blur-[2px] active:bg-cream-light max-[359px]:h-9 max-[359px]:w-9";
/** beside the progress (tablet row, desktop rail): an outlined circle */
const OUTLINED = "border border-burgundy/25 bg-cream-light/60 hover:border-burgundy/45 hover:bg-cream-light";

export function HeroSection({ slides }: { slides: ResolvedHeroSlide[] }) {
  const count = slides.length;
  // phone visuals only when every slide has one: the box keeps one shape across slides
  const mobileArt = slides.length > 0 && slides.every((s) => s.media.src && s.media.mobileSrc);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  // The hidden slides sit in the viewport (opacity 0), so their photos would
  // load with the page and compete with the first one. They start once the
  // first photo or the page has loaded — long before autoplay reaches them.
  const [warm, setWarm] = useState(false);
  const touchX = useRef<number | null>(null);

  const next = useCallback(() => setIndex((i) => (i + 1) % count), [count]);
  const prev = useCallback(() => setIndex((i) => (i - 1 + count) % count), [count]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const done = () => setWarm(true);
    if (document.readyState === "complete") {
      done();
      return;
    }
    window.addEventListener("load", done, { once: true });
    return () => window.removeEventListener("load", done);
  }, []);

  // Autoplay is the active progress segment's fill: when it ends, the next
  // slide starts. Pausing (hover/focus) pauses the fill, so bar and timer
  // can't drift apart. Reduced motion: no fill, no autoplay.
  const autoplay = !reduced && count > 1;
  const fill = (axis: "x" | "y", active: boolean): CSSProperties => {
    if (!active) return { transform: axis === "x" ? "scaleX(0)" : "scaleY(0)" };
    if (!autoplay) return {};
    return {
      animation: `hero-fill-${axis} ${AUTOPLAY_MS}ms linear forwards`,
      animationPlayState: paused ? "paused" : "running",
    };
  };

  const onTouchStart = (e: React.TouchEvent) => {
    touchX.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchX.current == null) return;
    const delta = e.changedTouches[0].clientX - touchX.current;
    if (delta < -44) next();
    else if (delta > 44) prev();
    touchX.current = null;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") prev();
  };

  return (
    <section
      className="relative bg-cream-light pt-[68px] md:pt-[76px]"
      aria-roledescription="carousel"
      aria-label="Funda 1959 öne çıkanlar"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onKeyDown={onKeyDown}
    >
      {/* one H1 per page (SEO): the first visual's printed headline */}
      <h1 className="sr-only">
        Funda 1959 — {slides[0]?.headline.join(" ")}
      </h1>
      <div className="relative mx-auto max-w-[1920px]" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {/* the visual — 7:3 on every screen, shown whole; with phone visuals for all
            three slides: 4:5 below 640 px (its own picture), 7:3 above */}
        <div
          data-hero-photo
          className={`relative w-full overflow-hidden bg-cream-light ${mobileArt ? "aspect-[4/5] sm:aspect-[7/3]" : "aspect-[7/3]"}`}
        >
          {slides.map((slide, i) => {
            const on = i === index;
            return (
              <div
                key={slide.id}
                role="group"
                aria-roledescription="slayt"
                aria-label={`${i + 1} / ${count}`}
                aria-hidden={!on}
                className={`absolute inset-0 transition-opacity duration-[1100ms] ease-out motion-reduce:transition-none ${
                  on ? "opacity-100" : "pointer-events-none opacity-0"
                }`}
              >
                {slide.media.src ? (
                  (i === 0 || on || warm) &&
                  (mobileArt && slide.media.mobileSrc ? (
                    <ArtDirectedImage
                      desktop={slide.media.src}
                      mobile={slide.media.mobileSrc}
                      alt={slide.media.alt}
                      priority={i === 0}
                      onLoad={i === 0 ? () => setWarm(true) : undefined}
                    />
                  ) : (
                    <Image
                      src={slide.media.src}
                      alt={slide.media.alt}
                      fill
                      priority={i === 0}
                      sizes="(min-width: 1920px) 1920px, 100vw"
                      className="object-contain"
                      onLoad={i === 0 ? () => setWarm(true) : undefined}
                    />
                  ))
                ) : (
                  <HeroVisual variant={slide.fallbackVisual} />
                )}
                {/* desktop: the button, just under the words printed on the visual */}
                <div className="absolute left-[12.3%] hidden lg:block" style={{ top: slide.ctaTop }}>
                  <Link
                    href={slide.primary.href}
                    tabIndex={on ? 0 : -1}
                    className="inline-flex items-center gap-2.5 rounded-md bg-burgundy px-5 py-3 font-sans text-[14px] font-medium tracking-wide text-cream-light transition-colors duration-200 hover:bg-chocolate-light xl:gap-3 xl:px-6 xl:py-3.5 xl:text-[15px]"
                  >
                    {slide.primary.label}
                    <ArrowRight />
                  </Link>
                </div>
              </div>
            );
          })}

          {/* phones (with the 4:5 visuals): previous / next on the visual, in the empty band at its middle */}
          {mobileArt && count > 1 && (
            <>
              <NavButton dir="prev" onClick={prev} className={`absolute left-2.5 top-1/2 z-10 -translate-y-1/2 max-[359px]:left-2 sm:hidden ${ON_VISUAL}`} />
              <NavButton dir="next" onClick={next} className={`absolute right-2.5 top-1/2 z-10 -translate-y-1/2 max-[359px]:right-2 sm:hidden ${ON_VISUAL}`} />
            </>
          )}

          {/* Desktop rail — quiet slide number + vertical progress, in the visual's empty left margin */}
          {count > 1 && (
            <div className="absolute inset-y-0 left-[5.2%] z-10 hidden w-10 -translate-x-1/2 flex-col items-center lg:flex">
              <span aria-hidden className="w-px flex-1 bg-burgundy/15" />
              <p className="py-4 text-center tabular-nums" aria-live="polite">
                <span className="sr-only">Slayt </span>
                <span className="block font-serif text-[17px] font-medium text-burgundy">{pad2(index + 1)}</span>
                <span className="mt-0.5 block font-sans text-[11px] tracking-[0.12em] text-burgundy/45">
                  / {pad2(count)}
                </span>
              </p>
              <div className="flex flex-col">
                {slides.map((slide, i) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-label={`${i + 1}. slayt: ${slide.eyebrow}`}
                    aria-current={i === index}
                    className="group flex h-12 w-10 items-center justify-center"
                  >
                    <span className="relative block h-10 w-[2px] overflow-hidden rounded-full bg-burgundy/25 transition-colors group-hover:bg-burgundy/40">
                      <span
                        key={i === index ? `on-${index}` : "off"}
                        className="absolute inset-0 origin-top bg-burgundy"
                        style={fill("y", i === index)}
                        onAnimationEnd={i === index ? next : undefined}
                      />
                    </span>
                  </button>
                ))}
              </div>
              {/* previous / next, side by side under the progress (wider than the rail, centred on it) */}
              <div className="mt-3 flex shrink-0 gap-2">
                <NavButton dir="prev" onClick={prev} className={OUTLINED} />
                <NavButton dir="next" onClick={next} className={OUTLINED} />
              </div>
              <span aria-hidden className="flex-1" />
            </div>
          )}
        </div>

        {/* Phones/tablets: the buttons and the progress, under the visual */}
        <div className="px-5 pb-6 pt-4 sm:px-8 sm:pb-8 sm:pt-6 lg:hidden">
          {/* slides share one grid cell, so nothing moves between slides */}
          <div className="grid">
            {slides.map((slide, i) => {
              const isActive = i === index;
              return (
                <div
                  key={slide.id}
                  aria-hidden={!isActive}
                  // phones: button, then the link under it — the same height on every slide (no
                  // empty space left by a longer slide's wrapped row); from 640 px side by side
                  className={`flex flex-col items-start gap-y-2.5 self-start [grid-area:1/1] sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5 sm:gap-y-3 transition-opacity duration-700 ease-out motion-reduce:transition-none ${
                    isActive ? "opacity-100" : "pointer-events-none opacity-0"
                  }`}
                >
                  <Link
                    href={slide.primary.href}
                    tabIndex={isActive ? 0 : -1}
                    className="inline-flex items-center gap-3 rounded-md bg-burgundy px-5 py-3 font-sans text-[14.5px] font-medium tracking-wide text-cream-light transition-colors duration-200 hover:bg-chocolate-light"
                  >
                    {slide.primary.label}
                    <ArrowRight />
                  </Link>
                  <Link
                    href={slide.secondary.href}
                    tabIndex={isActive ? 0 : -1}
                    className="group inline-flex items-center gap-2 font-sans text-[14.5px] text-burgundy underline decoration-burgundy/35 underline-offset-[5px] transition-colors hover:decoration-burgundy"
                  >
                    {slide.secondary.label}
                    <span className="transition-transform duration-200 group-hover:translate-x-0.5">
                      <ArrowRight />
                    </span>
                  </Link>
                </div>
              );
            })}
          </div>

          {count > 1 && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 sm:mt-5">
              <p className="font-sans text-[12.5px] tabular-nums text-burgundy/55">
                <span className="font-serif text-[16px] font-medium text-burgundy">{pad2(index + 1)}</span> / {pad2(count)}
              </p>
              <div className="flex items-center">
                {slides.map((slide, i) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-label={`${i + 1}. slayt: ${slide.eyebrow}`}
                    aria-current={i === index}
                    className="flex h-11 w-12 items-center px-1"
                  >
                    <span className="relative block h-[2px] w-full overflow-hidden rounded-full bg-burgundy/15">
                      <span
                        key={i === index ? `on-${index}` : "off"}
                        className="absolute inset-0 origin-left bg-burgundy"
                        style={fill("x", i === index)}
                        onAnimationEnd={i === index ? next : undefined}
                      />
                    </span>
                  </button>
                ))}
              </div>
              {/* previous / next at the row's end — on phones they are on the visual instead */}
              <div className={`ml-auto gap-2 ${mobileArt ? "hidden sm:flex" : "flex"}`}>
                <NavButton dir="prev" onClick={prev} className={OUTLINED} />
                <NavButton dir="next" onClick={next} className={OUTLINED} />
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * One slide's picture with its phone visual (art direction, next/image
 * getImageProps): the 7:3 visual from 640 px, the 4:5 one below — each shown
 * whole (object-contain), never cropped or stretched.
 */
function ArtDirectedImage({
  desktop,
  mobile,
  alt,
  priority,
  onLoad,
}: {
  desktop: string;
  mobile: string;
  alt: string;
  priority: boolean;
  onLoad?: () => void;
}) {
  const common = { alt, fill: true, priority };
  const {
    props: { srcSet: desktopSet },
  } = getImageProps({ ...common, src: desktop, sizes: "(min-width: 1920px) 1920px, 100vw" });
  const {
    props: { srcSet: mobileSet, ...rest },
  } = getImageProps({ ...common, src: mobile, sizes: "100vw" });
  return (
    <picture>
      <source media="(min-width: 640px)" srcSet={desktopSet} sizes="(min-width: 1920px) 1920px, 100vw" />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- next/image props (alt included) from getImageProps */}
      <img {...rest} srcSet={mobileSet} className="object-contain" onLoad={onLoad} />
    </picture>
  );
}
