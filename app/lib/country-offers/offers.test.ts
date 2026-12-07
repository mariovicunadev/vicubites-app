import { describe, expect, it } from "vitest";

import { activeOffers } from "../../../extensions/checkout-country-offer/src/offer";
import { COUNTRY_OFFERS_KEY, matchesOffer, readOffers, validateOfferForm, type CountryOffer } from "./offers";

const offer: CountryOffer = { country: "VE", code: "SHIPVE", discountId: "gid://shopify/DiscountCodeNode/1", active: true };
const state = { offers: [offer], countries: ["US", "VE"] };

const form = (country: string, code: string) => {
  const data = new FormData();
  data.set("country", country);
  data.set("code", code);
  return data;
};

describe("validateOfferForm", () => {
  it("accepts a free country and cleans the code", () => {
    expect(validateOfferForm(form("US", " ship-us "), state)).toEqual({
      ok: true,
      value: { country: "US", code: "SHIP-US" },
    });
  });

  it.each([
    ["a taken country", "VE", "OTHER", "country"],
    ["a country the store doesn't ship to", "FR", "OTHER", "country"],
    ["a taken code", "US", "shipve", "code"],
    ["a short code", "US", "AB", "code"],
    ["a code with spaces", "US", "SHIP US", "code"],
  ])("rejects %s", (_, country, code, field) => {
    const result = validateOfferForm(form(country, code), state);
    expect(result.ok ? [] : Object.keys(result.fieldErrors)).toEqual([field]);
  });
});

describe("readOffers", () => {
  it("drops incomplete offers and anything that isn't a list", () => {
    expect(readOffers([offer, null, { country: "US" }])).toEqual([offer]);
    expect(readOffers(undefined)).toEqual([]);
    expect(readOffers({})).toEqual([]);
  });

  it("saves a list the checkout block can read", () => {
    const value = JSON.stringify([offer, { ...offer, country: "US", active: false }]);
    const metafields = [{ target: { type: "shop" }, metafield: { key: COUNTRY_OFFERS_KEY, value } }];
    expect(activeOffers(metafields)).toEqual([offer]);
  });
});

describe("matchesOffer", () => {
  const discount = {
    __typename: "DiscountCodeFreeShipping",
    destinationSelection: { __typename: "DiscountCountries", countries: ["VE"], includeRestOfWorld: false },
  };

  it("takes over only a free shipping code for that country alone", () => {
    expect(matchesOffer(discount, "VE")).toBe(true);
    expect(matchesOffer(discount, "US")).toBe(false);
    expect(matchesOffer({ __typename: "DiscountCodeBasic" }, "VE")).toBe(false);
    expect(
      matchesOffer({ ...discount, destinationSelection: { __typename: "DiscountCountryAll" } }, "VE"),
    ).toBe(false);
    expect(
      matchesOffer({ ...discount, destinationSelection: { ...discount.destinationSelection, countries: ["US", "VE"] } }, "VE"),
    ).toBe(false);
  });
});
