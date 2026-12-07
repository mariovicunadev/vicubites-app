# 029 — Refill Radar: filter and send feedback

| Field     | Value |
|-----------|-------|
| Status    | Done (dev store check by the owner open) |
| Branch    | `feature/029-refill-radar-ux` |


## Goal

Make the Refill Radar page calmer for staff: the opted-out filter applies on change, the page always says how
many customers turned reminders off, and a send reports only what did not go out instead of raw counters.

## Why it belongs in the app

Refill Radar is an app page (spec 021, 026). This spec changes its presentation only: no new scope, no API change.

## Context

Review of spec 026 on the dev store:
- The filter needed an "Apply" button for a single select, and the button sat out of line with the select.
- "N rows are hidden" appeared only when the filter was "Hide" and at least one row was hidden, so most of the
  time staff saw no feedback.
- After Send or Resend, each row printed every counter of both channels ("Klaviyo: sent 1 · already sent 0 ·
  opted out 0 · no email 0 · failed 0. Flow: …"), which reads as debug output. The row's badges already show the
  new status.
- Column headers ("LAST ORDER") and dates wrapped inside narrow cells.

## Scope

**In scope**
- Filter: submit on change (`useSubmit`, replace history entry, no scroll reset); no Apply button. The select
  stays focused and shows the choice at once (local state synced from the loader).
- A live note under the filter, tied with `aria-describedby`: count of customers who turned reminders off and what
  the current choice does with them; "No customer has turned reminders off." when the count is 0.
- Per-row send: a pure `rowOutcome()` turns the run counters into delivered channels and one reason per channel
  that did not deliver (failed, no email, turned off, already sent). Success is announced in a visually hidden
  status; problems are shown as one short line per channel.
- Bulk "Send due reminders" summary: only non-zero counters ("Klaviyo: 3 sent · 1 without email.").
- Table: headers and the last-order date do not wrap; the two reminder badges stack with a 4 px gap. Filter bar
  aligns the select and its note on one baseline. All spacing from the `--et-space-*` scale.

**Out of scope**
- Layout rules beyond this page (owner is defining them in the Estudio Técnico source).
- Any change to when or how reminders are sent.

## Acceptance criteria

- [x] Changing the filter reloads the rows without a button; the URL keeps `locale`, `host`, `shop`, `embedded`.
- [x] The note shows the opted-out count for every filter value, in English and Spanish.
- [x] After a send with problems, the row shows one line per failing channel and no zero counters; after a clean
      send, nothing visible is added and a status announces "Reminder sent."
- [x] The bulk summary lists only non-zero counters.
- [x] `rowOutcome` unit tests; presentation tests (SSR) for the filter note, no Apply button and both send cases.
- [x] `npm test`, `npm run typecheck`, `npm run lint`, `npx react-router build` pass.
- [x] Dev store check by the owner: the filter applies on change with the keyboard, the note updates, Send on a due
      row shows no counters, and the table headers stay on one line.

## Technical approach

- `app/lib/refill/row-outcome.ts` (+ test): pure function, client-safe.
- `app/lib/refill/copy.ts`: `filter.note(count, filter)` replaces `apply` and `hidden`; `row.resultSent` becomes a
  string and `row.problem(channel, problem)` is added; `reminders.runLine` lists non-zero counters only.
- `app/routes/app.refill.tsx`: loader returns `optedOutRows`; filter form with `useSubmit` on change; row status.
- `app/styles/estudio-tecnico.css`: `.et-filter`, `.et-filter__note`, `.et-stack__item`, `.et-row-note`,
  `.visually-hidden`, `th { white-space: nowrap }`.

## References

- https://www.w3.org/WAI/WCAG22/Understanding/on-input (filtering in place is not a change of context)
- https://reactrouter.com/api/hooks/useSubmit
