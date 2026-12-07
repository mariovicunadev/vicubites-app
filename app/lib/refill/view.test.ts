import { describe, expect, it } from "vitest";

import { refillCopy } from "./copy";
import type { PlannedReminder } from "./reminder-plan";
import {
  filterRows,
  hasSent,
  outcomeText,
  parseOptedOutFilter,
  reminderLineText,
  reminderStatus,
  safeError,
  toRefillRow,
  type StoredReminder,
} from "./view";

const TODAY = "2026-11-03";
const CUSTOMER = "gid://shopify/Customer/10463501877486";

function row(runOutOn: string, extras: Parameters<typeof toRefillRow>[2] = {}) {
  return toRefillRow(
    { customerId: CUSTOMER, species: "dog", basis: "cadence", runOutOn, lastOrderOn: "2026-11-20" },
    TODAY,
    extras,
  );
}

describe("toRefillRow", () => {
  it("links the customer by numeric ID and keeps codes for the copy module", () => {
    expect(row("2026-11-12")).toMatchObject({
      adminId: "10463501877486",
      species: "dog",
      basis: "cadence",
      lastOrderOn: "2026-11-20",
      daysLeft: 9,
      tone: "caution",
      dueSoon: true,
      optedOut: false,
    });
  });

  it("marks overdue forecasts critical and distant ones neutral", () => {
    expect(row("2026-10-30")).toMatchObject({ tone: "critical", dueSoon: true, daysLeft: -4 });
    expect(row("2026-12-09")).toMatchObject({ tone: "neutral", dueSoon: false });
  });

  it("carries the opt-out", () => {
    expect(row("2026-11-12", { optedOut: true }).optedOut).toBe(true);
  });
});

describe("opted-out filter", () => {
  const rows = [{ id: 1, optedOut: false }, { id: 2, optedOut: true }, { id: 3, optedOut: false }];

  it("defaults to hide for a missing, empty or unknown value", () => {
    for (const value of [undefined, null, "", "all", "HIDE"]) expect(parseOptedOutFilter(value)).toBe("hide");
    expect(parseOptedOutFilter("show")).toBe("show");
    expect(parseOptedOutFilter("only")).toBe("only");
  });

  it("filters rows", () => {
    expect(filterRows(rows, "hide").map((r) => r.id)).toEqual([1, 3]);
    expect(filterRows(rows, "show").map((r) => r.id)).toEqual([1, 2, 3]);
    expect(filterRows(rows, "only").map((r) => r.id)).toEqual([2]);
  });
});

describe("safeError", () => {
  it("replaces email addresses and cuts to 200 characters", () => {
    expect(safeError("Rejected for ana.b+x@example.co.uk by server")).toBe("Rejected for [email] by server");
    expect(safeError("x".repeat(300))).toHaveLength(200);
    expect(safeError(null)).toBe("");
  });
});

describe("reminderStatus", () => {
  const base = { customerId: CUSTOMER, species: "dog", runOutOn: "2026-11-12" };
  const stored = (over: Partial<StoredReminder>): StoredReminder => ({
    ...base,
    channel: "FLOW",
    status: "SENT",
    error: null,
    sentAt: new Date("2026-11-04T10:00:00Z"),
    ...over,
  });
  const lines = (r: ReturnType<typeof row>, s: StoredReminder[], plan: PlannedReminder[] = []) => reminderStatus(r, s, plan);

  it("joins one line per channel and ignores an older run-out date", () => {
    const result = lines(row("2026-11-12"), [
      stored({}),
      stored({ channel: "KLAVIYO", status: "FAILED", error: "Rejected for a@b.co" }),
      stored({ runOutOn: "2026-10-01", channel: "KLAVIYO", status: "SENT" }),
    ]);
    expect(result).toEqual([
      { channel: "KLAVIYO", kind: "failed", error: "Rejected for [email]" },
      { channel: "FLOW", kind: "sent", sentAt: "2026-11-04T10:00:00.000Z" },
    ]);
    const en = refillCopy("en");
    expect(result.map((l) => reminderLineText(en, l))).toEqual([
      "Klaviyo: Failed (Rejected for [email])",
      "Flow: Sent (Nov 4, 2026)",
    ]);
    expect(hasSent({ reminder: result })).toBe(true);
  });

  it("says Not sent yet for a due customer with nothing sent", () => {
    const result = lines(row("2026-11-12"), []);
    expect(result.map((l) => l.kind)).toEqual(["pending", "pending"]);
    expect(reminderLineText(refillCopy("en"), result[0])).toBe("Klaviyo: Not sent yet");
    expect(hasSent({ reminder: result })).toBe(false);
  });

  it("says Not due beyond the window", () => {
    expect(lines(row("2026-12-30"), []).map((l) => reminderLineText(refillCopy("en"), l))).toEqual([
      "Klaviyo: Not due",
      "Flow: Not due",
    ]);
  });

  it("says Skipped for an opted-out customer, a missing email and a channel that is off", () => {
    const en = refillCopy("en");
    expect(lines(row("2026-11-12", { optedOut: true }), []).map((l) => reminderLineText(en, l))).toEqual([
      "Klaviyo: Skipped: opted out",
      "Flow: Skipped: opted out",
    ]);
    const plan: PlannedReminder[] = [
      { ...base, daysLeft: 9, channel: "KLAVIYO", outcome: "no_email" },
      { ...base, daysLeft: 9, channel: "FLOW", outcome: "send" },
    ];
    expect(lines(row("2026-11-12"), [], plan).map((l) => reminderLineText(en, l))).toEqual([
      "Klaviyo: Skipped: no email address",
      "Flow: Not sent yet",
    ]);
    const off: PlannedReminder[] = [{ ...base, daysLeft: 9, channel: "KLAVIYO", outcome: "channel_off" }];
    expect(lines(row("2026-11-12"), [], off)[0]).toMatchObject({ kind: "skipped", reason: "channel_off" });
  });
});

describe("outcomeText", () => {
  it("describes the outcome in words", () => {
    const es = refillCopy("es");
    expect(outcomeText(es, "send")).toBe("Se enviará");
    expect(outcomeText(es, "opted_out")).toBe("Omitido: sin recordatorios");
    expect(outcomeText(refillCopy("en"), "no_email")).toBe("Skipped: no email address");
  });
});
