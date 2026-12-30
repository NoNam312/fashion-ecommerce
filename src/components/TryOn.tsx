"use client";

import { useEffect, useState } from "react";
import type { Listing } from "@/lib/listings";
import { useLight, type LightMode } from "@/store/light";
import { useOutfit } from "@/store/outfit";
import { useStage } from "@/store/stage";
import { WearButton } from "./WearButton";

const LIGHTS: { light: LightMode; label: string }[] = [
  { light: "true", label: "True colour" },
  { light: "studio", label: "Studio" },
];

/** Puts the piece on the character as its page opens, in true colour, and lets the shopper change both. */
export function TryOn({ piece }: { piece: Listing }) {
  const live = useStage((state) => state.live);
  const { light, setLight } = useLight();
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
      <fieldset className="flex gap-4">
        <legend className="sr-only">Light</legend>
        {LIGHTS.map(({ light: value, label }) => (
          <label key={value} className="light-choice">
            <input type="radio" name="light" className="sr-only" checked={light === value} onChange={() => setLight(value)} />
            {label}
          </label>
        ))}
      </fieldset>
      <p className="basis-full text-ink-muted">Styled preview. Check photos and measurements for exact colour and fit.</p>
      <p aria-live="polite" className="sr-only">
        {message}
      </p>
    </div>
  );
}
