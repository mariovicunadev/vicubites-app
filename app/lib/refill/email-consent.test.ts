import { afterEach, describe, expect, it, vi } from "vitest";

const adminGraphql = vi.hoisted(() => vi.fn());
vi.mock("../admin/graphql.server", () => ({ adminGraphql }));

import { subscriptionDate } from "./email-consent";
import { subscribeFromOrder } from "./email-consent.server";
import type { OrderData } from "./orders";

const ordered = "2026-12-07T10:00:00.000Z";
const now = new Date("2026-12-07T10:01:00Z");

describe("subscriptionDate", () => {
  it("uses the order's date for a customer without consent", () => {
    expect(subscriptionDate(ordered, { state: "NOT_SUBSCRIBED", updatedAt: null }, now)).toBe(ordered);
  });

  it("never dates consent before the customer's current record", () => {
    const updatedAt = "2026-12-07T10:00:02.000Z";
    expect(subscriptionDate(ordered, { state: "NOT_SUBSCRIBED", updatedAt }, now)).toBe(updatedAt);
  });

  it("subscribes again someone who had unsubscribed before this order", () => {
    expect(subscriptionDate(ordered, { state: "UNSUBSCRIBED", updatedAt: "2026-12-01T10:00:00Z" }, now)).toBe(ordered);
  });

  it("doesn't undo an unsubscribe made after the order", () => {
    expect(subscriptionDate(ordered, { state: "UNSUBSCRIBED", updatedAt: "2026-12-07T10:00:30Z" }, now)).toBeNull();
  });

  it("ignores a replayed old order", () => {
    const late = new Date("2026-12-08T10:00:01Z");
    expect(subscriptionDate(ordered, { state: "UNSUBSCRIBED", updatedAt: null }, late)).toBeNull();
    expect(subscriptionDate("", { state: "NOT_SUBSCRIBED", updatedAt: null }, now)).toBeNull();
  });

  it("leaves every other state alone", () => {
    for (const state of ["SUBSCRIBED", "PENDING", "REDACTED", "INVALID"]) {
      expect(subscriptionDate(ordered, { state, updatedAt: null }, now)).toBeNull();
    }
  });
});

describe("subscribeFromOrder", () => {
  const graphql = vi.fn() as never;
  const order: OrderData = {
    id: "gid://shopify/Order/1",
    processedAt: ordered,
    customerId: "gid://shopify/Customer/1",
    isCompanyPurchase: false,
    emailConsent: true,
    refillReminders: null,
    lines: [],
  };
  const customer = { customer: { defaultEmailAddress: { marketingState: "NOT_SUBSCRIBED", marketingUpdatedAt: null } } };
  afterEach(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  it("reads and changes nothing when the box is unticked or the order has no customer", async () => {
    expect(await subscribeFromOrder(graphql, { ...order, emailConsent: false }, now)).toBe(false);
    expect(await subscribeFromOrder(graphql, { ...order, emailConsent: null }, now)).toBe(false);
    expect(await subscribeFromOrder(graphql, { ...order, customerId: null }, now)).toBe(false);
    expect(adminGraphql).not.toHaveBeenCalled();
  });

  it("subscribes the customer with the order's date", async () => {
    adminGraphql.mockResolvedValueOnce(customer).mockResolvedValueOnce({ customerEmailMarketingConsentUpdate: { userErrors: [] } });
    expect(await subscribeFromOrder(graphql, order, now)).toBe(true);
    expect(adminGraphql.mock.calls[1][2].variables.input).toEqual({
      customerId: order.customerId,
      emailMarketingConsent: { marketingState: "SUBSCRIBED", marketingOptInLevel: "SINGLE_OPT_IN", consentUpdatedAt: ordered },
    });
  });

  it("logs a rejected change and throws a failed request, so only the second is retried", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    adminGraphql
      .mockResolvedValueOnce(customer)
      .mockResolvedValueOnce({ customerEmailMarketingConsentUpdate: { userErrors: [{ field: null, message: "Bad" }] } });
    expect(await subscribeFromOrder(graphql, order, now)).toBe(false);
    expect(log).toHaveBeenCalledOnce();

    adminGraphql.mockRejectedValueOnce(new Error("down"));
    await expect(subscribeFromOrder(graphql, order, now)).rejects.toThrow("down");
  });
});
