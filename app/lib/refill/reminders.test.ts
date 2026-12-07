import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  refillForecast: { findMany: vi.fn(), findFirst: vi.fn() },
  refillReminder: { findMany: vi.fn(), upsert: vi.fn() },
  refillPreference: { findMany: vi.fn() },
}));
const fireRefillDue = vi.hoisted(() => vi.fn());
const createKlaviyoEvent = vi.hoisted(() => vi.fn());
const adminGraphql = vi.hoisted(() => vi.fn());

vi.mock("../../db.server", () => ({ default: db }));
vi.mock("../flow/trigger.server", () => ({ fireRefillDue }));
vi.mock("../klaviyo/client.server", () => ({ createKlaviyoEvent }));
vi.mock("../admin/graphql.server", () => ({ adminGraphql }));

import { previewReminders, sendDueReminders, sendOneReminder } from "./reminders.server";

const now = new Date("2026-11-04T12:00:00Z");
const graphql = vi.fn() as never;
const forecast = {
  shop: "vicubites.myshopify.com",
  customerId: "gid://shopify/Customer/1",
  species: "dog",
  basis: "cadence",
  daysOfFood: 30,
  runOutOn: "2026-11-10",
};

describe("sendDueReminders", () => {
  beforeEach(() => {
    db.refillForecast.findMany.mockResolvedValue([forecast]);
    db.refillReminder.findMany.mockResolvedValue([]);
    db.refillReminder.upsert.mockResolvedValue({});
    db.refillPreference.findMany.mockResolvedValue([]);
    adminGraphql.mockResolvedValue({
      nodes: [{ id: forecast.customerId, defaultEmailAddress: { emailAddress: "a@example.com", marketingState: "SUBSCRIBED" } }],
    });
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("fires Flow without a Klaviyo key", async () => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "");
    const runs = await sendDueReminders(graphql, forecast.shop, { now });
    expect(runs.KLAVIYO).toBeNull();
    expect(runs.FLOW).toEqual({ sent: 1, alreadySent: 0, optedOut: 0, noEmail: 0, notSubscribed: 0, failed: 0 });
    expect(fireRefillDue).toHaveBeenCalledWith(graphql, expect.objectContaining({ customerId: forecast.customerId, daysLeft: 6 }));
    expect(createKlaviyoEvent).not.toHaveBeenCalled();
  });

  it("keeps sending to Klaviyo when Flow fails, and records each channel", async () => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "test-key");
    fireRefillDue.mockRejectedValueOnce(new Error("Flow down"));
    const runs = await sendDueReminders(graphql, forecast.shop, { now });
    expect(runs.FLOW).toEqual({ sent: 0, alreadySent: 0, optedOut: 0, noEmail: 0, notSubscribed: 0, failed: 1 });
    expect(runs.KLAVIYO).toEqual({ sent: 1, alreadySent: 0, optedOut: 0, noEmail: 0, notSubscribed: 0, failed: 0 });
    const statuses = db.refillReminder.upsert.mock.calls.map(([args]) => [args.create.channel, args.create.status]);
    expect(statuses).toEqual([
      ["KLAVIYO", "SENT"],
      ["FLOW", "FAILED"],
    ]);
  });

  it("keeps firing Flow when Klaviyo fails", async () => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "test-key");
    createKlaviyoEvent.mockRejectedValueOnce(new Error("Klaviyo down"));
    const runs = await sendDueReminders(graphql, forecast.shop, { now });
    expect(runs.KLAVIYO).toEqual({ sent: 0, alreadySent: 0, optedOut: 0, noEmail: 0, notSubscribed: 0, failed: 1 });
    expect(runs.FLOW).toEqual({ sent: 1, alreadySent: 0, optedOut: 0, noEmail: 0, notSubscribed: 0, failed: 0 });
  });

  it("skips what each channel already sent", async () => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "test-key");
    db.refillReminder.findMany.mockResolvedValue([{ ...forecast, channel: "FLOW" }]);
    const runs = await sendDueReminders(graphql, forecast.shop, { now });
    expect(runs.FLOW).toEqual({ sent: 0, alreadySent: 1, optedOut: 0, noEmail: 0, notSubscribed: 0, failed: 0 });
    expect(runs.KLAVIYO).toEqual({ sent: 1, alreadySent: 0, optedOut: 0, noEmail: 0, notSubscribed: 0, failed: 0 });
    expect(fireRefillDue).not.toHaveBeenCalled();
  });

  it("skips customers who turned reminders off, on both channels", async () => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "test-key");
    db.refillPreference.findMany.mockResolvedValue([{ customerId: forecast.customerId }]);
    const runs = await sendDueReminders(graphql, forecast.shop, { now });
    expect(runs.KLAVIYO).toEqual({ sent: 0, alreadySent: 0, optedOut: 1, noEmail: 0, notSubscribed: 0, failed: 0 });
    expect(runs.FLOW).toEqual({ sent: 0, alreadySent: 0, optedOut: 1, noEmail: 0, notSubscribed: 0, failed: 0 });
    expect(db.refillPreference.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ reminders: false }) }),
    );
    expect(fireRefillDue).not.toHaveBeenCalled();
    expect(createKlaviyoEvent).not.toHaveBeenCalled();
    expect(db.refillReminder.upsert).not.toHaveBeenCalled();
  });

  it("keeps opt-outs and delivered reminders in separate counters", async () => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "");
    const other = { ...forecast, customerId: "gid://shopify/Customer/2" };
    const third = { ...forecast, customerId: "gid://shopify/Customer/3" };
    db.refillForecast.findMany.mockResolvedValue([forecast, other, third]);
    db.refillPreference.findMany.mockResolvedValue([{ customerId: other.customerId }]);
    db.refillReminder.findMany.mockResolvedValue([{ ...third, channel: "FLOW" }]);
    const runs = await sendDueReminders(graphql, forecast.shop, { now });
    expect(runs.FLOW).toEqual({ sent: 1, alreadySent: 1, optedOut: 1, noEmail: 0, notSubscribed: 0, failed: 0 });
  });

  it("counts a customer without email as noEmail, and sends nothing", async () => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "test-key");
    adminGraphql.mockResolvedValue({ nodes: [{ id: forecast.customerId, defaultEmailAddress: null }] });
    const runs = await sendDueReminders(graphql, forecast.shop, { now });
    expect(runs.KLAVIYO).toEqual({ sent: 0, alreadySent: 0, optedOut: 0, noEmail: 1, notSubscribed: 0, failed: 0 });
    expect(runs.FLOW?.notSubscribed).toBe(1);
    expect(db.refillReminder.upsert).not.toHaveBeenCalled();
  });

  it.each(["", "test-key"])("sends nothing to a customer who isn't subscribed (Klaviyo key: '%s')", async (key) => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", key);
    adminGraphql.mockResolvedValue({
      nodes: [{ id: forecast.customerId, defaultEmailAddress: { emailAddress: "a@example.com", marketingState: "UNSUBSCRIBED" } }],
    });
    const runs = await sendDueReminders(graphql, forecast.shop, { now, force: true });
    expect(runs.FLOW?.notSubscribed).toBe(1);
    expect(fireRefillDue).not.toHaveBeenCalled();
    expect(createKlaviyoEvent).not.toHaveBeenCalled();
  });

  it("uses the original unique_id normally and a resend one when forced", async () => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "test-key");
    await sendDueReminders(graphql, forecast.shop, { now });
    expect(createKlaviyoEvent.mock.calls[0][1].data.attributes.unique_id).toBe("refill-due:1:dog:2026-11-10");

    createKlaviyoEvent.mockClear();
    db.refillReminder.findMany.mockResolvedValue([
      { ...forecast, channel: "KLAVIYO" },
      { ...forecast, channel: "FLOW" },
    ]);
    const later = new Date("2026-11-05T09:30:00Z");
    const runs = await sendDueReminders(graphql, forecast.shop, { now: later, force: true });
    expect(runs.KLAVIYO?.sent).toBe(1);
    expect(createKlaviyoEvent.mock.calls[0][1].data.attributes.unique_id).toBe(
      `refill-due:1:dog:2026-11-10:resend-${later.getTime()}`,
    );
    const last = db.refillReminder.upsert.mock.calls.at(-1)?.[0];
    expect(last.update.sentAt).toEqual(later);
  });

  it("never bypasses an opt-out with force", async () => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "test-key");
    db.refillPreference.findMany.mockResolvedValue([{ customerId: forecast.customerId }]);
    const runs = await sendDueReminders(graphql, forecast.shop, { now, force: true });
    expect(runs.KLAVIYO?.optedOut).toBe(1);
    expect(runs.FLOW?.optedOut).toBe(1);
    expect(fireRefillDue).not.toHaveBeenCalled();
    expect(createKlaviyoEvent).not.toHaveBeenCalled();
  });
});

describe("sendOneReminder", () => {
  beforeEach(() => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "");
    db.refillForecast.findFirst.mockResolvedValue(forecast);
    adminGraphql.mockResolvedValue({
      nodes: [{ id: forecast.customerId, defaultEmailAddress: { emailAddress: "a@example.com", marketingState: "SUBSCRIBED" } }],
    });
    db.refillForecast.findMany.mockResolvedValue([forecast]);
    db.refillReminder.findMany.mockResolvedValue([]);
    db.refillReminder.upsert.mockResolvedValue({});
    db.refillPreference.findMany.mockResolvedValue([]);
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("rejects an invalid customer ID, species or a forecast that is not due, sending nothing", async () => {
    const bad = [
      { customerId: "1", species: "dog", code: "invalid_customer" },
      { customerId: "gid://shopify/Customer/1; x", species: "dog", code: "invalid_customer" },
      { customerId: forecast.customerId, species: "bird", code: "invalid_species" },
    ];
    for (const { code, ...input } of bad) {
      expect(await sendOneReminder(graphql, forecast.shop, { ...input, now })).toEqual({ error: code, errorCode: code });
    }
    const valid = { customerId: forecast.customerId, species: "dog", now };
    db.refillForecast.findFirst.mockResolvedValue(null);
    expect(await sendOneReminder(graphql, forecast.shop, valid)).toEqual({ error: "not_due", errorCode: "not_due" });
    db.refillForecast.findFirst.mockResolvedValue({ ...forecast, runOutOn: "2027-03-01" });
    expect(await sendOneReminder(graphql, forecast.shop, valid)).toEqual({ error: "not_due", errorCode: "not_due" });
    expect(fireRefillDue).not.toHaveBeenCalled();
    expect(createKlaviyoEvent).not.toHaveBeenCalled();
  });

  it("sends for a valid due forecast and scopes the plan to that customer and species", async () => {
    const result = await sendOneReminder(graphql, forecast.shop, { customerId: forecast.customerId, species: "dog", now });
    expect(result).toMatchObject({ error: null, runs: { FLOW: { sent: 1 } } });
    expect(db.refillForecast.findMany).toHaveBeenCalledWith({
      where: { shop: forecast.shop, customerId: forecast.customerId, species: "dog" },
    });
  });

  it("with force for an opted-out customer sends nothing and reports optedOut", async () => {
    db.refillPreference.findMany.mockResolvedValue([{ customerId: forecast.customerId }]);
    const result = await sendOneReminder(graphql, forecast.shop, {
      customerId: forecast.customerId,
      species: "dog",
      now,
      force: true,
    });
    expect(result).toMatchObject({ error: null, runs: { FLOW: { optedOut: 1, sent: 0 } } });
    expect(fireRefillDue).not.toHaveBeenCalled();
  });
});

describe("previewReminders", () => {
  beforeEach(() => {
    vi.stubEnv("KLAVIYO_PRIVATE_KEY", "test-key");
    db.refillForecast.findMany.mockResolvedValue([forecast]);
    db.refillReminder.findMany.mockResolvedValue([]);
    db.refillPreference.findMany.mockResolvedValue([]);
    adminGraphql.mockResolvedValue({
      nodes: [{ id: forecast.customerId, defaultEmailAddress: { emailAddress: "a@example.com", marketingState: "SUBSCRIBED" } }],
    });
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("sends and writes nothing, and exposes no email address", async () => {
    const rows = await previewReminders(graphql, forecast.shop, now);
    expect(rows.map((r) => [r.channel, r.outcome])).toEqual([
      ["KLAVIYO", "send"],
      ["FLOW", "send"],
    ]);
    expect(JSON.stringify(rows)).not.toContain("@");
    expect(createKlaviyoEvent).not.toHaveBeenCalled();
    expect(fireRefillDue).not.toHaveBeenCalled();
    expect(db.refillReminder.upsert).not.toHaveBeenCalled();
  });
});
