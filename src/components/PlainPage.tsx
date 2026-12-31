import Link from "next/link";
import { BRAND } from "@/lib/brand";

/** For pages with a job to do, such as checkout. No character, so nothing gets in the way. */
export function PlainPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-5 pb-24 text-sm leading-snug">
      <nav aria-label="Main" className="pt-8 pb-12">
        <Link href="/" className="font-display text-2xl leading-none">
          {BRAND}
        </Link>
      </nav>
      <h1 className="product-title font-display">{title}</h1>
      {children}
    </main>
  );
}
