# 034 — Country offers in the app's admin

| Field     | Value |
|-----------|-------|
| Status    | In review |
| Branch    | `feature/034-country-offers-admin` |

## Goal

The merchant manages free shipping offers for several countries in the app. The checkout editor only decides where the block goes.

## Scope

**In scope**
- "Free shipping by country" on the Checkout rules page: add an offer (country and code), turn it on or off, remove it.
- Adding an offer creates the native free shipping code. A code that already ships free to that country only is taken over.
- The list lives in the `$app:country-offers` shop metafield, which the checkout block reads. The block's own settings are gone.
- In the checkout editor, the block shows the first active offer as a preview.

**Out of scope**
- Offers other than free shipping, and more than one offer per country.

## Decisions

- The discount is written before the list when an offer turns on, and after it when it turns off, so checkout never shows an offer whose code is off.
- Removing an offer turns its code off but keeps the discount and its history.

## Acceptance criteria

- [x] On the Checkout rules page, adding `ENVIOVE` for Venezuela takes over the existing code.
- [x] In a Spanish checkout, the block shows the offer of the order's country.
- [ ] It does in English.
- [ ] Turning an offer off hides it in checkout and turns its code off.
- [ ] The checkout editor shows the preview.
- [x] Against the store's Admin API, the create input makes a code for that country only, and activate and deactivate change its status.
- [x] Access scopes: none added.
- [x] `npm run typecheck`, `npm run lint`, `npm test` and the build pass.
