# Garment log

Time to make each wearable item, from opening its photos to the finished 3D model. This number decides how big the catalogue can be (see the garment pipeline in `CLAUDE.md`).

These are computer working times, start to finish, including waiting for answers. They leave out the owner's review, and handling a real sample.

| Garment | Date | Time | Shape | Notes |
|---|---|---|---|---|
| Faded zip hoodie | 2026-12-29 | about 1 h | New: `zipHoodie()` | First hoodie. Most of the time went on getting the hood to lie flat and matching the hang to a worn photo. Later hoodies reuse the shape. |
| Ripped faded zip hoodie | 2026-12-29 | about 20 min | Reused: `zipHoodie(true)` | Same cut, so the time went on the slashes, frayed edges, raw frills and bleaching. |
| Vintage wash baggy jeans | 2026-12-29 | about 45 min | New cut: `vintageJeans()` | Straight wide leg from the size chart. Reused the first jeans' sewing and stitching; new wash, coin pocket, rivets and D-ring. About 20 min to make; the rest was waiting for tests on a busy computer. |
| Ripped double-knee jeans | 2026-12-29 | about 30 min | Reused: `wideLeg()` | Same size chart as the vintage pair. New knee panels and rips. The first version looked too smooth, so about 10 min went on drawn denim folds (`folds.ts`), fold shadows and a grainy stonewash, which later jeans can reuse. |
| Realism pass on the five earlier pieces | 2026-12-29 | about 35 min for all five | `denimFolds()`, `fleeceFolds()`, `jerseyFolds()` | Drawn folds, fold shadows, stronger seams and grainy fabric for every piece. The faded baggy jeans were also darkened to match the real pair. New garments get this from the start. |
| Zip-pocket baggy cargos | 2026-12-29 | about 1 h, shared with the camo pair | New cut: `zipCargos()` | First raised pockets (`pouches.ts`). Too long at first, so the hem curled on the floor. Listing says 100% cotton, so it has its own matte canvas instead of denim. |
| Ripped camo cargos | 2026-12-29 | about 1 h, shared with the zip pair | New cut: `camoCargos()` | Reused the raised pockets, made flat. Camouflage is our own drawing. Most of the time went on making the worn spots look torn. |
| Brown hoodie, new fabric | 2026-12-29 | about 20 min | Reused | Brushed fleece in one even brown at the owner's request. The listing photo has a pale faded chest. Sleeves no longer leave a fixed shadow on the body of any top. |
| Suede star tee | 2026-12-29 | about 35 min for both tees | New cut: `tee()` | First short sleeves, which later tees can reuse. Listing says 80% polyester, 20% spandex, so it has a short suede nap. Most of the time went on stopping an arm showing through when the character shrugs. |
| Flame panel tee | 2026-12-29 | shared with the suede tee | Reused: `tee()` | 100% cotton jersey. White panels traced from the photos, with raised satin stitching. The seller's neck label carries another brand name, so it is left blank here. |
| Both tees, own cuts | 2026-12-30 | about 1 h 30 min | `tee(cut)` | The first two tees shared one shape. Each now has its own size M cut from the listing: close suede, boxy cotton. |
| Both tees, shorter | 2026-12-30 | about 10 min | `shorten()` | The chart length reached the crotch, which the owner found too long. Both are 6 cm shorter than the chart (65 and 66 cm), so the hem sits on the hips. |
| Colour-block windbreaker | 2026-12-30 | about 2 h of work | New cut: `windbreaker()` | First jacket: elastic hem and cuffs, stand collar, cord piping. Listing says 100% polyester. Most of the time went on the thin crinkled cloth, which first looked like leather, and on the bunched cuffs. |
| Both tees, arms stay in the sleeves | 2026-12-30 | about 45 min | `shortSleeves` in `src/lib/garments.ts` | When a new shirt went on, the arm came through at the armpit and the sleeve edge. The arm is now slimmer where a short sleeve hides it, and the sleeve check lifts from the shoulder with a softer elbow. Mark every later tee `shortSleeves`. |
| Plain low sneaker | 2026-12-30 | about 45 min | New: `scripts/shoes/sneaker.ts` | First shoe. The listing photo was taken close up, so the first version had the lacing too short and too far back; working out the camera's position from the sole gave real measurements. Trouser hems now move aside for a shoe and ride on it (`shoeRoom.ts`), which later shoes reuse. Heel back and sole underside are not in the photos, so they are plain until we have a sample. |
| Washed chunky derby | 2026-12-30 | not timed | New: `scripts/shoes/derby.ts` | Second shoe, sharing `last.ts` with the sneaker. The tread is really cut into the sole. The shoe is so big that the hem fix made for the sneaker tore holes in the jeans, so `shoeRoom.ts` now moves all the cloth near a shoe by one smooth rule, and the test also looks between the cloth's corners and for folds pushed through each other. The lower heel back and sole underside are not in the photos. |

The tribal long sleeve and faded baggy jeans were made before this log started, so their times are not known.
