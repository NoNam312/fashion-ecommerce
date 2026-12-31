import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { SLOTS, sharesLayer, type Slot } from "@/store/outfit";
import { COLLECTION } from "./garments";
import { previewing } from "./preview";
import { priceOf } from "./pricing";

/** What the page may know about a piece. Supplier links and costs never leave the server. */
export type Listing = {
  slug: string;
  name: string;
  slot: Slot;
  sizes: string[];
  vibes: string[];
  /** Where the main photo is served from. */
  photo: string;
  /** The 3D model, once there is one. Without it the piece is photos only. */
  modelUrl?: string;
  colours: string[];
  /** In cents. Without a price it cannot be bought. */
  price?: number;
};

/** Garment measurements in centimetres, by size, then by part. */
export type SizeChart = Record<string, Record<string, number>>;
export type Photo = { id: string; label: string; src: string };
/** Everything a product page shows. */
export type Product = Listing & { material: string | null; chart: SizeChart | null; photos: Photo[] };

type Item = {
  slug: string;
  name: string;
  slot: Slot;
  sizes: string[];
  vibes?: string[];
  colours?: string[];
  material?: string | null;
  sizeChartCm?: SizeChart | null;
  status: string;
  photos: Record<string, string> & { main: string };
  source?: { url: string };
  costCents?: number | null;
  shippingCents?: number | null;
  /** Set by the owner, to override the markup in pricing.ts. */
  priceCents?: number | null;
  /** AliExpress's own code for a size and colour, such as `{ "M/blue": "14:193;5:361386" }`. Only for ones it cannot match by name. */
  skus?: Record<string, string>;
};

/** Pieces the owner has approved on the board. A preview only: the real shop reads Postgres from Phase 2. */
async function approved(): Promise<Item[]> {
  if (!previewing) return [];
  const folder = join(/* turbopackIgnore: true */ process.cwd(), process.env.LISTINGS_DIR ?? "catalogue");
  const files = await readdir(folder).catch(() => []);
  const items = await Promise.all(
    files
      .filter((file) => file.endsWith(".json") && file !== "models.json")
      .map(async (file) => {
        try {
          return JSON.parse(await readFile(join(folder, file), "utf8")) as Item;
        } catch {
          // The board may be half way through saving it. It is back on the next refresh.
          return undefined;
        }
      }),
  );
  return items.filter((item): item is Item => item?.status === "approved");
}

/** The address changes whenever the file does, so a browser never shows an old copy of a replaced photo. */
async function photoSrc({ slug, photos }: Item, id: string) {
  const file = await stat(join(/* turbopackIgnore: true */ process.cwd(), photos[id]!)).catch(() => undefined);
  return `/api/listing-photo/${slug}?photo=${id}&v=${Math.round(file?.mtimeMs ?? 0)}`;
}

async function toListing(item: Item): Promise<Listing> {
  const { slug, name, slot, sizes, vibes = [] } = item;
  const garment = COLLECTION.find((each) => each.slug === slug);
  const price = priceOf(item);
  return {
    slug,
    name,
    slot,
    sizes,
    vibes,
    colours: item.colours ?? [],
    photo: await photoSrc(item, "main"),
    ...(garment && { modelUrl: garment.modelUrl }),
    ...(price && { price }),
  };
}

/** What we need to buy a piece from the supplier. For the server only: never pass this to a page. */
export async function readSource(slug: string, size: string, colour: string) {
  const item = (await approved()).find((each) => each.slug === slug);
  const productId = /\/item\/(\d+)\.html/.exec(item?.source?.url ?? "")?.[1];
  if (!item || !productId || !item.costCents) return undefined;
  return { productId, sku: item.skus?.[`${size}/${colour}`], costCents: item.costCents, shippingCents: item.shippingCents ?? 0 };
}

/** Pieces the character can wear come first, then from the top of the body down. */
export async function readListings(): Promise<Listing[]> {
  const listings = await Promise.all((await approved()).map(toListing));
  return listings
    .sort(
      (a, b) =>
        Number(!a.modelUrl) - Number(!b.modelUrl) || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot) || a.name.localeCompare(b.name),
    );
}

const PHOTO_ORDER = ["main", "back", "detail", "colour", "worn"];
const kind = (id: string) => PHOTO_ORDER.indexOf(id.split("-")[0]!);

function photoLabel(id: string) {
  if (id === "main") return "laid flat";
  if (id === "back") return "the back";
  if (id === "worn") return "worn";
  return id.startsWith("colour-") ? `in ${id.slice("colour-".length).replaceAll("-", " ")}` : "close up";
}

export async function readProduct(slug: string): Promise<Product | undefined> {
  const item = (await approved()).find((each) => each.slug === slug);
  if (!item) return undefined;
  return {
    ...(await toListing(item)),
    material: item.material ?? null,
    chart: item.sizeChartCm ?? null,
    // Anything else, such as a picture of the whole listing, is for our own records.
    photos: await Promise.all(
      Object.keys(item.photos)
        .filter((id) => kind(id) >= 0)
        .sort((a, b) => kind(a) - kind(b) || a.localeCompare(b))
        .map(async (id) => ({ id, label: photoLabel(id), src: await photoSrc(item, id) })),
    ),
  };
}

/** Pieces that can be worn with this one, closest in vibe first. */
export function goesWith(piece: Listing, all: readonly Listing[]): Listing[] {
  const shared = (other: Listing) => other.vibes.filter((vibe) => piece.vibes.includes(vibe)).length;
  return all
    .filter(({ slot }) => slot !== piece.slot && slot !== sharesLayer(piece.slot))
    .sort((a, b) => shared(b) - shared(a))
    .slice(0, 4);
}

/** One of the supplier's photos. For our own eyes while building: these are never published. */
export async function readListingPhoto(slug: string, id = "main"): Promise<{ data: Buffer; type: string } | undefined> {
  const item = (await approved()).find((each) => each.slug === slug);
  const path = item && kind(id) >= 0 && Object.hasOwn(item.photos, id) ? item.photos[id] : undefined;
  if (!path) return undefined;
  const type = /\.jpe?g$/i.test(path) ? "image/jpeg" : /\.webp$/i.test(path) ? "image/webp" : "image/png";
  const data = await readFile(join(/* turbopackIgnore: true */ process.cwd(), path)).catch(() => undefined);
  return data && { data, type };
}
