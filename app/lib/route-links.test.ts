import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROUTES_DIR = join(process.cwd(), "app", "routes");

// Inside the admin iframe a plain anchor loads a new document without the session token, so in-app
// navigation must go through React Router's <Link> (or a Polaris element with href).
describe("in-app links", () => {
  it("never render a plain anchor to an /app path", () => {
    const offenders = readdirSync(ROUTES_DIR)
      .filter((name) => name.endsWith(".tsx"))
      .flatMap((name) => {
        const source = readFileSync(join(ROUTES_DIR, name), "utf8");
        return [...source.matchAll(/<a\b[^>]*\shref=(["'{`]+)\/app\b/g)].map(() => name);
      });

    expect(offenders).toEqual([]);
  });
});
