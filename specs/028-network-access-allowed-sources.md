# 028 — Declare network access (allowed sources)

| Field     | Value |
|-----------|-------|
| Status    | Draft |
| Branch    | `feature/028-network-access-allowed-sources` |


## Goal

The app declares, in its configuration file, every external origin its storefront code contacts and the hosts it
sends shoppers to, so Shopify's "Allowed sources required" requirement is met and every future deploy keeps the
declaration instead of overwriting it.

## Context

The Dev Dashboard shows "Allowed sources required" for `vicubites-app`: apps that run code on the online store must
declare the HTTPS origins their extensions and storefront code contact, and the hosts they send shoppers to without
an exit prompt. The deadline shown there is 2026-12-08. The form's **Network access** section has two fields:

- **Allowed navigation hosts**: exact hosts storefronts can send shoppers to without an exit prompt (up to 30), or an
  explicit "None".
- **Allowed sources**: HTTPS origins or storage bucket paths that the app's extensions and storefront code contact
  (up to 30; wildcards such as `https://*.cdn.example.com` are accepted), or an explicit "None".

Audit of the code (extensions under `extensions/`):

| Extension | Network call | External origin? |
|---|---|---|
| `refill-radar-pixel` (web pixel) | `fetch(settings.endpoint)`, POST | **Yes**: the app's own origin |
| `refill-account` | `shopify://customer-account/api/<version>/graphql.json` | No (Shopify internal) |
| `refill-checkout` | none (`network_access = false`) | No |
| `nutrition-health-block` (admin) | relative `/api/health/...` | No (Admin surface, not the storefront) |
| `order-limit`, `refill-reward`, `refill-due-trigger`, `starter-kit-expand` | Functions / triggers, no fetch | No |

The pixel's endpoint is built by `pixelSettings` in `app/lib/refill/pixel.server.ts` from the app URL
(`new URL(PIXEL_ENDPOINT_PATH, appUrl)`), so in production it is the same origin as `application_url`
(`https://vicubites-app.vercel.app`). No code sends shoppers to another host.

The declaration may already have been released the declaration from the dashboard form (an app version created there). The
config file must match it, otherwise the next `shopify app deploy` publishes a version without the declaration.

## Scope

**In scope**
- Declare in `shopify.app.toml` (release config) `https://vicubites-app.vercel.app` as the only allowed source and
  "none" for navigation hosts.
- A test that keeps the declaration honest: it fails if an extension fetches an origin that is not declared.
- README note: what is declared and why, and the rule for adding a new origin.

**Out of scope**
- Releasing the version (`shopify app deploy`) or any dashboard click: a maintainer step.
- Any change to the pixel, its endpoint or its settings.
- Origins of the dev tunnel or preview deployments (they are not production origins; see Technical approach).

## Acceptance criteria

- [ ] Docs checked first (Shopify developer docs) for the exact `shopify.app.toml` keys of
      "Network access" in API/CLI version 2026-10, with any conflict between the docs and this spec noted in the PR
- [ ] `shopify.app.toml` declares allowed sources = `https://vicubites-app.vercel.app` and no allowed navigation
      hosts, using the documented keys and the app CLI's own config validation passing (`shopify app config
      validate` or the equivalent in the installed CLI)
- [ ] Given the extensions in this repo, when the test scans their sources for `fetch(` and absolute URLs, then every
      origin found is in the declared list or is a `shopify://` / relative URL; a new undeclared origin makes the test fail
- [ ] The pixel endpoint host equals the declared source host (test builds `pixelSettings` with the production
      `application_url` and compares origins)
- [ ] No access scopes are added or changed
- [ ] README documents the declaration and the rule "a new external origin is declared in the same PR"
- [ ] `npm run typecheck`, `npm run lint` and `npm test` pass; `npx react-router build` passes
- [ ] No release is run (`shopify app deploy` and dashboard releases are maintainer steps)

## Technical approach

- **Docs first.** The Network access keys are new and the docs search did not surface them while preparing this
  spec: the implementer confirms the exact section and key names in the current docs and follows them, not this
  text. If the config file does not support the declaration yet in the installed CLI, do not invent keys: record the
  declaration in the README, keep the dashboard value as the source of truth, and flag it in the PR.
- **Single source of truth.** Keep the origin list in one place that both the toml and the test read (for example
  the test parses `shopify.app.toml` and compares), so the two cannot drift.
- **Test.** A Vitest file under `extensions/` or `app/` that reads the extensions' `src/**/*.ts(x)` (excluding
  generated files and `node_modules`), extracts `fetch(` targets and absolute `https://` literals, and checks them
  against the toml. Relative and `shopify://` URLs are allowed. Doc-comment links are ignored.
- **Environments.** Production is the only declared origin. A dev tunnel or a preview host used while developing
  is not declared; the pixel posts to it only in development, and the dashboard dev preview does not enforce the
  declaration the same way (verify against the docs and note it).
- **Reuse.** No new dependencies.

Access scopes added: none.

## Maintainer steps (not part of the PR)

1. In the Dev Dashboard → `vicubites-app` → Create version → **Network access**: allowed navigation hosts "None",
   allowed sources `https://vicubites-app.vercel.app` → Release. (Do this before 2026-12-08, it does not wait for
   this spec.)
2. After the PR is merged, release the app with the toml declaration (`npx shopify app deploy` from
   `stores/vicubites/vicubites-app`), then confirm in the dashboard that the warning is gone and the version still
   lists the origin.

## References

- Dev Dashboard → app → Create version → Network access (Docs link in the form)
- `app/lib/refill/pixel.server.ts`, `extensions/refill-radar-pixel/src/index.ts`
- Related: Refill Radar pixel (spec 026)
