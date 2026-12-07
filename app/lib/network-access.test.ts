import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { pixelSettings } from "./refill/pixel.server";

// Shopify enforces the `[network_access]` declaration on the online store: an origin that storefront code
// contacts without being declared is blocked. These tests keep `shopify.app.toml` and the code in step.
// Rules: https://shopify.dev/docs/apps/build/security/storefront/declare-network-access

const ROOT = process.cwd();
const EXTENSIONS_DIR = join(ROOT, "extensions");
const MAX_SOURCES = 30;

const toml = readFileSync(join(ROOT, "shopify.app.toml"), "utf8");

/** The body of one `[section]`, up to the next table header. */
function tomlSection(name: string): string | null {
  const start = toml.search(new RegExp(`^\\[${name}\\]\\s*$`, "m"));
  if (start === -1) return null;
  const rest = toml.slice(start).split(/\r?\n/).slice(1);
  const end = rest.findIndex((line) => line.startsWith("["));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n");
}

function tomlStringArray(section: string, key: string): string[] | null {
  const match = section.match(new RegExp(`^${key}\\s*=\\s*\\[([^\\]]*)\\]`, "m"));
  if (!match) return null;
  return [...match[1].matchAll(/"([^"]*)"/g)].map((item) => item[1]);
}

const applicationUrl = toml.match(/^application_url\s*=\s*"([^"]+)"/m)?.[1] ?? "";
const networkAccess = tomlSection("network_access") ?? "";
const allowedSources = tomlStringArray(networkAccess, "allowed_sources") ?? [];

/** `https://*.cdn.example.com` covers subdomains only, never the base host. */
function isDeclared(origin: string): boolean {
  return allowedSources.some((source) => {
    if (!source.includes("*.")) return source === origin;
    const [scheme, host] = source.split("://*.");
    const url = new URL(origin);
    return url.protocol === `${scheme}:` && url.hostname.endsWith(`.${host}`);
  });
}

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    if (["node_modules", "dist", "generated"].includes(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** Code that ships to the shopper: extension sources, theme extension assets and Liquid. */
function storefrontSources(): string[] {
  return readdirSync(EXTENSIONS_DIR)
    .flatMap((extension) =>
      ["src", "assets", "blocks", "snippets"].flatMap((dir) => filesUnder(join(EXTENSIONS_DIR, extension, dir))),
    )
    .filter((path) => /\.(tsx?|js|liquid)$/.test(path) && !/\.test\.[jt]sx?$/.test(path));
}

/** Drops block, line and Liquid comments, where documentation links live. */
function stripComments(source: string): string {
  return source
    .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

describe("network access declaration", () => {
  it("declares allowed sources and no navigation hosts", () => {
    expect(tomlStringArray(networkAccess, "allowed_sources")).not.toBeNull();
    expect(networkAccess).not.toMatch(/^allowed_navigation_hosts\s*=/m);
  });

  it("follows the documented format for every source", () => {
    expect(allowedSources.length).toBeLessThanOrEqual(MAX_SOURCES);
    for (const source of allowedSources) {
      expect(source, source).toBe(source.toLowerCase());
      expect(source, source).toMatch(/^(https|wss):\/\/(\*\.)?[a-z0-9.-]+$/);
      expect(source, source).not.toMatch(/:443$|\/$|localhost|^\w+:\/\/\d+\.\d+\.\d+\.\d+/);
    }
  });

  it("covers every absolute origin in storefront code", () => {
    const undeclared = storefrontSources().flatMap((path) => {
      const source = stripComments(readFileSync(path, "utf8"));
      return [...source.matchAll(/\b(?:https?|wss):\/\/[^\s"'`)<>{}]+/g)]
        .map((match) => new URL(match[0]).origin)
        .filter((origin) => !isDeclared(origin))
        .map((origin) => `${path.slice(ROOT.length + 1).replaceAll("\\", "/")}: ${origin}`);
    });

    expect(undeclared).toEqual([]);
  });

  it("declares the origin the web pixel posts to", () => {
    const { endpoint } = JSON.parse(pixelSettings(applicationUrl)) as { endpoint: string };

    expect(isDeclared(new URL(endpoint).origin)).toBe(true);
  });

  it("would flag an undeclared origin", () => {
    expect(isDeclared("https://tracker.example.com")).toBe(false);
  });
});
