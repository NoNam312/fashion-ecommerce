import Image from "next/image";
import type { Photo } from "@/lib/listings";

/** The laid-out photo first and large, then the back, details and worn photos. */
export function ProductPhotos({ name, photos }: { name: string; photos: readonly Photo[] }) {
  return (
    <ul aria-label="Photos" tabIndex={0} className="product-photos">
      {photos.map(({ id, label, src }, i) => (
        <li key={id}>
          <Image
            src={src}
            alt={`${name}, ${label}`}
            fill
            sizes="(min-width: 75rem) 60vw, 90vw"
            quality={90}
            preload={i === 0}
            className="object-contain"
          />
        </li>
      ))}
    </ul>
  );
}
