# 037 — One email checkbox in checkout

| Field     | Value |
|-----------|-------|
| Status    | Done |
| Branch    | `feature/037-one-email-checkbox` |

## Goal

Shoppers see one email checkbox in checkout instead of two. With dry food in the cart it also covers Refill Radar alerts; with anything else, only news and offers.

## Context

Today Shopify's box covers marketing and the Refill Radar box covers reminders, and neither knows about the other. A shopper can get a reminder without being subscribed. Shopify's box has one fixed text and an extension can't change or tick it, so the app's block takes its place. Consent already reaches Klaviyo (spec 036).

## Scope

**In scope**
- `refill-checkout` shows one box, unticked, with text that depends on the cart.
- The choice is saved on the order. Ticked: the app subscribes the customer in Shopify, and spec 036 carries it to Klaviyo. Unticked: nothing changes, nobody is unsubscribed.
- Reminders (Klaviyo and Flow) go only to customers subscribed in Shopify.
- The customer account page says how to stop reminders now.

**Out of scope**
- SMS.
- The newsletter form and the box at account sign-in.

## Copy

| | English | Spanish |
|---|---|---|
| **Dry food:** heading | Know before the bag runs out | Entérate antes de que se acabe la bolsa |
| Checkbox | Email me a Refill Radar alert before this food runs out, plus news and offers | Quiero un aviso del Radar de recarga por email antes de que se acabe esta comida, además de novedades y ofertas |
| **Other carts:** heading | News for their bowl | Novedades para su plato |
| Checkbox | Email me new recipes and offers | Quiero recibir recetas nuevas y ofertas por email |
| Under both boxes | Unsubscribe anytime. | Date de baja cuando quieras. |
| **Already subscribed, dry food** (no box) | You're on the list. We'll email you before this food runs out. | Ya estás en la lista. Te escribiremos antes de que se acabe esta comida. |
| **Account page:** on | Refill alerts are on. To stop them, unsubscribe from any of our emails. | Los avisos de recarga están activados. Para dejar de recibirlos, date de baja desde cualquiera de nuestros emails. |
| Account page: off | Refill alerts are off. Tick the email box at your next checkout to get them. | Los avisos de recarga están desactivados. Marca la casilla de email en tu próxima compra para recibirlos. |

## Decisions

- Unticked by default in every country. Shopify's box came ticked in the United States.
- A signed-in customer who is already subscribed sees no box, and nothing at all without dry food. The exception is a subscriber who had turned reminders off: with dry food they see the box, the only way to turn them back on.
- Customers who turned reminders off before keep them off until they tick the dry food box.
- Business buyers get the news and offers text: they have no refill forecast.
- A replayed order must not undo a later unsubscribe. The app subscribes only for an order under 24 hours old, and only if the customer hasn't unsubscribed since it was placed. Loading past orders never changes consent.
- Accelerated checkouts and draft orders can't save the choice, so they show no box.

## Acceptance criteria

- [x] A cart with dry food shows the Refill Radar text; a cart with only treats shows the other one; changing the cart changes the text
- [x] A new customer who ticks the box ends subscribed in Shopify and Klaviyo
- [x] A new customer who leaves it unticked is not subscribed and gets no reminder, even with dry food
- [x] A signed-in subscriber sees no box
- [x] An existing subscriber who checks out as a guest with the box unticked stays subscribed
- [x] After an unsubscribe, replaying an old order doesn't subscribe the customer again (unit test)
- [x] Both texts read well in English and Spanish at 375 px, and the box works with the keyboard
- [x] Only one email box shows in checkout
- [x] Every Admin GraphQL operation is validated; `npm run typecheck`, `npm run lint`, `npm test` and the build pass

## Technical approach

- `$app:email_consent` (boolean), copied from the cart to the order, replaces the checkout's write to `$app:refill_reminders`.
- Extension: `buyerIdentity.customer.acceptsEmailMarketing` (protected customer data, level 1).
- `orders/create`: `customerEmailMarketingConsentUpdate` with the order's date, before reminders run.
- Access scopes added: none.

## Release order

1. Deploy the backend, then the extension.
2. Place the block under the contact details in the checkout editor.
3. In Settings → Checkout → Marketing opt-in, set Email to "Sign-in only".

## References

- [Checkout targets: email marketing consent example](https://shopify.dev/docs/api/checkout-ui-extensions/2026-10/targets/checkout/navigation)
- [Buyer Identity API](https://shopify.dev/docs/api/checkout-ui-extensions/2026-10/target-apis/checkout-apis/buyer-identity-api)

## Risks and open questions

- "Sign-in only" keeps the box at account sign-in. The newsletter form doesn't depend on this setting.
- If the app is down, the choice stays on the order and Shopify retries the webhook for 4 hours.
