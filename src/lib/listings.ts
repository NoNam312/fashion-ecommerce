import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { SLOTS, type Slot } from "@/store/outfit";
import { TEST_GARMENTS } from "./garments";
import { previewing } from "./preview";

/** What the page may know about a piece. Supplier links and costs never leave the server. */
export type Listing = {
  slug: string;
  name: string;
  slot: Slot;
  sizes: string[];
  /** The 3D model, once there is one. Without it the piece is photos only. */
  modelUrl?: string;
};

type Item = { slug: string; name: string; slot: Slot; sizes: string[]; status: string; photos: { main: string } };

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

/** Pieces the character can wear come first, then from the top of the body down. */
export async function readListings(): Promise<Listing[]> {
  const items = await approved();
  return items
    .map(({ slug, name, slot, sizes }) => {
      const garment = TEST_GARMENTS.find((each) => each.slug === slug);
      return { slug, name, slot, sizes, ...(garment && { modelUrl: garment.modelUrl }) };
    })
    .sort(
      (a, b) =>
        Number(!a.modelUrl) - Number(!b.modelUrl) || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot) || a.name.localeCompare(b.name),
    );
}

/** The supplier's main photo. For our own eyes while building: these are never published. */
export async function readListingPhoto(slug: string): Promise<Buffer | undefined> {
  const item = (await approved()).find((each) => each.slug === slug);
  if (!item) return undefined;
  return readFile(join(/* turbopackIgnore: true */ process.cwd(), item.photos.main)).catch(() => undefined);
}
