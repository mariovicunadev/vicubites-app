import { describe, expect, it } from "vitest";

import { activeOffers, offerState } from "./offer";

const checkout = { code: "SHIPVE", appliedCodes: [], shippingCost: 11, canUpdateCodes: true, isBusiness: false };

describe("offerState", () => {
  it("offers the code to a shopper who pays shipping", () => {
    expect(offerState(checkout)).toBe("available");
    expect(offerState({ ...checkout, appliedCodes: ["WELCOME10"] })).toBe("available");
  });

  it.each([
    ["shipping already free", { shippingCost: 0 }],
    ["shipping not calculated", { shippingCost: undefined }],
    ["codes locked", { canUpdateCodes: false }],
    ["a business buyer", { isBusiness: true }],
    ["a code that doesn't cover the shipping", { appliedCodes: ["SHIPVE"] }],
  ])("hides with %s", (_, change) => {
    expect(offerState({ ...checkout, ...change })).toBe("hidden");
  });

  it("confirms a claimed code, whatever its case", () => {
    expect(offerState({ ...checkout, appliedCodes: ["shipve"], shippingCost: 0 })).toBe("claimed");
  });
});

describe("activeOffers", () => {
  const entry = (value: string, type = "shop") => [{ target: { type }, metafield: { key: "country-offers", value } }];

  it("keeps the offers that are on", () => {
    const on = { country: "VE", code: "SHIPVE", active: true };
    expect(activeOffers(entry(JSON.stringify([on, { country: "US", code: "SHIPUS", active: false }])))).toEqual([on]);
  });

  it("returns none when the list is missing or unreadable", () => {
    expect(activeOffers([])).toEqual([]);
    expect(activeOffers(entry("{"))).toEqual([]);
    expect(activeOffers(entry("{}"))).toEqual([]);
    expect(activeOffers(entry("[null]"))).toEqual([]);
    expect(activeOffers(entry("[]", "product"))).toEqual([]);
  });
});
