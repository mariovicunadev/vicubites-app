# 032 — Test payment note in checkout

| Field     | Value |
|-----------|-------|
| Status    | In review |
| Branch    | `feature/032-checkout-test-note` |

## Goal

A visitor of the demo store can finish a test order without looking for the test card somewhere else.

## Scope

**In scope**
- `checkout-test-note` UI extension on `purchase.checkout.payment-method-list.render-before`, in English and Spanish.

**Out of scope**
- The step-by-step guide, which is a storefront page.
- Turning the note off by code: it is a block in the checkout editor, so removing the block removes the note.

## Acceptance criteria

- [ ] In checkout, the note shows above the payment methods, in English and Spanish.
- [ ] An order placed with those details goes through.
- [x] Access scopes: none added.
- [x] `npm run typecheck`, `npm run lint` and `npm test` pass.
