# CLAUDE.md

Brand: **Idle Season** (working name until the owner confirms it and it is checked against IP Australia)

An online clothing store where shoppers dress a living 3D character before they buy. Items are curated from AliExpress and shipped by the supplier straight to the customer. We never hold stock. The 3D fitting room is the product's main draw; the shop around it stays simple.

**The question the site answers:** "Does this piece match my aesthetic, and does it work with the rest of the fit?"
It does **not** answer "will this fit my body?" Never write copy or UI that implies it does.

## Status

Current phase: **0** (see Phases; parts and progress in `docs/phase-0.md`). Update this line when a phase's exit test passes. Do not start work from a later phase early. The owner brought product pages (`/p/[slug]`) forward from Phase 2 on 2026-12-30, and the cart, checkout and AliExpress ordering on 2026-12-31, **in test mode only**: no real payment and no real AliExpress order (`docs/orders.md`).

## Non-negotiables

1. The character is never frozen. If the canvas is visible, something is moving (see Idle system).
2. Every wearable item in the scene is a real product that can be bought. No fantasy clothes that aren't for sale.
3. Shoppers can always see the garment's true colour, and real photos sit next to the 3D view.
4. The shop works without 3D. Browsing, product pages and checkout must never depend on WebGL.
5. The design is original. The starting reference was Studio Putto's "ALTER" concept: borrow the *idea* (one figure, swap parts, whole scene reacts), never its layout, wordmark, helmets or red-on-red look.

## Experience

### Main screen: the Fit Room
- White opening screen: the brand name set huge, with the full-body character standing to one side, wearing a full outfit on load. Never an empty mannequin.
- Slots: `head`, `top`, `outer`, `bottom`, `shoes`, `accessory`. Each opens a small tray of 3D thumbnails.
- `top` and `outer` are one layer: putting on a shirt takes the hoodie off, and the other way round. Hoodies show a plain white undershirt that is not for sale.
- Choosing an item swaps it at once, the character reacts, and the scene shifts to that item's vibe.
- Drag to turn the character. Scroll or pinch to zoom, limited to full body through to torso.
- A running outfit list shows each piece, size picker, price and total, with "Add fit to cart".
- **True colour** (neutral white light, plain backdrop) is the default everywhere. **Studio** light (white, deeper contrast) is one tap away. **Vibe** (coloured, moody) comes in Phase 1.
- The outfit lives in the URL (`?top=slug&bottom=slug`), so any fit can be shared as a link.
- "Randomise" builds a fit from pieces tagged with the same vibe.

### Y2K art direction
Aim for *a clean white fashion label with an early-2000s edge*. White is the base theme everywhere; the clothes and the character bring the colour. The Y2K feel comes from the garments and small details, not from the page.
- **Materials:** liquid chrome, frosted translucent plastic, glossy bubble shapes, brushed silver.
- **Type:** the brand name in a light Times-style serif like the Elka Collective logo (JHA Times Now SemiLight, a paid font), and one plain grotesque for all shop text. Two families only. Until the owner buys the web licence, use the closest free serif. Never copy font files from other sites.
- **UI:** pill buttons, thin technical lines, tiny spec-sheet labels, crosshair and barcode details used sparingly.
- **Sound:** optional menu blips. Off by default.
- **Avoid:** purple-to-blue gradients, glassmorphism cards everywhere, glitch text on body copy, fake CRT filters over products.

Each vibe is a theme applied to scene and UI together. Starter set, to be refined:

| Vibe | Backdrop | Accent | Clothes it suits |
|---|---|---|---|
| `chrome` | silver-grey `#C9CED6` | ice blue `#8FD3FF` | metallics, faded zip hoodies, wraparounds |
| `bubble` | candy pink `#FF9FCB` | lime `#C6FF3D` | baby tees, velour, platform shoes |
| `cyber` | near-black `#0B0D10` | acid green `#9DFF00` | baggy cargos, mesh, techwear |
| `street` | washed denim `#6F8FB5` | orange `#FF6A1A` | baggy denim, jerseys, skate shoes |

### The character
- One androgynous figure with realistic proportions, a **full-face biker helmet and no visible face**. This avoids the uncanny valley, hides skin and hair work, and gives the brand a mascot.
- The helmet is our own design: round 2 in `docs/concepts/character.html`. One model, three finishes: `black` (default), `chrome`, `pearl`.
- Shoppers choose the finish (`?helmet=chrome` until Phase 1 adds the picker). Changing vibe never overrides their choice.
- The helmet and undersuit are part of the character, not products. The UI must not present them as for sale.
- Sold headwear uses the `head` slot and replaces the helmet, which needs a plain faceless head underneath. Build that only once we sell headwear.
- One body for v1. A second body roughly doubles garment fitting work, so it waits until Phase 5.

## Idle system

Five layers, combined every frame. Layers 1 and 2 are authored clips; 3 to 5 are code.

| # | Layer | Behaviour |
|---|---|---|
| 1 | Base idle | Seamless 6–10 s loop: breathing, slow weight shift, small hand movement |
| 2 | Fidgets | Every 8–20 s (random, never the same twice in a row): look at sleeve, adjust collar, roll shoulders, tap foot, crack neck. Crossfade 0.3–0.5 s in and out |
| 3 | Gaze | Head, neck and upper spine follow the cursor with damping. Split about 60/25/15. Clamp the total to ±50° yaw and ±25° pitch |
| 4 | Outfit reaction | On swap, play a clip for that slot: top → looks down at chest, shoes → lifts a foot, outer → shrugs it on |
| 5 | Secondary motion | Hems, sleeves and trouser legs trail on springs in the vertex shader (`idle/springs.ts`). Spring bones for separate loose parts: hoodie strings, chains, straps |

Rules:
- After 4 s without cursor movement, and always on touch, gaze drifts to slow random targets. It never locks dead ahead.
- Gaze fades to about 20% during fidgets and reactions so the layers don't fight.
- Rapid swaps interrupt the current reaction. Never queue them.
- `prefers-reduced-motion`: keep breathing only. No gaze, fidgets, camera moves or background motion.
- Pause rendering when the canvas is off-screen or the tab is hidden.

Clip names: `idle_base`, `idle_fidget_*`, `react_top`, `react_outer`, `react_bottom`, `react_shoes`, `react_head`.

## Tech stack

| Part | Choice | Why |
|---|---|---|
| App | Next.js (App Router), TypeScript strict | Server-rendered product pages for search, API routes for webhooks |
| 3D | Three.js, React Three Fiber, drei | Declarative scene that shares state with the UI |
| State | Zustand | One outfit store read by both canvas and DOM |
| Styling | Tailwind with CSS variables per vibe | Theme swap is one attribute on the root |
| Data | Postgres with Drizzle | Products, variants, orders. PGlite (Postgres inside the app) until there is hosting |
| Payments | Stripe Checkout (hosted) | Card details never touch our server |
| Models | GLB on a CDN | Cached, versioned by filename |
| Tests | Vitest, Playwright | Logic, and the checkout path |

Use current stable versions and pin them. Check that the React and React Three Fiber majors are compatible before upgrading either. Ask before adding a dependency that overlaps with one listed here.

### Structure
```
src/
  app/            routes: / (fit room), /shop, /p/[slug], /cart, /api
  components/     shop and UI components (no three.js imports)
  fitroom/        everything 3D, loaded with a dynamic import, client only
    Avatar.tsx    rig, mixer, the single per-frame update
    garments.ts   load, rebind, dispose
    idle/         base, fidgets, gaze, reactions, springs
    vibes.ts      lights, backdrop and CSS variables per vibe
  lib/            db, stripe, pricing, supplier/
  store/          outfit.ts, cart.ts
assets-src/       .blend files (Git LFS), never shipped
public/models/    avatar and garment GLBs
scripts/          model optimise and validate
```

### Commands (create in Phase 0, keep these names)
`pnpm dev` · `pnpm build` · `pnpm test` · `pnpm e2e` · `pnpm typecheck` · `pnpm lint` · `pnpm models:optimise` · `pnpm models:check`

Run `typecheck`, `lint` and `test` before calling any task done.

## 3D rules

### One skeleton
Every garment is weighted to the avatar's exact rig (same bone names and rest pose) and exported as its own GLB. At runtime, discard the garment's bones and point it at the avatar's:

```ts
// The exporter may drop or reorder joints, so match by NAME, never by index.
const bones = garment.skeleton.bones.map((b) => {
  const match = avatarBones.get(b.name);
  if (!match) throw new Error(`Garment bone missing on avatar: ${b.name}`);
  return match;
});
garment.bind(new THREE.Skeleton(bones, garment.skeleton.boneInverses), garment.bindMatrix);
```

Spring bones that exist only on a garment (strings, hems) are the exception: attach them under the matching avatar parent bone first, then rebind.

### Known traps
- `GLTFLoader` strips some characters from names (`mixamorig:Hips` becomes `mixamorigHips`). Rename bones cleanly in Blender instead.
- Always pass `bindMatrix` to `bind()`. Leaving it out recalculates the bone inverses and distorts the garment.
- Run the mixer, then gaze, then springs, in **one** `useFrame` in `Avatar.tsx`. If gaze runs before the mixer, the clip overwrites it.
- The mixer skips bones whose clip value has not changed, so put back the pre-gaze rotations before each mixer update (`gaze.undo()`), or gaze builds up.
- A non-zero `useFrame` priority turns off automatic rendering in React Three Fiber. Leave it at 0.
- Skinned meshes can vanish at screen edges because of stale bounds. Set `frustumCulled = false` on avatar and garments.
- Dispose geometry, materials and textures when a garment leaves the cache. Keep about the last 8.
- Models in `public/models/test/` are not on sale yet: they show only in development and browser tests, never in a normal production build. The character wears and offers only approved pieces (`COLLECTION` in `src/lib/garments.ts`).
- A garment must overlap the edges of every region it hides, or a gap shows. Check from the back and sides as well as the front.
- Load the new garment fully before removing the old one. The character is never undressed mid-swap.

### Clipping
- Split the body mesh into regions: `torso`, `upper_arms`, `forearms`, `hips`, `thighs`, `calves`, `feet`. Each garment lists the regions it `hides`.
- Tops and outers are never worn together. A hoodie brings its own undershirt (`undershirt` in `src/lib/garments.ts`).
- Trousers are draped over the bare foot. `src/fitroom/shoeRoom.ts` moves their hems clear of whichever shoe is on, and lets the foot carry them.
- Test every garment against all fidget and reaction clips, not just the rest pose.

### Budgets
| Item | Limit |
|---|---|
| Avatar | 35k triangles |
| Garment | 15k triangles, 1 material, 1024 px textures (2048 for hero prints) |
| Garment file | 1.5 MB after meshopt, with WebP textures |
| First 3D load | 5 MB including default outfit |
| Frame rate | 60 fps on a laptop, 30+ on a mid-range phone |

Cap pixel ratio at 2 (1.5 on mobile). Show a rendered poster image until the scene is ready, and keep it if WebGL fails.

## Garment pipeline

**This is the project's bottleneck, not the code.** Suppliers give photos, not models, so every wearable item has to be made.

1. **Pick** the product (see Sourcing) and order a sample.
2. **Photograph** the sample front, back and details. Use our own photos in the shop too.
3. **Block out** the shape. Either start from our own template library (washed tee, zip hoodie, long sleeve, baggy jean, jorts, cargo) or run photos through an image-to-3D tool for a rough base.
4. **Fit and clean** in Blender: conform to the avatar, retopologise, UV, transfer weights from the body, fix by hand.
5. **Texture** from the sample photos. First list every small detail in them (rips, slashes, raw edges, stitching, labels, zips, fade patches) with its position, then tick each one off against the 3D model from the same angle before showing it. Match colour against the real item under neutral light.
6. **Export**, then run `models:optimise` and `models:check` (bone names, triangle count, file size, material count).
7. **Review** in the Fit Room: all clips, both light modes, next to the real photos.

- Templates matter most. Ten good base shapes with new textures cover far more products than ten one-off sculpts.
- AI-generated meshes are a starting point only. They usually arrive as one fused, unrigged surface with messy topology and an invented back.
- Check the tool's commercial terms before use. Free tiers often restrict it.
- Record hours per garment in `docs/garment-log.md`. That number decides how big the catalogue can be.

**Two catalogue tiers:** `wearable` (full 3D, aim for 12–20 at launch) and `standard` (photos only). The UI labels which is which.

## Sourcing and orders

- **Menswear first.** Womenswear comes later.
- The look is Y2K streetwear, not motorcycle wear. The helmet is only the character's identity, so never pick clothes to match it.
- Pick pieces that suit our vibes first, then model them for the character. Model from real listings and samples, never from imagination.
- **Main image: the garment laid out by itself on a plain white background.** No person, not even cropped to legs or torso, no props or text, and no logo or watermark laid over the photo. Only pick listings that have one, and shoot our own main photos the same way, so the whole shop matches. Worn, back and detail photos come after it.
- Supplier photos are modelling reference only. Keep them in `references/`, which git ignores.
- A sample is **one unit per item**, for checking quality, colour and measurements and taking our own photos. It is not stock.
- Curate by hand. Every item needs a vibe tag, a consistent supplier history, size chart in centimetres, and a sample we have handled.
- **No counterfeits.** Reject anything with a brand logo, character, team or band name, or a copied designer print. This is common in Y2K listings.
- The stock database is `catalogue/`, one JSON file per item (see its README). The owner approves each item on `pnpm board`, and nothing is modelled in 3D before that. The site never reads it. Phase 2 imports approved items into Postgres.
- The owner approves each order on `/orders-admin`, and the site then places it on AliExpress for the customer. Fully automatic sending comes later, once the first orders have gone well.
- Put everything supplier-related behind one interface in `lib/supplier/` (`getProduct`, `getStock`, `placeOrder`, `getTracking`) with two implementations: `manual`, and the official AliExpress Dropshipping API. Test orders can never be placed for real.
- API access needs an approved developer account and app, so apply early. Never scrape AliExpress as a workaround.
- Refresh cost and stock daily. If cost rises past the margin floor or stock runs out, hide the item and flag it; never sell at a loss silently.

### Data model
```
product   slug, name, vibes[], slot, tier, description, care, photos[], active
variant   product_id, size, colour, price_aud, measurements_cm, supplier_sku, cost, stock_checked_at
garment   product_id, colour, model_url, hides[]
order     stripe_id, status, address, items[], total_aud
shipment  order_id, supplier_order_id, tracking, status
```
Status flow: `paid → ordered → shipped → delivered`, plus `cancelled` and `refunded`.

Store money as integer cents. Calculate prices on the server from variant IDs and never trust a price from the client. Create orders only from verified Stripe webhooks, and make the handler safe to run twice.

## Trading rules (Australia)

Notes for building, not legal advice. Confirm with a professional before launch.
- Australian Consumer Law applies to dropshippers. We are the seller, so faulty, wrong or missing items are ours to fix, whatever the supplier says.
- Never write "no refunds" or similar. Change-of-mind returns are our choice; faults are not.
- Show a realistic delivery range on the product page **and** at checkout, before payment. Say that items ship from overseas.
- 3D views carry a short note: "Styled preview. Check photos and measurements for exact colour and fit."
- No fake scarcity, countdowns, invented reviews or fake "was" prices.
- Check before launch: ABN, GST registration, clothing care-label rules, privacy policy.

## Accessibility
- Every slot and item works by keyboard. Swaps are announced through a live region.
- The outfit list is real HTML that describes the current fit, not just canvas pixels.
- Text contrast meets WCAG AA in **every** vibe. `bubble` and `chrome` are the risky ones.

## Phases

| Phase | Build | Exit test |
|---|---|---|
| **0. Proof** | Project setup, avatar with base idle and gaze, 2 tops and 1 bottom made from real listings | Swapping works mid-animation with no visible clipping, and we know the hours per garment |
| **1. Alive** | All 5 idle layers, slots, helmet finish picker, turn and zoom, 2 vibes, both light modes | Someone new watches for 60 s and doesn't call it stiff or looping |
| **2. Shop** | Catalogue, product pages, cart, Stripe test mode, shareable fits, no-WebGL fallback | A full test purchase works on a phone with 3D disabled |
| **3. Range** | Samples, 12+ wearable items, own photos, all 4 vibes, policies | Every item reviewed against its sample |
| **4. Launch** | Live payments, manual fulfilment admin, analytics, performance pass | 5 real orders delivered to people we know |
| **5. Grow** | AliExpress API, second body, saved fits, more vibes | Only if Phase 4 numbers justify it |

If Phase 0 shows garments take too long, cut the wearable catalogue. Do not lower quality or skip samples.

**Not in v1:** body scanning, size prediction, uploading your own photo, real-time cloth simulation, accounts, multi-currency.

## Open decisions
Ask the owner; don't assume.
- [ ] Brand name and domain: Idle Season chosen for now; confirm, check trade marks, register the domain, buy the logo font
- [x] Helmet and mannequin design: biker helmet in three finishes, black by default
- [ ] Sell headwear at launch? (decides whether we model a bare head)
- [ ] Which vibe leads the homepage
- [x] Prices: our cost and shipping plus 20%, rounded up to end in 5 or 9
- [ ] Ship to Australia only at launch? (default: yes)
- [ ] Who makes the garments: owner, a hired 3D artist, or a mix

## How to work in this repo
- Read the current phase first, and keep changes inside it.
- For anything visual, run it and look at it on desktop and phone widths before calling it done.
- No placeholder products, reviews or prices in anything that could deploy.
- Keep secrets in environment variables, and list names only in `.env.example`.
- When a decision here changes, edit this file in the same commit. Keep it short; move long detail to `docs/`.
