import { describe, expect, it } from "vitest";

import { offerState, textSetting } from "./offer";

const checkout = {
  country: "VE",
  offerCountry: "VE",
  code: "ENVIOVE",
  appliedCodes: [],
  shippingCost: 11,
  canUpdateCodes: true,
  isBusiness: false,
};

describe("offerState", () => {
  it("offers the code to a shopper in the country who pays shipping", () => {
    expect(offerState(checkout)).toBe("available");
    expect(offerState({ ...checkout, appliedCodes: ["WELCOME10"] })).toBe("available");
  });

  it.each([
    ["another country", { country: "US" }],
    ["no country yet", { country: undefined }],
    ["shipping already free", { shippingCost: 0 }],
    ["shipping not calculated", { shippingCost: undefined }],
    ["codes locked", { canUpdateCodes: false }],
    ["a business buyer", { isBusiness: true }],
    ["a code that doesn't cover the shipping", { appliedCodes: ["ENVIOVE"] }],
  ])("hides with %s", (_, change) => {
    expect(offerState({ ...checkout, ...change })).toBe("hidden");
  });

  it("confirms a claimed code, whatever its case", () => {
    expect(offerState({ ...checkout, appliedCodes: ["enviove"], shippingCost: 0 })).toBe("claimed");
  });
});

describe("textSetting", () => {
  it("cleans the text and falls back when empty", () => {
    expect(textSetting(" ve ", "US")).toBe("VE");
    expect(textSetting("  ", "VE")).toBe("VE");
    expect(textSetting(undefined, "VE")).toBe("VE");
  });
});
