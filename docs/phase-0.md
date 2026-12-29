# Phase 0: Proof

**Exit test:** swapping works mid-animation with no visible clipping, and we know the hours per garment.

One part at a time. Each part is checked, committed and pushed before the next starts.

| Part | Build | Done when | Needs from the owner |
|---|---|---|---|
| **1. Setup** ✅ | Next.js, strict TypeScript, Tailwind, lint, unit and browser tests | All commands pass and the page loads on desktop and phone widths | – |
| **2. Stage** ✅ | Canvas loaded client-side only, neutral lights, a stand-in figure built in code on the final skeleton, still image when WebGL is missing | The figure renders, and the page still works with WebGL off | Agree the bone names (`skeleton.md`) before Part 6 |
| **3. Life** ✅ | Base idle and cursor gaze in one per-frame update, reduced motion, pause when hidden | The figure is never frozen, and gaze is clamped and smooth | – |
| **4. Swapping** | Outfit store, garment load, rebind by bone name, cache and dispose | Test garments swap mid-animation without a gap | – |
| **5. Model checks** | `pnpm models:optimise` and `pnpm models:check` | A model that breaks a budget or bone name fails the check | – |
| **6. Real avatar** | Realistic body modelled and rigged in Blender replaces the stand-in. The biker helmet already exists in code (`helmet.ts`) in all three finishes; refine or remodel it to match | It passes `models:check` with idle and gaze working | Who models it (design chosen: `concepts/character.html`) |
| **7. Real garments** | 2 tops and 1 bottom from real listings, hours recorded in `garment-log.md` | The phase exit test passes | Chosen listings, samples, who makes them |

Parts 2 to 5 are code and use stand-in shapes, which are for development only and must never appear as products. Parts 6 and 7 cannot be finished in code alone, so start their decisions early.
