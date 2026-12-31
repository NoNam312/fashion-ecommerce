type Costs = { priceCents?: number | null; costCents?: number | null; shippingCents?: number | null };

/** The owner's rule, set on 2026-12-31. */
const MARKUP_PERCENT = 20;

/**
 * What the shopper pays, delivered: our cost and shipping plus the markup, then up to the next whole dollar ending in 5 or 9.
 * It only ever rounds up, so the markup is never less. A price the owner set for one piece comes first.
 */
export function priceOf({ priceCents, costCents, shippingCents }: Costs): number | undefined {
  if (priceCents) return priceCents;
  if (!costCents) return undefined;
  let dollars = Math.ceil(((costCents + (shippingCents ?? 0)) * (100 + MARKUP_PERCENT)) / 10_000);
  while (dollars % 10 !== 5 && dollars % 10 !== 9) dollars += 1;
  return dollars * 100;
}

export const MOST_OF_ONE = 5;

const whole = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" });
export const money = (cents: number) => (cents % 100 ? exact : whole).format(cents / 100);
