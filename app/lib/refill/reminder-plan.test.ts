import { describe, expect, it } from "vitest";

import { countRun, planReminders, type PlanInput } from "./reminder-plan";

const TODAY = "2026-11-04";
const dog = { customerId: "gid://shopify/Customer/1", species: "dog", runOutOn: "2026-11-10" };
const later = { customerId: "gid://shopify/Customer/2", species: "cat", runOutOn: "2027-01-10" };

function plan(overrides: Partial<PlanInput> = {}) {
  return planReminders({
    forecasts: [dog],
    sent: [],
    optedOut: new Set(),
    withEmail: new Set([dog.customerId]),
    subscribed: new Set([dog.customerId]),
    channels: ["KLAVIYO", "FLOW"],
    today: TODAY,
    ...overrides,
  });
}

const outcomes = (entries: ReturnType<typeof plan>) => Object.fromEntries(entries.map((e) => [e.channel, e.outcome]));

describe("planReminders", () => {
  it("sends on every connected channel", () => {
    expect(outcomes(plan())).toEqual({ KLAVIYO: "send", FLOW: "send" });
    expect(plan()[0]).toMatchObject({ customerId: dog.customerId, species: "dog", runOutOn: dog.runOutOn, daysLeft: 6 });
  });

  it("skips an opted-out customer on both channels", () => {
    expect(outcomes(plan({ optedOut: new Set([dog.customerId]) }))).toEqual({ KLAVIYO: "opted_out", FLOW: "opted_out" });
  });

  it("reports no_email on Klaviyo only", () => {
    expect(outcomes(plan({ withEmail: new Set() }))).toEqual({ KLAVIYO: "no_email", FLOW: "send" });
  });

  it("skips a customer without a subscription on both channels, even with force", () => {
    const skipped = { KLAVIYO: "not_subscribed", FLOW: "not_subscribed" };
    expect(outcomes(plan({ subscribed: new Set() }))).toEqual(skipped);
    expect(outcomes(plan({ subscribed: new Set(), force: true }))).toEqual(skipped);
  });

  it("reports channel_off when Klaviyo has no key", () => {
    expect(outcomes(plan({ channels: ["FLOW"] }))).toEqual({ KLAVIYO: "channel_off", FLOW: "send" });
  });

  it("reports already_sent per channel", () => {
    expect(outcomes(plan({ sent: [{ ...dog, channel: "FLOW" }] }))).toEqual({ KLAVIYO: "send", FLOW: "already_sent" });
  });

  it("reports not_due beyond the window", () => {
    expect(outcomes(plan({ forecasts: [later] }))).toEqual({ KLAVIYO: "not_due", FLOW: "not_due" });
  });

  it("with force, resends what was delivered but keeps every other skip", () => {
    const sent = [
      { ...dog, channel: "FLOW" },
      { ...dog, channel: "KLAVIYO" },
    ];
    expect(outcomes(plan({ sent, force: true }))).toEqual({ KLAVIYO: "send", FLOW: "send" });
    expect(outcomes(plan({ sent, force: true, optedOut: new Set([dog.customerId]) }))).toEqual({
      KLAVIYO: "opted_out",
      FLOW: "opted_out",
    });
    expect(outcomes(plan({ sent, force: true, withEmail: new Set() })).KLAVIYO).toBe("no_email");
    expect(outcomes(plan({ sent, force: true, channels: ["FLOW"] })).KLAVIYO).toBe("channel_off");
  });
});

describe("countRun", () => {
  it("counts skips apart and leaves sent and failed at zero", () => {
    const entries = plan({
      forecasts: [dog, { ...dog, customerId: "gid://shopify/Customer/3" }, { ...dog, customerId: "gid://shopify/Customer/4" }],
      optedOut: new Set(["gid://shopify/Customer/3"]),
      withEmail: new Set([dog.customerId]),
      sent: [{ ...dog, channel: "FLOW" }],
    });
    expect(countRun(entries, ["KLAVIYO", "FLOW"])).toEqual({
      KLAVIYO: { sent: 0, alreadySent: 0, optedOut: 1, noEmail: 1, notSubscribed: 0, failed: 0 },
      FLOW: { sent: 0, alreadySent: 1, optedOut: 1, noEmail: 0, notSubscribed: 1, failed: 0 },
    });
  });

  it("returns null for a channel that is off", () => {
    expect(countRun(plan({ channels: ["FLOW"] }), ["FLOW"]).KLAVIYO).toBeNull();
  });
});
