import { describe, expect, it } from "vitest";

import {
  bagGramsFrom,
  consentChecked,
  consentView,
  hasDryFood,
  isDryFoodLine,
  remindersOff,
  sameResource,
  type AppMetafieldEntry,
} from "./refill";

const DOG_FOOD = "gid://shopify/Product/1";
const TREATS = "gid://shopify/Product/2";
const DOG_BAG = "gid://shopify/ProductVariant/11";
const TREAT_PACK = "gid://shopify/ProductVariant/21";
const DOG = "gid://shopify/Metaobject/101";

function field(type: string, id: string, key: string, value: string): AppMetafieldEntry {
  return { target: { type, id }, metafield: { namespace: "custom", key, value } };
}

function appField(type: string, key: string, value: string | boolean): AppMetafieldEntry {
  return { target: { type, id: "1" }, metafield: { namespace: "$app", key, value } };
}

const catalog: AppMetafieldEntry[] = [
  field("product", DOG_FOOD, "species", DOG),
  field("product", DOG_FOOD, "kcal_per_kg", "3600"),
  field("variant", DOG_BAG, "bag_grams", "7000"),
  field("product", TREATS, "species", DOG),
  field("product", TREATS, "kcal_per_kg", "3300"),
];

const dryBag = { productId: DOG_FOOD, variantId: DOG_BAG };
const treatBag = { productId: TREATS, variantId: TREAT_PACK };

describe("bagGramsFrom", () => {
  it("reads positive integer grams only", () => {
    expect(bagGramsFrom("7000")).toBe(7000);
    expect(bagGramsFrom("1500")).toBe(1500);
    expect(bagGramsFrom("0")).toBeNull();
    expect(bagGramsFrom("1.5 kg")).toBeNull();
    expect(bagGramsFrom(null)).toBeNull();
  });
});

describe("dry food detection", () => {
  it("needs a bag weight, a species reference and calories", () => {
    expect(isDryFoodLine(dryBag, catalog)).toBe(true);
    expect(isDryFoodLine(treatBag, catalog)).toBe(false);
    expect(isDryFoodLine(dryBag, catalog.filter(({ metafield }) => metafield.key !== "kcal_per_kg"))).toBe(false);
    expect(isDryFoodLine(dryBag, catalog.filter(({ metafield }) => metafield.key !== "species"))).toBe(false);
  });

  it("never reads translated text: a species label or a Size option does not count", () => {
    const translated = [
      field("product", DOG_FOOD, "species", "Perro"),
      field("product", DOG_FOOD, "kcal_per_kg", "3600"),
      field("variant", DOG_BAG, "bag_grams", "7000"),
    ];
    expect(isDryFoodLine(dryBag, translated)).toBe(false);
  });

  it("matches metafield targets given as bare IDs, as checkout sends them", () => {
    const fromCheckout: AppMetafieldEntry[] = [
      field("product", "9599873810670", "species", DOG),
      field("product", "9599873810670", "kcal_per_kg", "3700"),
      field("variant", "52001", "bag_grams", "7000"),
    ];
    const line = { productId: "gid://shopify/Product/9599873810670", variantId: "gid://shopify/ProductVariant/52001" };
    expect(isDryFoodLine(line, fromCheckout)).toBe(true);
  });

  it("finds dry food anywhere in the cart", () => {
    expect(hasDryFood([treatBag, dryBag], catalog)).toBe(true);
    expect(hasDryFood([treatBag], catalog)).toBe(false);
    expect(hasDryFood([], catalog)).toBe(false);
  });
});

describe("sameResource", () => {
  it("compares GIDs and bare IDs", () => {
    expect(sameResource("gid://shopify/Product/1", "1")).toBe(true);
    expect(sameResource("gid://shopify/Product/1", "gid://shopify/Product/1")).toBe(true);
    expect(sameResource("gid://shopify/Product/1", "11")).toBe(false);
  });
});

describe("consentChecked", () => {
  it("starts unticked and follows the choice made in this checkout", () => {
    expect(consentChecked(catalog)).toBe(false);
    expect(consentChecked([appField("cart", "email_consent", "true")])).toBe(true);
    expect(consentChecked([appField("cart", "email_consent", true)])).toBe(true);
    expect(consentChecked([appField("cart", "email_consent", "false")])).toBe(false);
  });

  it("ignores the earlier reminder choice", () => {
    expect(consentChecked([appField("customer", "refill_reminders", "true")])).toBe(false);
  });
});

describe("remindersOff", () => {
  it("is true only for a saved no", () => {
    expect(remindersOff(catalog)).toBe(false);
    expect(remindersOff([appField("customer", "refill_reminders", "true")])).toBe(false);
    expect(remindersOff([appField("customer", "refill_reminders", "false")])).toBe(true);
  });
});

describe("consentView", () => {
  const guest = { dryFood: true, subscribed: false, remindersOff: false, canChoose: true };

  it("picks the text from the cart", () => {
    expect(consentView(guest)).toBe("refill");
    expect(consentView({ ...guest, dryFood: false })).toBe("news");
  });

  it("shows a subscriber no box, and nothing without dry food", () => {
    expect(consentView({ ...guest, subscribed: true })).toBe("listed");
    expect(consentView({ ...guest, subscribed: true, dryFood: false })).toBeNull();
  });

  it("lets a subscriber who turned reminders off turn them back on", () => {
    expect(consentView({ ...guest, subscribed: true, remindersOff: true })).toBe("refill");
    expect(consentView({ ...guest, subscribed: true, remindersOff: true, dryFood: false })).toBeNull();
  });

  it("shows no box where the choice can't be saved", () => {
    expect(consentView({ ...guest, canChoose: false })).toBeNull();
    expect(consentView({ ...guest, subscribed: true, canChoose: false })).toBe("listed");
  });
});
