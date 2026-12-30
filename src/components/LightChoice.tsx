"use client";

import { useLight, type LightMode } from "@/store/light";

const LIGHTS: { light: LightMode; label: string }[] = [
  { light: "true", label: "True colour" },
  { light: "studio", label: "Studio" },
];

export function LightChoice() {
  const { light, setLight } = useLight();
  return (
    <fieldset className="flex gap-4">
      <legend className="sr-only">Light</legend>
      {LIGHTS.map(({ light: value, label }) => (
        <label key={value} className="light-choice">
          <input type="radio" name="light" className="sr-only" checked={light === value} onChange={() => setLight(value)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
