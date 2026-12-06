# 028 — Declare network access (allowed sources)

| Field     | Value |
|-----------|-------|
| Status    | In review |
| Branch    | `feature/028-network-access-allowed-sources` |


## Goal

The app declares, in its configuration file, every external origin its online store code contacts, so Shopify's
"Allowed sources required" requirement is met and every future deploy keeps the declaration instead of overwriting it.

## Context

From 2026-12-08, Shopify requires a network access declaration from apps that run on the online store: a theme app
extension block or embed, script tags, an app proxy, the `write_themes` scope or a web pixel with `write_open_pixels`
([declare network access](https://shopify.dev/docs/apps/build/security/storefront/declare-network-access)). This app
qualifies through its theme app extension (`refill-radar`). The Dev Dashboard shows "Allowed sources required".

The app configuration file declares it in a `[network_access]` section
([app configuration](https://shopify.dev/docs/apps/build/cli-for-apps/app-configuration)):

- `allowed_sources`: up to 30 lowercase HTTPS or WSS origins (no path, no trailing slash, no explicit `:443`; wildcards
  only as `https://*.host`, which does not cover the base host). No IPs, `localhost`, Shopify domains or shared hosts.
  An empty array is a valid declaration of "none".
- `allowed_navigation_hosts`: optional, up to 30 lowercase hosts the storefront links to without an exit prompt (no
  scheme, port, path or wildcard; no Shopify domains). Omitting the key means none.

Shopify validates both lists on `shopify app deploy` and rejects the deploy if an entry breaks a rule; `shopify app dev`
warns. There is no `app config validate` command for this. Dev stores do not enforce the declaration unless they were
created with the "Network access testing" feature preview, and even then only on the `myshopify.com` URL, not on a theme
preview.

Audit of the code that runs on the online store or reaches the shopper:

| Code | Network call or link | External origin? |
|---|---|---|
| `refill-radar` (theme app extension) | `<form action="{{ routes.cart_add_url }}">`, CSS and JS assets from the Shopify CDN | No (shop's own routes) |
| `refill-radar-pixel` (web pixel, `write_pixels`) | `fetch(settings.endpoint)`, POST | **Yes**: the app's own origin |
| `refill-account` (customer account) | `shopify://customer-account/api/...`; reorder link to `shop.url` | No (Shopify internal; the shop's own domain) |
| `refill-checkout` | none (`network_access = false`) | No |
| `nutrition-health-block` (admin) | relative `/api/health/...` | No (admin surface, not declared per docs) |
| `order-limit`, `refill-reward`, `refill-due-trigger`, `starter-kit-expand` | Functions and a Flow trigger, no fetch | No |

The pixel endpoint is built by `pixelSettings` in `app/lib/refill/pixel.server.ts` from the app URL
(`new URL(PIXEL_ENDPOINT_PATH, appUrl)`), so in production it is the origin of `application_url`
(`https://vicubites-app.vercel.app`). The app does not link shoppers to any other host.

The owner already declared the same value in the Dev Dashboard (12-05). The config file must match it; otherwise the
next `shopify app deploy` releases a version without the declaration.

## Scope

**In scope**
- `[network_access]` in `shopify.app.toml` with `allowed_sources = ["https://vicubites-app.vercel.app"]` and no
  `allowed_navigation_hosts` key.
- A test that keeps the declaration honest: it fails if extension code contacts an origin that is not declared, or if
  a declared entry breaks the documented format rules.
- README note: what is declared and why, and the rule for adding a new origin.

**Out of scope**
- Releasing the version (`shopify app deploy`) or any dashboard click: a maintainer step.
- Any change to the pixel, its endpoint or its settings.
- Dev tunnel and preview origins (not production; the declaration is per released version).
- Testing on a dev store with the "Network access testing" preview (needs a new dev store).

## Acceptance criteria

- [x] `shopify.app.toml` has `[network_access]` with `allowed_sources = ["https://vicubites-app.vercel.app"]` and no
      `allowed_navigation_hosts` key, as documented in the app configuration reference.
      `shopify app config validate --json` (CLI 4.9.4) returns `valid: true` with no issues.
- [x] Given the extension sources (`src/**/*.{ts,tsx}`, theme extension `assets/*.js`, `blocks/` and `snippets/`),
      when the test extracts `fetch(` targets and absolute `http(s)://` and `wss://` literals (doc comments
      excluded), then every origin is declared, or is relative, `shopify://`, a Liquid route or the shop's own URL; a
      new undeclared origin makes the test fail (checked by adding `fetch("https://tracker.example.com/x")` to a
      theme extension asset: the test names the file and origin, then passes again once reverted).
- [x] The test checks each declared source against the documented rules (lowercase, `https://` or `wss://`, no path,
      no trailing slash, no `:443`, not `localhost` or an IP, at most 30 entries).
- [x] The pixel endpoint origin equals a declared source (test builds `pixelSettings` with the `application_url` read
      from the toml and compares origins).
- [x] No access scopes are added or changed.
- [x] README documents the declaration and the rule "a new external origin is declared in the same PR".
- [x] `npm run typecheck`, `npm run lint` and `npm test` pass; `npx react-router build` passes (403 tests).
- [x] No release is run (`shopify app deploy` and dashboard releases are maintainer steps).

## Technical approach

- **Single source of truth.** The test reads `shopify.app.toml` (the `application_url` and the `[network_access]`
  list) instead of repeating the origin, so the toml, the pixel and the test cannot drift. A small TOML read is enough;
  if a parser is already in `node_modules` as a direct dependency, use it, otherwise read the two keys with a narrow
  regular expression. No new dependencies.
- **Test location.** `app/lib/network-access.test.ts`, next to the other Vitest files; it walks `extensions/*/` and
  skips `dist/`, `node_modules/` and `*.test.*`.
- **Environments.** Production is the only declared origin. In development the pixel posts to the tunnel; dev stores do
  not enforce the declaration without the testing preview, so nothing breaks there.

Access scopes added: none.

## Maintainer steps (not part of the PR)

1. After the merge, release the app with the toml declaration: `npx shopify app deploy` from
   `stores/vicubites/vicubites-app`. Shopify validates the list on deploy.
2. In the Dev Dashboard, confirm the "Allowed sources required" warning is gone and the new version lists
   `https://vicubites-app.vercel.app` under Network access.

## References

- [Declare network access](https://shopify.dev/docs/apps/build/security/storefront/declare-network-access)
- [App configuration](https://shopify.dev/docs/apps/build/cli-for-apps/app-configuration)
- `app/lib/refill/pixel.server.ts`, `extensions/refill-radar-pixel/src/index.ts`
- Related: Refill Radar pixel (spec 026)
