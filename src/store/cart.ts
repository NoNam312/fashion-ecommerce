import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartLine } from "@/lib/cart";
import { MOST_OF_ONE } from "@/lib/pricing";

type CartStore = {
  lines: CartLine[];
  /** The order that last emptied the cart, so going back to its page does not empty a new one. */
  lastOrder?: string;
  /** Saved lines are read only after the page is live, because the server cannot know them. */
  ready: boolean;
  add: (line: Omit<CartLine, "quantity">) => void;
  setQuantity: (key: string, quantity: number) => void;
  finish: (order: string) => void;
};

export const lineKey = ({ slug, size, colour }: Omit<CartLine, "quantity">) => `${slug}/${size}/${colour}`;

/** What the shopper wants to buy, kept in this browser. It holds no prices: those always come from the server. */
export const useCart = create<CartStore>()(
  persist(
    (set) => ({
      lines: [],
      ready: false,
      add: (line) =>
        set(({ lines }) => {
          const same = lines.some((each) => lineKey(each) === lineKey(line));
          if (!same) return { lines: [...lines, { ...line, quantity: 1 }] };
          return { lines: lines.map((each) => (lineKey(each) === lineKey(line) ? { ...each, quantity: Math.min(each.quantity + 1, MOST_OF_ONE) } : each)) };
        }),
      setQuantity: (key, quantity) =>
        set(({ lines }) => ({ lines: lines.map((each) => (lineKey(each) === key ? { ...each, quantity } : each)).filter((each) => each.quantity > 0) })),
      finish: (order) => set(({ lastOrder }) => (lastOrder === order ? {} : { lines: [], lastOrder: order })),
    }),
    {
      name: "cart",
      version: 1,
      skipHydration: true,
      partialize: ({ lines, lastOrder }) => ({ lines, lastOrder }),
      onRehydrateStorage: () => () => useCart.setState({ ready: true }),
    },
  ),
);

/** Reads the saved cart, and keeps up with other tabs. */
export function useSavedCart() {
  useEffect(() => {
    const read = () => void useCart.persist.rehydrate();
    const changed = (event: StorageEvent) => event.key === "cart" && read();
    if (!useCart.getState().ready) read();
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  return useCart();
}
