import type { Region } from "@/fitroom/skeleton";
import type { Slot } from "@/store/outfit";

export type Garment = {
  slug: string;
  name: string;
  slot: Slot;
  modelUrl: string;
  /** Body parts to hide while this is worn, so skin never pokes through. */
  hides: readonly Region[];
};

/**
 * Garments for checking the swap. Not products: the page only offers them in development and in browser tests.
 * The tee and shorts are plain shapes (`pnpm models:test`). The long sleeve and jeans follow real listings
 * (`pnpm models:drape`) but still need a sample to check against. Remove once real garments exist (Phase 0, Part 7).
 */
export const TEST_GARMENTS: readonly Garment[] = [
  {
    slug: "test-tee",
    name: "Test tee",
    slot: "top",
    modelUrl: "/models/test/test-tee.glb",
    hides: ["torso", "upper_arms"],
  },
  {
    slug: "tribal-long-sleeve",
    name: "Tribal long sleeve",
    slot: "top",
    modelUrl: "/models/test/tribal-long-sleeve.glb",
    hides: ["torso", "upper_arms", "forearms"],
  },
  {
    slug: "faded-baggy-jeans",
    name: "Faded baggy jeans",
    slot: "bottom",
    modelUrl: "/models/test/faded-baggy-jeans.glb",
    hides: ["hips", "thighs", "calves"],
  },
  {
    slug: "test-shorts",
    name: "Test shorts",
    slot: "bottom",
    modelUrl: "/models/test/test-shorts.glb",
    hides: ["hips", "thighs"],
  },
];
