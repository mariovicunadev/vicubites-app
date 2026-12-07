# 035 — Demo delivery and tracking page

| Field     | Value |
|-----------|-------|
| Status    | In review |
| Branch    | `feature/035-demo-delivery` |

## Goal

A visitor of the demo store who places a test order can see its whole delivery: status, tracking page and emails, with no admin access and no carrier.

## Scope

**In scope**
- `demo-delivery` UI extension on the order status page (`customer-account.order-status.block.render`), in English and Spanish: a button moves the delivery one step (shipped, in transit, out for delivery, delivered).
- `/api/delivery`, the backend it calls. Shipping creates a fulfillment with a tracking number and notifies the customer; the other steps create fulfillment events.
- Public tracking page at `/apps/track-order` (app proxy), rendered inside the store's theme.

**Out of scope**
- Email design and storefront links to the tracking page.
- Partial shipments, returns and real carriers.

## Decisions

- Only test orders move, and only for the signed-in customer who placed them. Both checks run on the server.
- The tracking number carries a signature of the order number, so the page needs no database and order numbers can't be walked. It shows the delivery step and no personal data.
- The block needs network access because customers can't create fulfillments: the app does it for them.

## Access scopes

Added: `write_merchant_managed_fulfillment_orders` (ship), `write_fulfillments` (events), `write_app_proxy` (tracking page).

## Acceptance criteria

- [ ] On a test order, the button goes through the four steps and the order page shows each one.
- [ ] The shipping email arrives and its tracking link opens the tracking page at the right step.
- [ ] The "Out for delivery" and "Delivered" emails arrive. The docs don't say whether events created by an app send them.
- [ ] The tracking page reads in English and Spanish, also on a phone.
- [ ] The block stays hidden on an order that isn't a test order.
- [x] `npm run typecheck`, `npm run lint`, `npm test` and the build pass.
