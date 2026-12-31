"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { CartLine } from "@/lib/cart";
import { DELIVERY } from "@/lib/delivery";
import type { Listing } from "@/lib/listings";
import { money, MOST_OF_ONE } from "@/lib/pricing";
import { lineKey, useSavedCart } from "@/store/cart";

/** Sends something to our own server and gives back where to go next, or what went wrong. */
export async function post(url: string, body: unknown): Promise<{ url: string } | { problem: string }> {
  try {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await response.json()) as { url: string } | { problem: string };
  } catch {
    return { problem: "Something went wrong and nothing was charged. Try again." };
  }
}

export const cartTotal = (lines: readonly CartLine[], pieces: readonly Listing[]) =>
  lines.reduce((sum, { slug, quantity }) => sum + quantity * (pieces.find((each) => each.slug === slug)?.price ?? 0), 0);

export function CartView({ pieces }: { pieces: readonly Listing[] }) {
  const { lines, ready, setQuantity } = useSavedCart();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  if (!ready) return null;
  if (lines.length === 0) {
    return (
      <p className="mt-8">
        Your cart is empty.{" "}
        <Link href="/#pieces" className="quiet-link">
          Pick the pieces
        </Link>
      </p>
    );
  }

  return (
    <div className="max-w-xl">
      <ul aria-label="In your cart" className="mt-8">
        {lines.map((line) => {
          const piece = pieces.find(({ slug }) => slug === line.slug);
          const key = lineKey(line);
          const what = piece?.name ?? "This piece";
          return (
            <li key={key} className="cart-line">
              <div className="relative aspect-square w-20 sm:w-28">
                {piece && <Image src={piece.photo} alt="" fill sizes="7rem" className="object-contain" />}
              </div>
              <div>
                {piece ? (
                  <Link href={`/p/${piece.slug}`} className="piece-link font-medium">
                    {piece.name}
                  </Link>
                ) : (
                  <p className="font-medium">This piece is no longer for sale.</p>
                )}
                <p className="text-ink-muted">{[line.size, line.colour].filter(Boolean).join(", ")}</p>
                <div className="mt-2 flex items-center gap-4">
                  {piece && (
                    <select
                      aria-label={`How many: ${what}`}
                      className="field w-16 py-1"
                      value={line.quantity}
                      onChange={(event) => setQuantity(key, Number(event.target.value))}
                    >
                      {Array.from({ length: MOST_OF_ONE }, (_, i) => (
                        <option key={i}>{i + 1}</option>
                      ))}
                    </select>
                  )}
                  <button type="button" aria-label={`Remove: ${what}`} className="quiet-link cursor-pointer" onClick={() => setQuantity(key, 0)}>
                    Remove
                  </button>
                </div>
              </div>
              <p className="tabular-nums">{piece?.price && money(piece.price * line.quantity)}</p>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 flex justify-between text-lg">
        <span>Total</span>
        <strong className="font-medium tabular-nums">{money(cartTotal(lines, pieces))}</strong>
      </p>
      <p className="mt-3 text-ink-muted">Delivery is included. {DELIVERY}</p>
      <button
        type="button"
        disabled={busy}
        className="pill mt-6 w-full"
        onClick={async () => {
          setBusy(true);
          setProblem("");
          const answer = await post("/api/checkout", { lines });
          if ("url" in answer) return location.assign(answer.url);
          setProblem(answer.problem);
          setBusy(false);
        }}
      >
        {busy ? "Opening checkout" : "Test checkout"}
      </button>
      <p className="mt-3 text-ink-muted">Test only. No money is taken and nothing is sent.</p>
      <p role="alert" className="mt-3 font-medium">
        {problem}
      </p>
    </div>
  );
}
