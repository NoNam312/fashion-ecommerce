import { create } from "zustand";

export const SLOTS = ["head", "top", "outer", "bottom", "shoes", "accessory"] as const;
export type Slot = (typeof SLOTS)[number];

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
  outfit: { top: "tribal-long-sleeve", bottom: "faded-baggy-jeans" },
  status: {},
  wear: (slot, slug) => set((state) => ({ outfit: { ...state.outfit, [slot]: slug } })),
  setStatus: (slot, status) => set((state) => ({ status: { ...state.status, [slot]: status } })),
}));
