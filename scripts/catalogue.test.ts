import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { clashes, problems, read, type Item } from "./catalogue";

const good: Item = {
  slug: "plain-tee",
  name: "Plain tee",
  slot: "top",
  vibes: ["street"],
  status: "found",
  source: { url: "https://www.aliexpress.com/item/1.html", store: null, checkedOn: "2026-12-29" },
  costCents: 1000,
  shippingCents: null,
  rating: null,
  reviews: null,
  sold: null,
  colours: [],
  sizes: [],
  sizeChartCm: null,
  material: null,
  cleanWhitePhoto: true,
  brandFree: true,
  photos: { main: "references/plain-tee/main.png" },
  notes: "",
};

// The items stay on the owner's computer, so a fresh copy of the project has none to check.
it.skipIf(!existsSync("catalogue/models.json"))("has no mistakes in the stock database", async () => {
  expect((await read()).wrong).toEqual([]);
});

it("catches bad items", () => {
  const wrong = (change: Partial<Item>) => problems({ ...good, ...change }, `${good.slug}.json`);
  expect(wrong({})).toEqual([]);
  expect(wrong({ brandFree: false })).toEqual(["branded items cannot be kept"]);
  expect(wrong({ cleanWhitePhoto: false })).toHaveLength(1);
  expect(wrong({ cleanWhitePhoto: false, status: "test" })).toEqual([]);
  expect(wrong({ costCents: 14.99 })).toHaveLength(1);
  expect(wrong({ slug: "other" })).toHaveLength(1);
  expect(wrong({ vibes: ["goth"] })).toHaveLength(1);
  expect(wrong({ source: { ...good.source, url: `${good.source.url}?spm=1` } })).toHaveLength(1);
  expect(clashes([good, { ...good, slug: "twin" }], {})).toHaveLength(1);
  // Nothing is modelled until the owner has approved it.
  const working = { [good.slug]: { state: "working", note: "" } };
  expect(clashes([good], working)).toHaveLength(1);
  expect(clashes([{ ...good, status: "approved" }], working)).toEqual([]);
  expect(clashes([good], { ghost: { state: "done", note: "" } })).toHaveLength(1);
});
