import { readListingPhoto } from "@/lib/listings";

/** Not found in a normal production build, because supplier photos are not ours to publish. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const photo = await readListingPhoto((await params).slug);
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo), { headers: { "content-type": "image/png", "cache-control": "no-cache" } });
}
