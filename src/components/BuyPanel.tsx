"use client";

import Link from "next/link";
import { useState } from "react";
import type { Listing, SizeChart } from "@/lib/listings";
import { useCart } from "@/store/cart";
import { SizeGuide } from "./SizeGuide";

/** Size, colour and "Add to cart". When there is only one choice, it is already made. */
export function BuyPanel({ piece, chart }: { piece: Listing; chart: SizeChart | null }) {
  const { slug, name, sizes, colours, price } = piece;
  const [size, setSize] = useState(sizes.length === 1 ? sizes[0] : undefined);
  const [colour, setColour] = useState(colours.length > 1 ? undefined : (colours[0] ?? ""));
  const [message, setMessage] = useState<{ text: string; added?: boolean }>();
  const add = useCart((state) => state.add);

  return (
    <>
      {colours.length > 1 && (
        <fieldset className="mt-10 flex flex-wrap gap-2">
          <legend className="mb-3 font-medium">Colour</legend>
          {colours.map((each) => (
            <label key={each} className="size-choice first-letter:uppercase">
              <input
                type="radio"
                name="colour"
                className="sr-only"
                checked={colour === each}
                onChange={() => {
                  setColour(each);
                  setMessage(undefined);
                }}
              />
              {each}
            </label>
          ))}
        </fieldset>
      )}
      <SizeGuide
        sizes={sizes}
        chart={chart}
        size={size}
        onSize={(each) => {
          setSize(each);
          setMessage(undefined);
        }}
      >
        {price && (
          <button
            type="button"
            className="pill mt-6 w-full"
            onClick={() => {
              if (colour === undefined) return setMessage({ text: "Choose a colour first." });
              if (!size) return setMessage({ text: "Choose a size first." });
              add({ slug, size, colour });
              setMessage({ text: `Added ${name}, ${[size, colour].filter(Boolean).join(", ")}.`, added: true });
            }}
          >
            Add to cart
          </button>
        )}
        <p aria-live="polite" className="mt-3 min-h-5">
          {message?.text}{" "}
          {message?.added && (
            <Link href="/cart" className="quiet-link">
              View cart
            </Link>
          )}
        </p>
      </SizeGuide>
    </>
  );
}
