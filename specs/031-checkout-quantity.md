# 031 — Change quantity in checkout

| Field     | Value |
|-----------|-------|
| Status    | In review |
| Branch    | `feature/031-checkout-quantity` |

## Goal

A buyer can change how many units they want without going back to the cart.

## Scope

**In scope**
- `checkout-quantity` UI extension on `purchase.checkout.cart-line-item.render-after`, in English and Spanish.
- A maximum per line (setting, 6 by default) that matches the order limit; business buyers have none.

**Out of scope**
- Removing lines, and bundle lines: the kit sets their quantity.
- Accelerated checkouts (Apple Pay, Google Pay), which don't allow line changes.

## Acceptance criteria

- [x] In checkout, typing a quantity changes the line and the totals update.
- [x] The − and + buttons do the same. The built-in stepper of `s-number-field` did not, so the extension draws its own.
- [ ] Kit lines show no stepper, and a business buyer can go over 6.
- [x] Access scopes: none added.
- [x] `npm run typecheck`, `npm run lint` and `npm test` pass.
