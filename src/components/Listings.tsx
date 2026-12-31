import type { Listing } from "@/lib/listings";
import { CartLink } from "./CartLink";
import { LightChoice } from "./LightChoice";
import { PieceGrid } from "./PieceGrid";

/** The pieces, beside the character. It stays on screen while they scroll, so every change is seen at once. */
export function Listings({ pieces }: { pieces: readonly Listing[] }) {
  return (
    <section aria-labelledby="pieces" className="listing">
      {/* On phones the character stands in this space at the top, and the pieces slide away under it. */}
      <div aria-hidden className="listing-stand" />
      <div className="listing-body">
        <div className="flex items-baseline justify-between gap-6">
          <h2 id="pieces" className="listing-title font-display">
            The pieces
          </h2>
          <CartLink />
        </div>
        <p className="mt-3 max-w-sm text-ink-muted">
          Point at a piece, or tap it, to put it on the character and see it with the rest of the fit. Preview only, nothing is for sale yet.
        </p>
        <div className="listing-light">
          <LightChoice />
        </div>
        <PieceGrid pieces={pieces} />
        <p className="mt-16 max-w-sm text-ink-muted">Styled preview. Check photos and measurements for exact colour and fit.</p>
      </div>
    </section>
  );
}
