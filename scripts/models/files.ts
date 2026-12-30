import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { BEHIND_THE_SCENES, COLLECTION } from "../../src/lib/garments.ts";

export const MODELS = "public/models";

/** Every garment model the site can load, and every GLB that is lying about. */
export async function modelFiles(): Promise<{ files: string[]; missing: string[] }> {
  const files = (await readdir(MODELS, { recursive: true })).filter((name) => name.endsWith(".glb")).map((name) => join(MODELS, name).replaceAll("\\", "/")).sort();
  const missing = [...COLLECTION, ...BEHIND_THE_SCENES].map(({ modelUrl }) => `public${modelUrl}`).filter((path) => !files.includes(path));
  return { files, missing };
}
