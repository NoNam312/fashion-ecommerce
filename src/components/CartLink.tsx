"use client";

import Link from "next/link";
import { useSavedCart } from "@/store/cart";

export function CartLink() {
  const count = useSavedCart().lines.reduce((sum, { quantity }) => sum + quantity, 0);
  return (
    <Link href="/cart" className="quiet-link whitespace-nowrap">
      Cart{count > 0 && ` (${count})`}
    </Link>
  );
}
