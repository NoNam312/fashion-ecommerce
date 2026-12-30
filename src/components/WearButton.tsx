"use client";

import type { Listing } from "@/lib/listings";
import { useOutfit } from "@/store/outfit";

type Props = { piece: Listing; onChange: (message: string) => void; className: string };

export function WearButton({ piece, onChange, className }: Props) {
  const { outfit, status, wear } = useOutfit();
  const chosen = outfit[piece.slot] === piece.slug;
  const state = chosen ? status[piece.slot] : undefined;
  const label = state === "worn" ? "Take off" : state === "failed" ? "Try again" : chosen ? "Putting on" : "Wear";

  return (
    <button
      type="button"
      aria-label={`${label}: ${piece.name}`}
      data-worn={chosen || undefined}
      className={className}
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
