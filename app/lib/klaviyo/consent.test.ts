import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { describe, expect, it, vi } from "vitest";

import { KlaviyoError } from "./client.server";
import { consentBody, consentChange } from "./consent";
import { isPermanentFailure, syncCustomerConsent } from "./consent.server";

const now = new Date("2026-12-07T12:00:00Z");
const recent = "2026-12-07T11:30:00Z";
const email = "demo@example.com";

describe("consentChange", () => {
  it("sends a recent yes with its date and a recent no", () => {
    expect(consentChange({ email, state: "SUBSCRIBED", updatedAt: recent }, now)).toEqual({
      action: "subscribe",
      email,
      consentedAt: recent,
    });
    expect(consentChange({ email, state: "UNSUBSCRIBED", updatedAt: recent }, now)).toEqual({ action: "unsubscribe", email });
  });

  it("moves a date Klaviyo would reject as too new to 10 minutes ago", () => {
    for (const updatedAt of ["2026-12-07T11:59:58Z", "2026-12-07T12:00:01Z"]) {
      expect(consentChange({ email, state: "SUBSCRIBED", updatedAt }, now)).toMatchObject({
        consentedAt: "2026-12-07T11:50:00.000Z",
      });
    }
  });

  it("sends nothing for other states, old consent or consent with no date", () => {
    for (const state of ["NOT_SUBSCRIBED", "PENDING", "REDACTED", "INVALID"]) {
      expect(consentChange({ email, state, updatedAt: recent }, now)).toBeNull();
    }
    expect(consentChange({ email, state: "SUBSCRIBED", updatedAt: "2026-12-06T11:00:00Z" }, now)).toBeNull();
    expect(consentChange({ email, state: "SUBSCRIBED", updatedAt: null }, now)).toBeNull();
  });
});

describe("consentBody", () => {
  it("keeps the consent date and skips the confirmation email", () => {
    const { type, attributes } = consentBody({ action: "subscribe", email, consentedAt: recent }).data;
    expect(type).toBe("profile-subscription-bulk-create-job");
    expect(attributes).toMatchObject({ historical_import: true, custom_source: "Shopify" });
    expect(attributes.profiles.data[0].attributes.subscriptions).toEqual({
      email: { marketing: { consent: "SUBSCRIBED", consented_at: recent } },
    });
  });

  it("unsubscribes the email channel only", () => {
    const { type, attributes } = consentBody({ action: "unsubscribe", email }).data;
    expect(type).toBe("profile-subscription-bulk-delete-job");
    expect(attributes.profiles.data[0].attributes.subscriptions).toEqual({
      email: { marketing: { consent: "UNSUBSCRIBED" } },
    });
  });
});

describe("syncCustomerConsent", () => {
  const shopify = (marketingState: string) =>
    vi.fn(() =>
      Promise.resolve(
        Response.json({
          data: { customer: { defaultEmailAddress: { emailAddress: email, marketingState, marketingUpdatedAt: recent } } },
        }),
      ),
    ) as unknown as AdminApiContext["graphql"];

  it.each([
    ["SUBSCRIBED", "subscribe", "https://a.klaviyo.com/api/profile-subscription-bulk-create-jobs"],
    ["UNSUBSCRIBED", "unsubscribe", "https://a.klaviyo.com/api/profile-subscription-bulk-delete-jobs"],
  ])("sends %s to its own endpoint", async (state, action, url) => {
    const send = vi.fn(() => Promise.resolve(new Response(null, { status: 202 })));
    expect(await syncCustomerConsent(shopify(state), "pk_test", "gid://shopify/Customer/42", { now, fetch: send })).toBe(action);
    expect(send).toHaveBeenCalledWith(url, expect.objectContaining({ method: "POST" }));
  });

  it("doesn't call Klaviyo without consent", async () => {
    const send = vi.fn();
    expect(await syncCustomerConsent(shopify("NOT_SUBSCRIBED"), "pk_test", "gid://shopify/Customer/42", { now, fetch: send })).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("isPermanentFailure", () => {
  it("retries rate limits, outages and network errors only", () => {
    expect(isPermanentFailure(new KlaviyoError(403, "scope"))).toBe(true);
    expect(isPermanentFailure(new KlaviyoError(429, "limit"))).toBe(false);
    expect(isPermanentFailure(new KlaviyoError(503, "down"))).toBe(false);
    expect(isPermanentFailure(new TypeError("fetch failed"))).toBe(false);
  });
});
