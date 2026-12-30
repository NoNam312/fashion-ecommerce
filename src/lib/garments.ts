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

/** The pieces the character can wear: every approved listing that has its own 3D model, still to be checked against a sample. */
export const COLLECTION: readonly Garment[] = [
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
    slug: "double-knee-jorts",
    name: "Double-knee jorts",
    slot: "bottom",
    modelUrl: "/models/test/double-knee-jorts.glb",
    // They end on the shin, so the calves stay.
    hides: ["hips", "thighs"],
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
    slug: "chunky-buckle-shoe",
    name: "Chunky buckle shoe",
    slot: "shoes",
    modelUrl: "/models/test/chunky-buckle-shoe.glb",
    hides: ["feet"],
  },
];

/**
 * The first two models, never offered on the site. The sleeve is the undershirt of every hoodie, and the tops are draped
 * over the jeans, so both are still built and checked.
 */
export const BEHIND_THE_SCENES: readonly Garment[] = [
  TRIBAL_LONG_SLEEVE,
  {
    slug: "faded-baggy-jeans",
    name: "Faded baggy jeans",
    slot: "bottom",
    modelUrl: "/models/test/faded-baggy-jeans.glb",
    hides: ["hips", "thighs", "calves"],
  },
];
