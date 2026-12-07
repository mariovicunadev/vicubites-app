# 036 — Email consent in Klaviyo

| Field     | Value |
|-----------|-------|
| Status    | Done |
| Branch    | `feature/036-klaviyo-consent` |

## Goal

A shopper who agrees to marketing emails in Shopify (checkout, newsletter form, account sign-in) is subscribed in Klaviyo. Unsubscribing in Shopify unsubscribes them there too.

## Scope

**In scope**
- Webhook for `customers_email_marketing_consent/update` and `customers/create`.
- Klaviyo subscribe and unsubscribe calls, email channel only.

**Out of scope**
- SMS and WhatsApp consent.
- Existing customers: only changes from now on are sent.
- Klaviyo to Shopify: unsubscribing from a Klaviyo email does not change Shopify.
- The wording and default of the refill reminder checkbox.

## Decisions

- The webhook only says who changed. The current state is read through GraphQL, so late or repeated deliveries send the truth.
- `customers/create` is included because a new customer can arrive already subscribed. Sending the same consent twice is harmless.
- Orders don't trigger a sync. Klaviyo's subscribe call lifts an earlier unsubscribe, so repeating an old "yes" could re-subscribe someone who left from a Klaviyo email. For the same reason, consent older than 24 hours is not sent; Shopify retries a webhook for 4 hours.
- Subscriptions are live calls, without `historical_import`. That mode rejects a consent date only seconds old, and a date moved back fails for a shopper who unsubscribed and returned minutes later. The Klaviyo account's default opt-in is set to single: the shopper already agreed in Shopify, so no confirmation email is sent. Klaviyo records the time it received the consent; Shopify keeps the original.
- A network error, 429 or 5xx from Klaviyo answers 500 so Shopify retries. Other errors are logged: a retry would fail the same way.
- The email address is read at send time, never stored or logged.
- Klaviyo can suppress a new profile on its own ("Bot protection"), as it did with one test signup. The consent stays "Subscribed" and the suppression is removed on the profile.

## Access scopes

Shopify: none added (`write_customers` includes reading). Klaviyo private key: `lists:write`, `profiles:write` and `subscriptions:write`, besides `events:write`.

## Acceptance criteria

- [x] A new email in the newsletter form ends as "Subscribed" in Klaviyo, with source "Shopify".
- [x] A checkout with the box ticked does too, for a new customer.
- [x] A checkout with the box unticked does not subscribe the profile.
- [x] Unsubscribing the customer in Shopify shows as unsubscribed in Klaviyo.
- [x] Without `KLAVIYO_PRIVATE_KEY` the webhook answers 200 and sends nothing.
- [x] `npm run typecheck`, `npm run lint`, `npm test` and the build pass.

## References

- [Webhook topics](https://shopify.dev/docs/api/webhooks/2026-10)
- [Bulk Subscribe Profiles](https://developers.klaviyo.com/en/reference/bulk_subscribe_profiles), [Bulk Unsubscribe Profiles](https://developers.klaviyo.com/en/reference/bulk_unsubscribe_profiles)
