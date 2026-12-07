import { describe, expect, it } from "vitest";

import { canEditLine, maxQuantity, parseQuantity } from "./quantity";

describe("canEditLine", () => {
  const line = { lineComponents: [], parentRelationship: null };
  it("allows a plain line", () => expect(canEditLine(line, true)).toBe(true));
  it("follows the checkout instructions", () => expect(canEditLine(line, false)).toBe(false));
  it("skips bundles", () => expect(canEditLine({ ...line, lineComponents: [{}] }, true)).toBe(false));
  it("skips children of another line", () => expect(canEditLine({ ...line, parentRelationship: {} }, true)).toBe(false));
});

describe("maxQuantity", () => {
  it("uses the setting", () => expect(maxQuantity(4, false)).toBe(4));
  it("falls back to 6", () => expect(maxQuantity(undefined, false)).toBe(6));
  it("has no maximum for a business", () => expect(maxQuantity(4, true)).toBeUndefined());
});

describe("parseQuantity", () => {
  it.each([["1", 1], ["6", 6]])("accepts %s", (value, expected) => expect(parseQuantity(value, 6)).toBe(expected));
  it.each(["", "0", "-1", "1.5", "7", "abc"])("rejects %j", (value) => expect(parseQuantity(value, 6)).toBeNull());
  it("accepts a large business quantity", () => expect(parseQuantity("48", undefined)).toBe(48));
});
