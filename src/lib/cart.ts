import type { OrderItem } from "./db/schema";
import { readListings } from "./listings";
import { MOST_OF_ONE } from "./pricing";

/** One row of the cart, as the browser sends it. It carries no price: those are only ever worked out here. */
export type CartLine = { slug: string; size: string; colour: string; quantity: number };
const MOST_LINES = 20;

/** Checks every row against what we sell now, and prices it. */
export async function priceCart(lines: unknown): Promise<{ items: OrderItem[]; totalCents: number } | { problem: string }> {
  if (!Array.isArray(lines) || lines.length === 0) return { problem: "Your cart is empty." };
  if (lines.length > MOST_LINES) return { problem: `One order can hold ${MOST_LINES} different pieces.` };
  const pieces = await readListings();
  const items: OrderItem[] = [];
  for (const line of lines as Partial<CartLine>[]) {
    const piece = pieces.find(({ slug }) => slug === line?.slug);
    const { size, colour, quantity } = line ?? {};
    if (!piece?.price) return { problem: "Something in your cart is no longer for sale. Remove it to carry on." };
    if (!size || !piece.sizes.includes(size)) return { problem: `Choose a size for ${piece.name}.` };
    if (piece.colours.length ? !colour || !piece.colours.includes(colour) : colour) return { problem: `Choose a colour for ${piece.name}.` };
    if (!Number.isInteger(quantity) || quantity! < 1 || quantity! > MOST_OF_ONE) return { problem: `Choose 1 to ${MOST_OF_ONE} of ${piece.name}.` };
    items.push({ slug: piece.slug, name: piece.name, size, colour: colour ?? "", quantity: quantity!, priceCents: piece.price });
  }
  return { items, totalCents: items.reduce((sum, { priceCents, quantity }) => sum + priceCents * quantity, 0) };
}
