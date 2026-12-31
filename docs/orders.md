# Orders

How an order gets from our cart to AliExpress. **Everything is in test mode:** no money is taken and no AliExpress order is placed.

1. The shopper fills a cart and pays. With a Stripe test key that is Stripe's own test page. Without one, it is our stand-in at `/checkout/test`, which never asks for a card.
2. The order is saved. With Stripe, that happens only when Stripe's signed message arrives.
3. The owner opens `/orders-admin` and approves it. That page opens only on the computer running the shop, because there is no login yet.
4. The order goes to AliExpress, which ships to the customer. "Check tracking" brings back the tracking number.

## What keeps it safe

- Every order is marked `test`, and `supplierFor` in `src/lib/supplier/index.ts` gives test orders a supplier that cannot place orders.
- Live Stripe keys and live payments are refused (`src/lib/stripe.ts`).
- Prices are worked out on the server. The cart holds none.
- An order is stopped if something is out of stock, or if today's cost and shipping have reached what the customer paid.
- An order is claimed before it is sent, so it is never sent twice. If AliExpress's answer never arrives, the order stays locked and says to check AliExpress first.
- A size or colour that does not match exactly one AliExpress option stops the order. Add its code to `skus` in the catalogue file.

## Prices

Our cost and shipping plus 20%, rounded up to a whole dollar ending in 5 or 9 (`src/lib/pricing.ts`). To price one piece differently, set `priceCents` in its catalogue file.

## Connecting the accounts

Only the owner can do these. Keys go in `.env.local`, which git ignores, and never in chat. Restart the shop afterwards.

**Stripe**
1. Make an account and stay in test mode.
2. Developers, then API keys: copy the *test* secret key into `STRIPE_SECRET_KEY`.
3. Install the Stripe CLI and run `stripe listen --forward-to localhost:3000/api/stripe/webhook`. Copy the secret it prints into `STRIPE_WEBHOOK_SECRET`. Keep it running while testing, or orders will not arrive.

**AliExpress** ([official guide](https://openservice.aliexpress.com/doc/doc.htm#/?docId=1646))
1. Make a buyer account and join the Dropshipping Center.
2. Register as a developer and create an app of type "Drop Shipping".
3. Copy its key and secret into `ALIEXPRESS_APP_KEY` and `ALIEXPRESS_APP_SECRET`.
4. Authorise the app with the buyer account. This gives the code that is swapped for `ALIEXPRESS_ACCESS_TOKEN`.

With these set, practice orders look up real stock, costs and size codes, but still order nothing.

## Not built yet

- Swapping the authorisation code for a token, and renewing it. A token lasts about 30 days.
- Any call to the real AliExpress. The link follows their documentation and is tested against made-up answers only.
- Before launch: a hosted Postgres in place of PGlite (`src/lib/db/index.ts`), a login for `/orders-admin`, a daily stock and cost check, delivery times, order emails, refunds, and the switch out of test mode.
