import { create } from "zustand";

/** `true` shows garments in their real colour. `studio` is darker, with more depth in the folds. */
export type LightMode = "true" | "studio";

type LightStore = { light: LightMode; setLight: (light: LightMode) => void };

/** True colour is the default, so nobody chooses clothes under a flattering light without knowing. */
export const useLight = create<LightStore>((set) => ({
  light: "true",
  setLight: (light) => set({ light }),
}));
