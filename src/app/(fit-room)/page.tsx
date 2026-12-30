import type { CSSProperties } from "react";
import { Listings } from "@/components/Listings";
import { BRAND } from "@/lib/brand";
import { readListings } from "@/lib/listings";

const words = BRAND.split(" ");

export default async function FitRoomPage() {
  const pieces = await readListings();

  return (
    <>
      <section className="opening">
        <h1 className="opening-name font-display">
          <span className="sr-only">{BRAND}</span>
          {words.map((word, w) => (
            <span key={word} aria-hidden className="opening-word block whitespace-nowrap">
              {[...word].map((letter, i) => (
                <span
                  key={i}
                  className="opening-letter inline-block"
                  style={{ "--i": words.slice(0, w).join("").length + i } as CSSProperties}
                >
                  {letter}
                </span>
              ))}
            </span>
          ))}
        </h1>
        <header className="opening-small absolute inset-x-(--pad) top-(--pad) z-20 flex justify-between gap-6 landscape:justify-start landscape:gap-[12vw]">
          <p className="whitespace-nowrap">Y2K streetwear</p>
          <p className="max-w-44 text-balance portrait:text-right">In development. Nothing is for sale yet.</p>
        </header>
        {pieces.length > 0 && (
          <a
            href="#pieces"
            className="absolute right-(--pad) bottom-(--pad) z-30 text-ink-muted underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
          >
            Pick the pieces
          </a>
        )}
      </section>
      {pieces.length > 0 && <Listings pieces={pieces} />}
    </>
  );
}
