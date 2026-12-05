# 026 — Refill Radar admin controls

| Field     | Value |
|-----------|-------|
| Status    | Done (dev-store checks open) |
| Branch    | `feature/026-refill-radar-controls` |


## Goal

Staff can see, before anything is sent, which customers Refill Radar would remind, on which
channel and why others are skipped; can send or resend one customer's reminder on demand; and
can read each customer's reminder status, last order date and reminder choice on the Refill
Radar page, in English or Spanish following their admin language.

## Context

Refill Radar (`app/routes/app.refill.tsx`) lists forecasts in two tables (due within 14 days,
later) and has one "Send due reminders" button. Reminders reach a customer on three paths
only: a new order of that customer (`webhooks.orders.create.tsx`), the end of a rebuild
(`store.server.ts`, `processLatestRefillLoad`) and the button. Each path calls
`sendDueReminders` (`app/lib/refill/reminders.server.ts`), which loads due forecasts, drops
customers who turned reminders off in checkout (`RefillPreference.reminders = false`),
removes what each channel already delivered (`pendingFor` in `reminder-channels.ts`) and
sends a Klaviyo `Refill Due` event and the Flow `refill-due` trigger.

Gaps the page has today:

- The table shows the run-out date but not the order the forecast is based on, although
  `RefillForecast.lastOrderOn` is stored.
- Opted-out customers are listed like everyone else; only a total count says they exist.
- The result line of the button reports `already sent` as `dueSoon.length - pending.length`,
  which mixes customers who opted out with reminders already delivered.
- There is no way to know what a click will send, to send to one customer, or to resend.
- Per-customer outcomes (`RefillReminder` rows: SENT / FAILED with error) are never shown.
- A customer without an email address is counted as a Klaviyo failure on every run.
- The page is English only, with strings inline in JSX.

Klaviyo records only the first event with a given `unique_id` per profile and metric
(`refillDueUniqueId`, `app/lib/klaviyo/event.ts`): a resend that reuses the original
`unique_id` would be accepted by the API and silently ignored. A resend therefore needs its
own `unique_id`.

The embedded admin knows the staff member's language: App Bridge exposes it as
`shopify.config.locale` (Config API, App Home v2.0; for example `en-US`), and the admin
loads the app's document URL with a `locale` query parameter. `staffMember.locale` is not
an option: it needs `read_users`, which requires Shopify Support to enable it.

Related specs: Refill Radar forecasts and reminders (earlier Refill Radar specs), 021
(Estudio Técnico migration of this page; its kit is reused as is).

## Scope

**In scope**
1. **Last order column.** `RefillRow` gains `lastOrderOn` from `RefillForecast.lastOrderOn`
   (`toRefillRow` in `app/lib/refill/view.ts`); new column "Last order" before "Runs out".
2. **Opted-out customers.** The loader reads opted-out customers with the existing
   `optedOutCustomers` helper; `RefillRow` gains `optedOut: boolean`; an "Opted out" badge in
   the customer cell. Filter `?optedOut=hide|show|only` (default and any unknown value:
   `hide`) through a React Router `<Form method="get">` with a labelled `<select>` and a
   submit button. When opt-outs are hidden, a line says how many rows are hidden.
3. **Reminder planning.** A pure `planReminders(input)` in a new
   `app/lib/refill/reminder-plan.ts` (no Prisma, no network) returns one entry per forecast
   and channel with an outcome `send | already_sent | opted_out | no_email | channel_off | not_due`.
   Input: forecasts, sent reminder keys, opted-out customer IDs, IDs of customers that have
   an email address, connected channels, `today`, and an optional `force` flag.
   A server loader `loadReminderPlan(graphql, shop, { customerId?, species?, now?, force? })`
   in `reminders.server.ts` gathers that input; the email lookup returns a `Set` of customer
   IDs only (addresses never leave the function). `sendDueReminders` executes the plan's
   `send` entries and nothing else.
4. **Preview.** Intent `preview-reminders` returns the plan as rows: customer (ID link, as
   today), pet, channel, what would be sent (Klaviyo event "Refill Due" / Flow trigger
   "Refill due"), days left, and the outcome in words. Nothing is sent or written. The
   preview never contains an email address or a customer name.
5. **Separate counters.** `ReminderRun` becomes `{ sent, alreadySent, optedOut, noEmail, failed }`
   per channel; the result line shows each one. `noEmail` replaces today's "no email address"
   failure (no `RefillReminder` row is written for it). The webhook and rebuild callers keep
   logging `sent` and `failed`.
6. **Send or resend one customer.** Intent `send-reminder` with `customerId` and `species`.
   The server checks the GID format, `species` in `dog | cat`, and that a due-soon forecast
   exists for that shop; otherwise it returns an error and sends nothing. Without `force` it
   sends what is pending; with `force` it also sends channels already sent, upserting the
   `RefillReminder` row (status, error and `sentAt` overwritten; no history). A forced
   Klaviyo event uses `refill-due:<id>:<species>:<runOutOn>:resend-<epoch ms>` as
   `unique_id`, where the epoch comes from the injected `now` (never `Date.now()`); normal sends keep the current `unique_id`. `force` never bypasses an
   opt-out, a missing email or a disconnected channel. Resend asks for confirmation first
   (inline two-step: "Resend" turns into "Confirm resend" + "Cancel"; focus moves to
   "Confirm resend", and back to "Resend" on cancel).
7. **Status column.** "Reminder" column per row, joined from `RefillReminder` rows for that
   customer, species and current `runOutOn`, one line per channel:
   Sent (date) · Failed (error) · Skipped (reason from `planReminders`: opted out, no email,
   channel not connected) · Not sent yet (due, pending) · Not due. Dates show in the staff
   language, in UTC.
8. **Clear copy.** The Reminders panel explains, in plain words, when reminders go out today
   (a new order of that customer, the end of a rebuild, "Send due reminders", the per-row
   button), that each channel sends once per customer, pet and run-out date, that "Refill
   Radar sends no reminder for customers who turned reminders off" (also from the per-row
   button), and that "Klaviyo's flow settings (such as re-entry rules or smart sending)
   decide whether an email follows the event". The per-row Send button appears only on rows
   due within 14 days.
9. **English and Spanish.** New `app/lib/refill/copy.ts`: one typed `RefillCopy` object per
   locale (`en`, `es`), both checked against the same interface, including plural and
   relative-day helpers ("in 9 days" / "en 9 días") and date and number formatting with
   `Intl` for `en-US` / `es-ES`. `resolveRefillLocale(value)` maps any `es*` tag to `es`,
   anything else to `en`. The loader resolves the locale from the `locale` query parameter,
   then `Accept-Language`, then `en`, and returns it; on the client the page switches to
   `shopify.config.locale` if it differs. Every visible string of `/app/refill` (heading,
   actions, banners, tables, badges, panels, `aria-label`s) comes from the copy module.
   `view.ts` labels (species, basis, `dueLabel`) move there.

**Out of scope**
- A daily scheduler (later spec B, built switched off). Until then the copy states that there is none.
- Klaviyo consent sync and the sender domain (pending owner decision).
- A reminder history table: a resend overwrites the row.
- Translating any other page of the app.
- Prisma migrations: none needed.
- Changing who is due (`DUE_SOON_DAYS = 14`) or the forecast itself.

## Acceptance criteria

Rows and filter
- [ ] Given a forecast with `lastOrderOn = 2026-11-20`, then `toRefillRow` returns it and the
      table shows it in the "Last order" column (unit test + dev-store check)
      Open: owner dev-store check pending; required before the production release.
- [x] Given a customer with `RefillPreference.reminders = false`, then their rows carry
      `optedOut: true` and an "Opted out" badge when shown
- [x] `parseOptedOutFilter` returns `hide` for a missing, empty or unknown value, and
      `show` / `only` for those values; filtering returns no opted-out rows for `hide`, all
      rows for `show`, only opted-out rows for `only` (unit tests)
- ~~Given `?optedOut=hide` with N opted-out rows, then the page says N rows are hidden and
      both tables omit them; the filter select has a visible label and keeps its value after
      submit
      Open: owner dev-store check pending; required before the production release.~~ Superseded by spec 029: the opted-out count is shown as a note for every filter value, the filter applies on change and there is no Apply button.

Planning and counters
- [x] `planReminders` returns, per forecast and connected channel: `opted_out` for an
      opted-out customer (both channels), `no_email` on Klaviyo only for a customer with no
      email, `channel_off` on Klaviyo when no key is set, `already_sent` for a matching SENT
      row of that channel, `not_due` beyond 14 days, `send` otherwise (one unit test per
      outcome)
- [x] With `force`, `already_sent` becomes `send`; `opted_out`, `no_email` and
      `channel_off` stay as they are (unit test)
- [x] `sendDueReminders` sends exactly the plan's `send` entries and returns
      `{ sent, alreadySent, optedOut, noEmail, failed }` per channel; the existing tests in
      `reminders.test.ts` are updated to these counters, and a case with one opted-out and
      one already-sent customer reports `optedOut: 1, alreadySent: 1` (no longer mixed)
- [x] A customer without an email adds 1 to Klaviyo `noEmail`, writes no `RefillReminder`
      row for Klaviyo, and still gets the Flow trigger (unit test)
- [x] `loadReminderPlan`'s email lookup returns only customer IDs: no value in its result
      or in the `preview-reminders` response contains `@` (unit test on the serialized
      response)

Preview, send and resend
- [x] `preview-reminders` calls neither `createKlaviyoEvent` nor `fireRefillDue` and writes
      no `RefillReminder` row (unit test with mocks); the page lists customer ID link, pet,
      channel, what would be sent, days left and outcome
- [x] `send-reminder` with an invalid GID, an unknown species, or a forecast not due (or not
      of this shop) returns an error and sends nothing (unit tests)
- [x] `send-reminder` with `force` for an opted-out customer sends nothing and reports
      `optedOut: 1` (unit test)
- [x] A forced Klaviyo send with a fixed `now` uses a `unique_id` ending in `:resend-<now.getTime()>` and upserts the
      row with the new `sentAt`; a normal send keeps `refill-due:<id>:<species>:<runOutOn>`
      (unit test)
- [ ] Resend needs two clicks ("Resend", then "Confirm resend"); "Cancel" sends nothing and
      returns focus to "Resend"; the buttons of the row are disabled while its request runs
      Open: owner dev-store check pending; required before the production release.
- [x] The per-row button is absent for rows that are not due and reads "Send" or "Resend"
      depending on whether any channel already sent for the current run-out date; opted-out
      rows show no send button

Status column
- [x] Given SENT on Flow and FAILED on Klaviyo for the current `runOutOn`, then the cell shows
      both lines with the date and the stored error; rows of an older `runOutOn` are ignored
      (unit test of the join helper)
- [x] Given a due customer with nothing sent, then "Not sent yet"; not due: "Not due";
      opted out: "Skipped: opted out" (unit test)
- [x] Stored errors are shown with any email address replaced by `[email]` and cut to 200
      characters (unit test)

Copy and languages (PRE-QA §1)
- [x] `copy.ts` exports `en` and `es` typed by one `RefillCopy` interface (`npm run typecheck`
      fails if a key is missing), and a test asserts that no `es` string equals its `en`
      string except an allowlist of brand names (Klaviyo, Flow, Refill Radar, "Refill Due")
- [x] No string literal visible to staff remains in `app/routes/app.refill.tsx` outside the
      copy module (grep of JSX text and `heading`/`aria-label` attributes in the diff)
- [x] `resolveRefillLocale`: `es`, `es-ES`, `es-419` → `es`; `en-US`, `fr`, empty → `en`
      (unit test)
- [x] Numbers and dates follow the language: `es` shows `1.234` and `20 nov 2026` style;
      `en` shows `1,234` and `Nov 20, 2026` style, both in UTC (unit test with fixed dates)
- [ ] Dev-store check with the admin user in Spanish: the whole page reads in Spanish,
      including badges, the filter, the preview, the result line and the confirm step; then
      in English
      Open: owner dev-store check pending; required before the production release.
- [x] The copy states that there is no daily schedule yet and lists the paths that send
- [x] The per-row Send/Resend button renders only on rows due within 14 days (unit or SSR
      test on a due and a later row), and the panel copy says so in both languages
- [x] The Reminders panel copy contains none of the words consent, subscribe, subscription,
      marketing, permission or legal, nor their Spanish equivalents (unit test on `copy.ts`)
- [ ] Dev-store check: record whether the admin passes a `locale` query parameter on the
      document load of `/app/refill`. If it does not, the page with the admin in Spanish must
      still read fully in Spanish after hydration (from `shopify.config.locale`). The result
      is written in the PR description
      Open: owner dev-store check pending; required before the production release.
      Result: pending the owner check.

Estudio Técnico and accessibility
- [x] Only existing `.et` kit classes and `s-page`; no new design tokens or colors; new
      badges reuse `et-badge` tones (`success`, `caution`, `critical`, `neutral`)
      (verified 2026-12-05: the merge of this spec changed no stylesheet; its badges use `et-badge--success` and
      `et-badge--neutral`; `nowrap`, `muted` and `issues` all have rules in `app/styles/estudio-tecnico.css`)
- [x] Tables keep `<th scope="col">`; the result line and the preview container use
      `role="status"`; errors keep `role="alert"`
- [x] One announced axe pass of `/app/refill` (SSR harness per `.claude/rules/app.md`, in
      `en` and `es`, with the preview open and one row in confirm state): no violations;
      harness files deleted afterwards

Gates
- [x] No new access scopes; no new Admin GraphQL operation (the email query is reused);
      every changed operation validated against 2026-10 and typed by codegen
- [x] `npm run typecheck`, `npm run lint`, `npm test` and `npx react-router build` pass
- [x] Test data listed below was announced before creation and removed after the check

## Technical approach

- `app/lib/refill/reminder-plan.ts` (new, pure): `ReminderOutcome`, `PlannedReminder`
  (`customerId`, `species`, `runOutOn`, `daysLeft`, `channel`, `outcome`), `planReminders`,
  `countRun(plan)` → `ReminderRun`. Reuses `reminderKey` from `reminder-channels.ts`;
  `pendingFor` stays (or becomes a thin wrapper) so its tests keep passing.
- `app/lib/refill/reminders.server.ts`: `customersWithEmail(graphql, ids): Set<string>` for
  planning; `loadReminderPlan`; `sendDueReminders(graphql, shop, { customerId?, species?, now?, force? })`
  executes the plan; Klaviyo delivery still reads the address at send time, as today.
  `refillDueEvent` gets an optional `uniqueIdSuffix`; a forced send builds it from the
  injected `now` (`resend-${now.getTime()}`), so tests with a fixed `now` are deterministic.
- `app/lib/refill/view.ts`: `RefillRow` + `lastOrderOn`, `optedOut`, `reminder` (per-channel
  status); `parseOptedOutFilter`, `filterRows`, `reminderStatus(row, reminders, plan)`,
  `safeError`. Labels come from `copy.ts`.
- `app/lib/refill/copy.ts` (new, client-safe: no `.server` import): `RefillLocale`,
  `RefillCopy`, `refillCopy(locale)`, `resolveRefillLocale`, `formatDate`, `formatNumber`.
- `app/routes/app.refill.tsx`: loader adds `optedOut` filter, `locale`, reminder rows and the
  plan for due rows (no sends); actions `preview-reminders` and `send-reminder` beside the
  existing intents; `ForecastTable` gains the columns and the per-row control.
- `webhooks.orders.create.tsx` and `store.server.ts`: adapt to the new `ReminderRun` fields
  only; behaviour unchanged.
- Prisma: none. Access scopes added: none.

## Test data

- Dev store, through `app dev` (its local database). Reads and the preview need no new data.
- Opted-out check: one `RefillPreference` row with `reminders = false` for an existing test
  customer, inserted in the dev database only if no opted-out customer exists; deleted after.
- Send and resend: covered by unit tests plus a Flow-only dev-store check (Klaviyo key unset
  in the dev environment) on an existing test customer. Any live Klaviyo send goes only to
  the owner's test profiles `qklaviyo` and `qklaviyo2`, announced to the owner first, and is
  skipped if those profiles no longer exist. No other customer is contacted: the shop-wide
  "Send due reminders" button is not used in the check (the preview covers it).
- Afterwards: `RefillReminder` rows written by the check are deleted from the dev database;
  Klaviyo test profiles are listed for the owner to remove.

## References

- App Bridge Config API (`shopify.config.locale`):
  https://shopify.dev/docs/api/app-home/v2.0/apis/authentication-and-data/config-api
- `staffMember` (needs `read_users`, enabled by Support; not used):
  https://shopify.dev/docs/api/admin-graphql/2026-10/queries/staffMember
- Klaviyo Create Event (`unique_id` deduplication), as encoded in `app/lib/klaviyo/event.ts`

## Risks and open questions

- Known limitation: the loader asks the Admin API for customer emails on every page load and
  receives only customer IDs back. Acceptable for this version; caching it is a candidate for
  the scheduler spec.
- The `locale` query parameter arrives on the document load only; client navigations and
  fetcher posts don't carry it. The client switch to `shopify.config.locale` covers that, at
  the cost of a first paint in the server-resolved language when the two differ.
- A Klaviyo flow with re-entry limits or smart sending may still send no email after a
  resend; that is Klaviyo configuration and the copy says so.
- The status column calls the Admin API for emails of due, non-opted-out, unsent customers
  on page load (batches of 250): acceptable at the current size; revisit with the scheduler.
