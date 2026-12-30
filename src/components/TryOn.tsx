"use client";

import { useEffect, useState } from "react";
import type { Listing } from "@/lib/listings";
import { useLight } from "@/store/light";
import { useOutfit } from "@/store/outfit";
import { useStage } from "@/store/stage";
import { LightChoice } from "./LightChoice";
import { WearButton } from "./WearButton";

/** Puts the piece on the character as its page opens, in true colour, and lets the shopper change both. */
export function TryOn({ piece }: { piece: Listing }) {
  const live = useStage((state) => state.live);
  const setLight = useLight((state) => state.setLight);
  const [message, setMessage] = useState("");
  const { slot, slug, modelUrl } = piece;

  useEffect(() => {
    const { outfit, wear } = useOutfit.getState();
    if (modelUrl && outfit[slot] !== slug) wear(slot, slug);
  }, [slot, slug, modelUrl]);

  useEffect(() => {
    setLight("true");
  }, [setLight]);

  if (!modelUrl) return <p className="mt-6">Photos only for now. The character can&apos;t wear this one yet.</p>;
  return (
    // Space is kept while the 3D loads, so nothing below it jumps.
    <div className="product-try" data-ready={live || undefined}>
      <WearButton piece={piece} onChange={setMessage} className="pill" />
      <LightChoice />
      <p className="basis-full text-ink-muted">Styled preview. Check photos and measurements for exact colour and fit.</p>
      <p aria-live="polite" className="sr-only">
        {message}
      </p>
    </div>
  );
}
