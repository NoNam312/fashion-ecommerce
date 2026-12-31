"use client";

import Link from "next/link";
import { useState } from "react";
import { STATES } from "@/lib/address";
import { DELIVERY } from "@/lib/delivery";
import type { Listing } from "@/lib/listings";
import { money } from "@/lib/pricing";
import { useSavedCart } from "@/store/cart";
import { cartTotal, post } from "./CartView";

const FIELDS = [
  ["email", "Email", "email"],
  ["name", "First and last name", "name"],
  ["phone", "Phone", "tel"],
  ["line1", "Street address", "address-line1"],
  ["line2", "Flat or unit (optional)", "address-line2"],
  ["suburb", "Suburb", "address-level2"],
  ["postcode", "Postcode", "postal-code"],
] as const;

export function TestCheckout({ pieces }: { pieces: readonly Listing[] }) {
  const { lines, ready } = useSavedCart();
  // The same for every press of the button on this page, so pressing twice still makes one order.
  const [attempt] = useState(() => (typeof crypto === "undefined" ? "" : crypto.randomUUID()));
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
    <form
      className="mt-8 grid max-w-md gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = Object.fromEntries(new FormData(event.currentTarget));
        setBusy(true);
        setProblem("");
        const answer = await post("/api/checkout/test", { ...form, attempt, lines });
        if ("url" in answer) return location.assign(answer.url);
        setProblem(answer.problem);
        setBusy(false);
      }}
    >
      {FIELDS.map(([name, label, autoComplete]) => (
        <label key={name}>
          {label}
          <input
            name={name}
            type={name === "email" ? "email" : name === "phone" ? "tel" : "text"}
            autoComplete={autoComplete}
            required={name !== "line2"}
            maxLength={120}
            className="field mt-1 w-full"
          />
        </label>
      ))}
      <label>
        State or territory
        <select name="state" required defaultValue="" autoComplete="address-level1" className="field mt-1 w-full">
          <option value="" disabled>
            Choose
          </option>
          {Object.entries(STATES).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-2 text-ink-muted">{DELIVERY}</p>
      <button type="submit" disabled={busy} className="pill">
        {busy ? "Placing the test order" : `Pretend to pay ${money(cartTotal(lines, pieces))}`}
      </button>
      <p role="alert" className="font-medium">
        {problem}
      </p>
    </form>
  );
}
