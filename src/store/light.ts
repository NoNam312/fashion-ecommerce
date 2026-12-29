import { create } from "zustand";

/** `true` shows garments in their real colour. `studio` is darker, with more depth in the folds. */
export type LightMode = "true" | "studio";

type LightStore = { light: LightMode; setLight: (light: LightMode) => void };

/** The owner chose studio for the fit room. Product pages must still start in true colour (Phase 2). */
export const useLight = create<LightStore>((set) => ({
  light: "studio",
  setLight: (light) => set({ light }),
}));
