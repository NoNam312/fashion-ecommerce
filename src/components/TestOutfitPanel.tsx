"use client";

import { TEST_GARMENTS } from "@/lib/garments";
import { useLight, type LightMode } from "@/store/light";
import { useOutfit, type Slot } from "@/store/outfit";

const GROUPS: { slot: Slot; label: string }[] = [
  { slot: "top", label: "Top" },
  { slot: "outer", label: "Outer" },
  { slot: "bottom", label: "Bottom" },
  { slot: "shoes", label: "Shoes" },
];

const LIGHTS: { light: LightMode; label: string }[] = [
  { light: "true", label: "True colour" },
  { light: "studio", label: "Studio" },
];

const PILL =
  "cursor-pointer rounded-full border border-ink px-3 py-1.5 has-checked:bg-ink has-checked:text-backdrop has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink";

/** Switches the test garments. Development and browser tests only; Phase 1 builds the real trays. */
export function TestOutfitPanel() {
  const { outfit, status, wear } = useOutfit();
  const { light, setLight } = useLight();

  const message = GROUPS.map(({ slot, label }) => {
    const name = TEST_GARMENTS.find((garment) => garment.slug === outfit[slot])?.name;
    if (!name) return `${label}: nothing on.`;
    if (status[slot] === "failed") return `${label}: couldn't load ${name}. Pick another, or try again.`;
    return status[slot] === "worn" ? `${label}: wearing ${name}.` : `${label}: loading ${name}.`;
  }).join(" ");

  return (
    <section aria-label="Test clothes" className="flex flex-col gap-3 text-sm">
      <p className="text-ink-muted">Test shapes for checking the swap. Not products.</p>
      {GROUPS.map(({ slot, label }) => (
        <fieldset key={slot} className="flex flex-wrap gap-2">
          <legend className="mb-1.5 font-bold">{label}</legend>
          {[...TEST_GARMENTS.filter((garment) => garment.slot === slot), { slug: undefined, name: "None" }].map(
            ({ slug, name }) => (
              <label key={name} className={PILL}>
                <input
                  type="radio"
                  name={slot}
                  className="sr-only"
                  checked={outfit[slot] === slug}
                  onChange={() => wear(slot, slug)}
                />
                {name.replace(/^Test (.)/, (_, first: string) => first.toUpperCase())}
              </label>
            ),
          )}
        </fieldset>
      ))}
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1.5 font-bold">Light</legend>
        {LIGHTS.map(({ light: value, label }) => (
          <label key={value} className={PILL}>
            <input type="radio" name="light" className="sr-only" checked={light === value} onChange={() => setLight(value)} />
            {label}
          </label>
        ))}
      </fieldset>
      <p role="status" className="sr-only">
        {message}
      </p>
      {GROUPS.some(({ slot }) => status[slot] === "failed") && <p aria-hidden>{message}</p>}
    </section>
  );
}
