# 033 — Country offer in checkout

| Field     | Value |
|-----------|-------|
| Status    | In review |
| Branch    | `feature/033-checkout-country-offer` |

## Goal

A shopper whose order ships to Venezuela can claim free shipping with one button, next to the welcome discount.

## Scope

**In scope**
- `checkout-country-offer` UI extension on `purchase.checkout.block.render`, in English and Spanish. The button adds a discount code with `applyDiscountCodeChange`.
- Settings for the country and the code (`VE` and `ENVIOVE` when empty).
- `ENVIOVE`, a native free shipping code: Venezuela only, once per customer, combines with order and product discounts. On a repeat delivery it covers the first order only.

**Out of scope**
- A discount Function: the native code already checks the country and the uses.
- Accelerated checkouts (Apple Pay, Google Pay), which don't allow code changes.

## Decisions

- The country comes from `localization.country`, not from the shipping address, so the extension needs no protected customer data.
- The offer hides when it saves nothing: shipping already free, another country, a business buyer, or an order with nothing to ship.

## Acceptance criteria

- [x] In checkout, `ENVIOVE` typed by hand removes the shipping cost to Venezuela, on its own and together with `WELCOME10`.
- [x] The block's button does the same in English.
- [ ] It does in Spanish.
- [ ] With another country, the block hides and the code is rejected.
- [x] Access scopes: none added.
- [x] `npm run typecheck`, `npm run lint` and `npm test` pass.
