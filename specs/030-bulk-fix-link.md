# 030 — Data health links to bulk fix inside the app

| Field     | Value |
|-----------|-------|
| Status    | Done |
| Branch    | `feature/030-bulk-fix-link` |


## Goal

The merchant opens "Fix nutrition data in bulk" from Data health and sees the page, not a blank screen with "200".

## Context

Spec 020 moved Data health to the `.et` kit and replaced the Polaris button with a plain `<a className="et-button"
href="/app/health/fix">`. Inside the admin iframe a plain anchor loads a new document without the session token:
`authenticate.admin` answers with its bounce response and the app's `ErrorBoundary` renders its status, "200". Opening
the URL directly works, because that first load carries the admin's launch parameters.

Polaris elements with `href` dispatch `shopify:navigate`, which the `AppProvider` turns into a React Router
`navigate()`; a plain anchor gets no such handling. React Router's `<Link>` navigates on the client, and App Bridge adds
the session token to the data request.

## Scope

**In scope**
- `app/routes/app.health.tsx`: the "Fix in bulk" action becomes `<Link to="/app/health/fix" className="et-button">`.
- A test (`app/lib/route-links.test.ts`) that fails if an app route renders a plain anchor to an `/app` path.

**Out of scope**
- Links that leave the app (`shopify://admin/...`), which App Bridge already handles.

## Acceptance criteria

- [x] In the admin, Data health → "Fix in bulk" opens the bulk fix page (no blank screen, no "200"). Checked in the
      admin after the production promote of `8da0570`.
- [x] The button looks the same (`.et-button`, same class on the rendered `<a>`).
- [x] No app route renders `<a href="/app...">` (`app/lib/route-links.test.ts`; fails on the old markup).
- [x] Access scopes: none added.
- [x] `npm run typecheck`, `npm run lint`, `npm test` (398) and `npx react-router build` pass.

## Technical approach

Import `Link` from `react-router` in `app.health.tsx`. The test lives in `app/lib` (files in `app/routes` become routes) and reads every file in `app/routes` and fails on an
`<a` element whose `href` starts with `/app`.

## References

- `@shopify/shopify-app-react-router` `AppProvider`: `shopify:navigate` → `navigate(href)`.
- https://shopify.dev/docs/apps/admin/embedded-app-home

## Risks and open questions

- None: presentation and navigation only, no data or extension change, so no `shopify app deploy` (Promote only).
