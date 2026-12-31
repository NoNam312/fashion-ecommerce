import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BuyPanel } from "@/components/BuyPanel";
import { CartLink } from "@/components/CartLink";
import { PieceGrid } from "@/components/PieceGrid";
import { ProductPhotos } from "@/components/ProductPhotos";
import { TryOn } from "@/components/TryOn";
import { BRAND } from "@/lib/brand";
import { DELIVERY } from "@/lib/delivery";
import { goesWith, readListings, readProduct } from "@/lib/listings";
import { money } from "@/lib/pricing";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const piece = await readProduct((await params).slug);
  return piece ? { title: `${piece.name} | ${BRAND}` } : {};
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const [piece, all] = await Promise.all([readProduct(slug), readListings()]);
  if (!piece) notFound();
  const rest = goesWith(piece, all);

  return (
    <article className="listing product">
      <div aria-hidden className="listing-stand" />
      <div className="product-body">
        <nav aria-label="Main" className="product-nav">
          <Link href="/" className="font-display text-2xl leading-none">
            {BRAND}
          </Link>
          <Link href="/#pieces" className="quiet-link">
            All pieces
          </Link>
          <CartLink />
        </nav>
        <div className="product-columns">
          <ProductPhotos name={piece.name} photos={piece.photos} />
          <div className="product-info">
            <h1 className="product-title font-display">{piece.name}</h1>
            {piece.price && <p className="mt-4 text-lg">{money(piece.price)}</p>}
            <p className="mt-1 text-ink-muted">
              {!piece.price && "Price to be set. "}Preview only, nothing is for sale yet.
            </p>
            <TryOn key={slug} piece={piece} />
            <BuyPanel key={`${slug}-buy`} piece={piece} chart={piece.chart} />
            <dl className="product-facts">
              <dt>Fabric</dt>
              <dd>{piece.material ?? "To be confirmed"}</dd>
              {piece.colours.length > 0 && (
                <>
                  <dt>{piece.colours.length > 1 ? "Colours" : "Colour"}</dt>
                  <dd className="first-letter:uppercase">{piece.colours.join(", ")}</dd>
                </>
              )}
              <dt>Delivery</dt>
              <dd>{DELIVERY}</dd>
            </dl>
          </div>
        </div>
        {rest.length > 0 && (
          <section aria-labelledby="goes-with" className="mt-24">
            <h2 id="goes-with" className="product-title font-display">
              Finish the fit
            </h2>
            <PieceGrid pieces={rest} />
          </section>
        )}
      </div>
    </article>
  );
}
