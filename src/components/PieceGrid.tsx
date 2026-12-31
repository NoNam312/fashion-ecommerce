"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Listing } from "@/lib/listings";
import { money } from "@/lib/pricing";
import { useStage } from "@/store/stage";
import { WearButton } from "./WearButton";

/** Fetching the model early means it is usually on the character the moment "Wear" is pressed. */
const warmed = new Set<string>();
function warm(url: string) {
  if (warmed.has(url)) return;
  warmed.add(url);
  fetch(url).catch(() => warmed.delete(url));
}

const range = (sizes: string[]) => (sizes.length > 1 ? `${sizes[0]} to ${sizes.at(-1)}` : sizes[0]);

/** Pieces to open, or to put on the character without leaving the page. */
export function PieceGrid({ pieces }: { pieces: readonly Listing[] }) {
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
    <>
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
              <Link
                href={`/p/${piece.slug}`}
                tabIndex={-1}
                // On a touchscreen the first tap shows the Wear button and the second opens the piece.
                onClick={(event) => {
                  if (piece.modelUrl && live && pointed !== piece.slug) event.preventDefault();
                }}
              >
                <Image
                  src={piece.photo}
                  alt={`${piece.name}, laid flat`}
                  fill
                  sizes="(min-width: 75rem) 24vw, 40vw"
                  quality={90}
                  className="object-contain"
                />
              </Link>
              {piece.modelUrl && live && <WearButton piece={piece} onChange={setMessage} className="pill listing-wear" />}
            </div>
            <h3 className="mt-3 font-medium">
              <Link href={`/p/${piece.slug}`} className="piece-link">
                {piece.name}
              </Link>
            </h3>
            <p className="text-ink-muted">
              {piece.price && <span className="block text-ink">{money(piece.price)}</span>}
              {range(piece.sizes)}
              {!piece.modelUrl && <span className="block">Photos only for now</span>}
            </p>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="sr-only">
        {message}
      </p>
    </>
  );
}
