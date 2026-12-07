import { describe, expect, it } from "vitest";

import { currentStage, nextStage } from "./stages";
import { createTrackingNumber, readTrackingNumber } from "./tracking-number.server";

describe("currentStage", () => {
  const shipped = (...events: string[]) => [{ status: "SUCCESS", events }];

  it.each([
    ["confirmed", []],
    ["confirmed", [{ status: "CANCELLED", events: ["DELIVERED"] }]],
    ["shipped", shipped()],
    ["shipped", shipped("CONFIRMED")],
    ["in_transit", shipped("IN_TRANSIT")],
    ["out_for_delivery", shipped("OUT_FOR_DELIVERY", "IN_TRANSIT")],
    ["delivered", shipped("IN_TRANSIT", "DELIVERED")],
  ])("is %s", (stage, fulfillments) => {
    expect(currentStage(fulfillments)).toBe(stage);
  });

  it("ends at delivered", () => {
    expect(nextStage("confirmed")).toBe("shipped");
    expect(nextStage("delivered")).toBeNull();
  });
});

describe("tracking numbers", () => {
  const shop = "test.myshopify.com";
  const number = createTrackingNumber(shop, "#1043", "test-secret");

  it("gives back the order number, whatever the case and spaces", () => {
    expect(number).toMatch(/^VB1043-[0-9A-F]{10}$/);
    expect(readTrackingNumber(shop, ` ${number.toLowerCase()} `, "test-secret")).toBe("1043");
  });

  it("rejects another order, shop or secret, and anything malformed", () => {
    expect(readTrackingNumber(shop, number.replace("1043", "1044"), "test-secret")).toBeNull();
    expect(readTrackingNumber("other.myshopify.com", number, "test-secret")).toBeNull();
    expect(readTrackingNumber(shop, number, "other-secret")).toBeNull();
    expect(readTrackingNumber(shop, "VB1043", "test-secret")).toBeNull();
    expect(readTrackingNumber(shop, "", "test-secret")).toBeNull();
  });
});
