import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CartView } from "@/components/CartView";
import { BRAND } from "@/lib/brand";
import { readListings } from "@/lib/listings";
import { previewing } from "@/lib/preview";

export const metadata: Metadata = { title: `Cart | ${BRAND}` };

export default async function CartPage() {
  if (!previewing) notFound();
  return (
    <section className="listing product cart">
      <div className="product-body">
        <nav aria-label="Main" className="product-nav">
          <Link href="/" className="font-display text-2xl leading-none">
            {BRAND}
          </Link>
          <Link href="/#pieces" className="quiet-link">
            All pieces
          </Link>
        </nav>
        <h1 className="product-title font-display">Cart</h1>
        <CartView pieces={await readListings()} />
      </div>
    </section>
  );
}
