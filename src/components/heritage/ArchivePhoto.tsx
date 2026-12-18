import Image from "next/image";
import type { CSSProperties } from "react";
import type { ArchivePhoto as ArchivePhotoData } from "@/lib/heritage/archive-photos";
import s from "./heritage.module.css";

/**
 * One archive photograph in its natural proportions: no border, no rounding,
 * nothing laid over it. The frame takes the file's aspect ratio, so the
 * image is never cropped at rest; `objectPosition` only centres the motion.
 *
 * `motion`:
 * - "intro"  — revealed by a CSS animation on load (the first photo)
 * - "reveal" — revealed when scrolled into view (HeritageMotion), and on
 *              desktop drifts very slightly with the scroll
 */
export function ArchivePhoto({
  photo,
  numeral,
  sizes,
  motion,
  eager = false,
  className = "",
}: {
  photo: ArchivePhotoData;
  /** I, II, III, IV — shown beside the caption */
  numeral: string;
  sizes: string;
  motion: "intro" | "reveal";
  /** the above-the-fold photo: fetched first, never lazy */
  eager?: boolean;
  className?: string;
}) {
  const style = {
    "--ar": photo.width / photo.height,
    "--focus": photo.objectPosition,
  } as CSSProperties;

  return (
    <figure
      className={`${s.photo} ${motion === "intro" ? s.introPhoto : s.drift} ${className}`}
      style={style}
      data-reveal={motion === "reveal" ? "photo" : undefined}
    >
      <div className={s.frame} style={{ aspectRatio: `${photo.width} / ${photo.height}` }}>
        <div className={s.lens}>
          {photo.src ? (
            <Image
              src={photo.src}
              alt={photo.alt}
              width={photo.width}
              height={photo.height}
              sizes={sizes}
              className={s.img}
              style={{ objectPosition: photo.objectPosition }}
              {...(eager ? { loading: "eager" as const, fetchPriority: "high" as const } : {})}
            />
          ) : (
            <div className={s.placeholder} role="img" aria-label={photo.alt}>
              <span aria-hidden>Arşiv fotoğrafı · {numeral}</span>
            </div>
          )}
        </div>
      </div>
      <figcaption className={s.caption}>
        <span className={s.capNo} aria-hidden>
          {numeral}
        </span>
        <span className={s.capRule} aria-hidden />
        <span>
          {photo.caption}
          {photo.date ? <span className={s.capDate}> · {photo.date}</span> : null}
        </span>
      </figcaption>
    </figure>
  );
}
