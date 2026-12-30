import type { Region } from "@/fitroom/skeleton";
import type { Slot } from "@/store/outfit";

export type Garment = {
  slug: string;
  name: string;
  slot: Slot;
  modelUrl: string;
  /** Body parts to hide while this is worn, so skin never pokes through. */
  hides: readonly Region[];
  /** The sleeves end above the elbow. The arms stay, but get slimmer where the sleeves hide them, so they never poke through. */
  shortSleeves?: boolean;
  /**
   * Outer layers that are closed at the front: how far from the neck a top underneath still shows, in metres.
   * The rest of the top is not drawn down to the outer hem, so it can never poke through.
   */
  closed?: number;
  /** Hoodies: the shape that peeks out at the neck and hem, drawn as a plain white tee. Not a piece the shopper chose. */
  undershirt?: Garment;
};

const TRIBAL_LONG_SLEEVE: Garment = {
  slug: "tribal-long-sleeve",
  name: "Tribal long sleeve",
  slot: "top",
  modelUrl: "/models/test/tribal-long-sleeve.glb",
  hides: ["torso", "upper_arms", "forearms"],
};

/**
 * Garments for checking the swap. Not products: the page only offers them in development and in browser tests.
 * The tee and shorts are plain shapes (`pnpm models:test`). The rest follow real listings
 * (`pnpm models:drape`, `pnpm models:shoes`) but still need a sample to check against. Remove once real garments exist (Phase 0, Part 7).
 */
export const TEST_GARMENTS: readonly Garment[] = [
  {
    slug: "test-tee",
    name: "Test tee",
    slot: "top",
    modelUrl: "/models/test/test-tee.glb",
    hides: ["torso", "upper_arms"],
  },
  TRIBAL_LONG_SLEEVE,
  {
    slug: "suede-star-tee",
    name: "Suede star tee",
    slot: "top",
    modelUrl: "/models/test/suede-star-tee.glb",
    hides: ["torso"],
    shortSleeves: true,
  },
  {
    slug: "flame-panel-tee",
    name: "Flame panel tee",
    slot: "top",
    modelUrl: "/models/test/flame-panel-tee.glb",
    hides: ["torso"],
    shortSleeves: true,
  },
  {
    slug: "faded-zip-hoodie",
    name: "Faded zip hoodie",
    slot: "outer",
    modelUrl: "/models/test/faded-zip-hoodie.glb",
    // The neck is open, so the chest stays unless the undershirt hides it.
    hides: ["upper_arms", "forearms"],
    closed: 0.1,
    undershirt: TRIBAL_LONG_SLEEVE,
  },
  {
    slug: "ripped-faded-zip-hoodie",
    name: "Ripped faded zip hoodie",
    slot: "outer",
    modelUrl: "/models/test/ripped-faded-zip-hoodie.glb",
    hides: ["upper_arms", "forearms"],
    closed: 0.1,
    undershirt: TRIBAL_LONG_SLEEVE,
  },
  {
    slug: "colour-block-windbreaker",
    name: "Colour-block windbreaker",
    slot: "outer",
    modelUrl: "/models/test/colour-block-windbreaker.glb",
    hides: ["upper_arms", "forearms"],
    closed: 0.1,
    undershirt: TRIBAL_LONG_SLEEVE,
  },
  {
    slug: "faded-baggy-jeans",
    name: "Faded baggy jeans",
    slot: "bottom",
    modelUrl: "/models/test/faded-baggy-jeans.glb",
    hides: ["hips", "thighs", "calves"],
  },
  {
    slug: "vintage-wash-baggy-jeans",
    name: "Vintage wash baggy jeans",
    slot: "bottom",
    modelUrl: "/models/test/vintage-wash-baggy-jeans.glb",
    hides: ["hips", "thighs", "calves"],
  },
  {
    slug: "ripped-double-knee-jeans",
    name: "Ripped double-knee jeans",
    slot: "bottom",
    modelUrl: "/models/test/ripped-double-knee-jeans.glb",
    hides: ["hips", "thighs", "calves"],
  },
  {
    slug: "zip-pocket-baggy-cargos",
    name: "Zip-pocket baggy cargos",
    slot: "bottom",
    modelUrl: "/models/test/zip-pocket-baggy-cargos.glb",
    hides: ["hips", "thighs", "calves"],
  },
  {
    slug: "ripped-camo-cargos",
    name: "Ripped camo cargos",
    slot: "bottom",
    modelUrl: "/models/test/ripped-camo-cargos.glb",
    hides: ["hips", "thighs", "calves"],
  },
  {
    slug: "plain-low-sneaker",
    name: "Plain low sneaker",
    slot: "shoes",
    modelUrl: "/models/test/plain-low-sneaker.glb",
    hides: ["feet"],
  },
  {
    slug: "washed-chunky-derby",
    name: "Washed chunky derby",
    slot: "shoes",
    modelUrl: "/models/test/washed-chunky-derby.glb",
    hides: ["feet"],
  },
  {
    slug: "test-shorts",
    name: "Test shorts",
    slot: "bottom",
    modelUrl: "/models/test/test-shorts.glb",
    hides: ["hips", "thighs"],
  },
];
