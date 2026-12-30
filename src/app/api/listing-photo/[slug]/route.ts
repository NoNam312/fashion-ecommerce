import { readListingPhoto } from "@/lib/listings";

/** Not found in a normal production build, because supplier photos are not ours to publish. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const photo = await readListingPhoto((await params).slug, new URL(request.url).searchParams.get("photo") ?? undefined);
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo.data), { headers: { "content-type": photo.type, "cache-control": "no-cache" } });
}
