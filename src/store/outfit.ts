import { create } from "zustand";

export const SLOTS = ["head", "top", "outer", "bottom", "shoes", "accessory"] as const;
export type Slot = (typeof SLOTS)[number];

/** Shirts and hoodies are one layer, so only one of these is ever worn. */
const UPPER: readonly Slot[] = ["top", "outer"];
/** The slot that has to be empty for a piece in this one. */
export const sharesLayer = (slot: Slot) => (UPPER.includes(slot) ? UPPER.find((other) => other !== slot) : undefined);

/** Which garment, by slug, is chosen for each slot. */
export type Outfit = Partial<Record<Slot, string>>;
export type SlotStatus = "loading" | "worn" | "failed";

type OutfitStore = {
  outfit: Outfit;
  /** How far the 3D view has got with each choice. The shop never waits for this. */
  status: Partial<Record<Slot, SlotStatus>>;
  wear: (slot: Slot, slug: string | undefined) => void;
  setStatus: (slot: Slot, status: SlotStatus | undefined) => void;
};

/** The one source of truth for the current fit, read by both the page and the 3D scene. */
export const useOutfit = create<OutfitStore>((set) => ({
  outfit: { outer: "colour-block-windbreaker", bottom: "zip-pocket-baggy-cargos", shoes: "plain-low-sneaker" },
  status: {},
  wear: (slot, slug) =>
    set((state) => {
      const other = slug && sharesLayer(slot);
      return { outfit: { ...state.outfit, ...(other && { [other]: undefined }), [slot]: slug } };
    }),
  setStatus: (slot, status) => set((state) => ({ status: { ...state.status, [slot]: status } })),
}));
