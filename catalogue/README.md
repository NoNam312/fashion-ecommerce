# Stock database

Clothes we might sell, one file per item, named after its slug. `pnpm catalogue` checks every file and writes a page to look through them at `references/catalogue/index.html`.

This is a working list, not the shop: the site never reads it. Phase 2 imports the approved items into Postgres. Prices are what the supplier charged on `checkedOn`, not what we will charge, and they go out of date.

| Field | Meaning |
|---|---|
| `status` | `found` (waiting for the owner), `approved`, `rejected`, or `test` (clothes we only use for testing, never for sale). **Only the owner changes this**, on the board (`pnpm board`). Nothing is modelled in 3D until it is `approved` |
| `slot` | `head`, `top`, `outer`, `bottom`, `shoes` or `accessory` |
| `costCents`, `shippingCents` | Australian cents, for one unit sent to Australia. `null` if not shown |
| `priceCents` | What we charge, delivered. **Only the owner sets this.** Without it the shop charges cost and shipping plus 20%, rounded up (`src/lib/pricing.ts`) |
| `skus` | AliExpress's code for a size and colour, such as `{ "M/blue": "14:193;5:361386" }`. Only needed when an order says it cannot match one |
| `sizeChartCm` | Measurements in centimetres by size, such as `{ "M": { "chest": 116, "length": 70 } }` |
| `cleanWhitePhoto` | The main photo shows the garment laid out by itself on plain white, with no person (not even part of one), props or text, and no logo or watermark laid over the photo |
| `brandFree` | Checked: no logo, character, team, band name or copied designer print |
| `photos` | Supplier photos in `references/`, which git ignores. Reference only, never published |

The item files are not in git, because the repository is public and they hold supplier links and costs. Keep your own backup.

Use `null` for anything the listing does not say. Never guess.

Agents post what they are doing to `references/progress/<finder|models|website>.log`, one line each time: `echo "$(date +%s) Checking the hoodie sleeves" >> references/progress/models.log`. The board shows the last line and warns after 10 quiet minutes, unless it starts with `WAITING` (for the owner) or `DONE`.

`models.json` tracks the 3D models: `queued`, `working`, `done` or `blocked`, with the reason in `note`.
