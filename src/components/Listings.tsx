"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { Listing } from "@/lib/listings";
import { useOutfit } from "@/store/outfit";
import { useStage } from "@/store/stage";

/** Fetching the model early means it is usually on the character the moment "Wear" is pressed. */
const warmed = new Set<string>();
function warm(url: string) {
  if (warmed.has(url)) return;
  warmed.add(url);
  fetch(url).catch(() => warmed.delete(url));
}

function WearButton({ piece, onChange }: { piece: Listing; onChange: (message: string) => void }) {
  const { outfit, status, wear } = useOutfit();
  const chosen = outfit[piece.slot] === piece.slug;
  const state = chosen ? status[piece.slot] : undefined;
  const label = state === "worn" ? "Take off" : state === "failed" ? "Try again" : chosen ? "Putting on" : "Wear";

  return (
    <button
      type="button"
      aria-label={`${label}: ${piece.name}`}
      data-worn={chosen || undefined}
      className="listing-wear"
      onClick={() => {
        if (state === "failed") {
          // Choosing the same piece again only counts as a change if it was put down first.
          wear(piece.slot, undefined);
          setTimeout(() => wear(piece.slot, piece.slug));
          return;
        }
        wear(piece.slot, chosen ? undefined : piece.slug);
        onChange(chosen ? `Took off ${piece.name}.` : `The character is putting on ${piece.name}.`);
      }}
    >
      {label}
    </button>
  );
}

const range = (sizes: string[]) => (sizes.length > 1 ? `${sizes[0]} to ${sizes.at(-1)}` : sizes[0]);

/** The pieces, beside the character. It stays on screen while they scroll, so every change is seen at once. */
export function Listings({ pieces }: { pieces: readonly Listing[] }) {
  const live = useStage((state) => state.live);
  const [message, setMessage] = useState("");
  // The piece whose button shows. This follows real pointers, because touchscreen laptops can tell CSS they have no mouse.
  const [pointed, setPointed] = useState<string>();

  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (!(event.target as Element).closest(".listing-card")) setPointed(undefined);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);

  const point = (piece: Listing) => {
    setPointed(piece.slug);
    if (piece.modelUrl && live) warm(piece.modelUrl);
  };

  return (
    <section aria-labelledby="pieces" className="listing">
      {/* On phones the character stands in this space at the top, and the pieces slide away under it. */}
      <div aria-hidden className="listing-stand" />
      <div className="listing-body">
        <h2 id="pieces" className="listing-title font-display">
          The pieces
        </h2>
        <p className="mt-3 max-w-sm text-ink-muted">
          Point at a piece, or tap it, to put it on the character and see it with the rest of the fit. Preview only, nothing is for sale yet.
        </p>
        <ul className="listing-grid">
          {pieces.map((piece) => (
            <li
              key={piece.slug}
              className="listing-card"
              data-pointed={pointed === piece.slug || undefined}
              // A finger only passing by to scroll doesn't count. A tap does, and arrives as a click.
              onPointerEnter={(event) => event.pointerType !== "touch" && point(piece)}
              onPointerLeave={(event) => event.pointerType !== "touch" && setPointed(undefined)}
              onClick={() => point(piece)}
            >
              <div className="listing-photo">
                <Image
                  src={`/api/listing-photo/${piece.slug}`}
                  alt={`${piece.name}, laid flat`}
                  fill
                  // The optimiser keeps its copy for hours, so a replaced photo would not show.
                  unoptimized
                  className="object-contain"
                />
                {piece.modelUrl && live && <WearButton piece={piece} onChange={setMessage} />}
              </div>
              <h3 className="mt-3 font-medium">{piece.name}</h3>
              <p className="text-ink-muted">
                {range(piece.sizes)}
                {!piece.modelUrl && <span className="block">Photos only for now</span>}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-16 max-w-sm text-ink-muted">Styled preview. Check photos and measurements for exact colour and fit.</p>
        <p aria-live="polite" className="sr-only">
          {message}
        </p>
      </div>
    </section>
  );
}
