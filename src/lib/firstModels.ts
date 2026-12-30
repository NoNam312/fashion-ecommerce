import type { Outfit } from "@/store/outfit";
import type { Garment } from "./garments";

/** The model files an outfit needs, undershirts included. */
export const firstModels = (garments: readonly Garment[], outfit: Outfit) =>
  garments
    .filter(({ slot, slug }) => outfit[slot] === slug)
    .flatMap(({ modelUrl, undershirt }) => (undershirt ? [modelUrl, undershirt.modelUrl] : [modelUrl]));
