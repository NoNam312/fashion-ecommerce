# Phase 0: Proof

**Exit test:** swapping works mid-animation with no visible clipping, and we know the hours per garment.

One part at a time. Each part is checked, committed and pushed before the next starts.

| Part | Build | Done when | Needs from the owner |
|---|---|---|---|
| **1. Setup** ✅ | Next.js, strict TypeScript, Tailwind, lint, unit and browser tests | All commands pass and the page loads on desktop and phone widths | – |
| **2. Stage** ✅ | Canvas loaded client-side only, neutral lights, a stand-in figure built in code on the final skeleton, still image when WebGL is missing | The figure renders, and the page still works with WebGL off | Agree the bone names (`skeleton.md`) before Part 6 |
| **3. Life** ✅ | Base idle and cursor gaze in one per-frame update, reduced motion, pause when hidden | The figure is never frozen, and gaze is clamped and smooth | – |
| **4. Swapping** ✅ | Outfit store, garment load, rebind by bone name, cache and dispose | Test garments swap mid-animation without a gap | – |
| **5. Model checks** ✅ | `pnpm models:optimise` and `pnpm models:check` | A model that breaks a budget or bone name fails the check | – |
| **6. Real avatar** | Realistic body modelled and rigged in Blender replaces the stand-in. The biker helmet already exists in code (`helmet.ts`) in all three finishes; refine or remodel it to match | It passes `models:check` with idle and gaze working | Who models it (design chosen: `concepts/character.html`) |
| **7. Real garments** | 2 tops and 1 bottom from real listings, hours recorded in `garment-log.md` | The phase exit test passes | Chosen listings, samples, who makes them |

Parts 2 to 5 are code and use stand-in shapes, which are for development only and must never appear as products. Parts 6 and 7 cannot be finished in code alone, so start their decisions early.

## Shrinking and checking models

- `pnpm models:optimise` packs each garment's shape with meshopt. Files come out about 30% smaller, with no point moved by more than about a tenth of a millimetre. Files already packed are left alone, and `models:drape` and `models:shoes` pack what they write.
- `pnpm models:check` passes or fails every GLB in `public/models`: file size, triangles, materials, texture size, bone names, rest pose, skin weights, and whether it was shrunk. `pnpm test` runs the same check. The limits are in `scripts/models/check.ts`.
- Sizes stay in real metres, because the loose cloth in `springs.ts` is worked out from them. Do not switch to a tool that rescales positions.
- Textures stay WebP. KTX2 would use less graphics memory but make the downloads bigger, so look at it again if real phones run short of memory.
- Textures may be up to 2048 px, as approved in the fabric pass.

## Garments from listings, pass by pass

The long sleeve (`tribal-long-sleeve`) and jeans (`faded-baggy-jeans`) follow AliExpress listings. `pnpm models:drape` cuts flat pattern pieces, sews them, drops them on the standing figure and lets the cloth settle, then exports a normal garment GLB. The site no longer offers these two: the sleeve is every hoodie's undershirt and the jeans are what the tops are draped over.

1. **Shape and skinning**, in plain fabric: approved.
2. **Fabric:** colour, print, stitching and surface maps painted onto the approved shapes by `scripts/drape/paint.js`: approved. The colour and normal maps are about 2048 px, over the usual 1024. To repaint without draping again, add `--redress`.
3. **Movement** of loose cloth, in `src/fitroom/idle/springs.ts`: hems, sleeves and trouser legs trail the body and settle, and the chest swells with each breath: approved.
4. **Lighting**, in `src/fitroom/Lights.tsx`: white three-point light with a soft all-round fill, dark patches under the shoes, and shading under an overlapping hem. True colour (neutral, the default since 2026-12-30) and Studio (ACES Filmic, deeper contrast): approved. The coloured vibe lights come in Phase 1.
