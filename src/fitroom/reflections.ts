import { CompressedCubeTexture, CubeTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, type CompressedTextureMipmap } from "three";

/** Sharpest first. Rougher surfaces use the smaller ones. */
const SIZES = [256, 128, 64, 32, 16, 8];
const SIDES = 6;
const ONE = 0x3c00;

/** Holds the place of the real ones. Materials are prepared for these sizes, so they must match. Never drawn itself. */
export function blankReflections() {
  return Object.assign(new CubeTexture(), { isPMREMTexture: true, mipmaps: SIZES.map((size) => ({ width: size, height: size })) });
}

/** The photo studio that shiny surfaces reflect, drawn ahead of time from studio.ts by `pnpm reflections`. */
export async function loadReflections() {
  const file = await fetch(new URL("./reflections.bin", import.meta.url));
  if (!file.ok || !file.body) throw new Error("Could not load the reflections");
  const bytes = new Uint8Array(await new Response(file.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const points = bytes.length / 2;

  const sides = Array.from({ length: SIDES }, () => ({ width: SIZES[0]!, height: SIZES[0]!, mipmaps: [] as CompressedTextureMipmap[] }));
  let from = 0;
  for (const size of SIZES) {
    for (const { mipmaps } of sides) {
      const data = new Uint16Array(size * size * 4);
      for (let i = 0; i < data.length; i += 4, from++) {
        // Half-size numbers, with all the high bytes stored before the low ones. It is all white light.
        data[i] = data[i + 1] = data[i + 2] = (bytes[from]! << 8) | bytes[points + from]!;
        data[i + 3] = ONE;
      }
      mipmaps.push({ data, width: size, height: size });
    }
  }
  if (from !== points) throw new Error("The reflections are not the expected size");

  const texture = new CompressedCubeTexture(sides as never, RGBAFormat as never, HalfFloatType);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.isPMREMTexture = true;
  texture.needsUpdate = true;
  return { texture, dispose: () => texture.dispose() };
}
