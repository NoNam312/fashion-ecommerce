"use client";

import { useEffect } from "react";
import { useSavedCart } from "@/store/cart";

/** Empties the cart once its order is made. */
export function FinishCart({ order }: { order: string }) {
  const { ready, finish } = useSavedCart();
  useEffect(() => {
    if (ready) finish(order);
  }, [ready, finish, order]);
  return null;
}
