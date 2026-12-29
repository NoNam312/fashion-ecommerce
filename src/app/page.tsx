import type { CSSProperties } from "react";
import { FitRoomStage } from "@/components/FitRoomStage";
import { Listings } from "@/components/Listings";
import { TestOutfitPanel } from "@/components/TestOutfitPanel";
import { BRAND } from "@/lib/brand";
import { TEST_GARMENTS } from "@/lib/garments";
import { readListings } from "@/lib/listings";
import { previewing } from "@/lib/preview";

const words = BRAND.split(" ");

export default async function FitRoomPage() {
  const pieces = await readListings();

  return (
    <main className="fit-room relative overflow-x-clip text-[0.8125rem] leading-snug sm:text-sm">
      <div className="fit-room-track">
        <div className="fit-room-stage">
          <FitRoomStage garments={previewing ? TEST_GARMENTS : []} />
        </div>
      </div>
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
        {previewing && (
          <details className="group absolute right-(--pad) bottom-(--pad) z-30 flex flex-col items-end text-ink">
            <summary className="ml-auto w-fit cursor-pointer list-none text-ink-muted underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink">
              Test clothes
            </summary>
            <div className="absolute right-0 bottom-8 landscape:right-[36svh] max-h-[70svh] w-48 overflow-y-auto bg-backdrop/90 p-3">
              <TestOutfitPanel />
            </div>
          </details>
        )}
      </section>
      {pieces.length > 0 && <Listings pieces={pieces} />}
    </main>
  );
}
