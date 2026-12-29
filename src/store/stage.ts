import { create } from "zustand";

/** Whether the 3D character is on screen, so the page only offers "Wear" when it can work. */
export const useStage = create<{ live: boolean; setLive: (live: boolean) => void }>((set) => ({
  live: false,
  setLive: (live) => set({ live }),
}));
