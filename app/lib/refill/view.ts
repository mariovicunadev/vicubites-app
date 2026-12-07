import { legacyId } from "../health/product";
import type { RefillCopy } from "./copy";
import { formatDate } from "./copy";
import { daysLeft, isDueSoon } from "./forecast";
import { reminderKey, REMINDER_CHANNELS, type ReminderChannel } from "./reminder-channels";
import type { PlannedReminder } from "./reminder-plan";

export type RefillTone = "critical" | "caution" | "neutral";

/** Why a channel skips a due customer. */
export type SkipReason = "opted_out" | "no_email" | "not_subscribed" | "channel_off";

/** One channel's line in the Reminder column. Text is built at render time, in the staff language. */
export interface ReminderLine {
  channel: ReminderChannel;
  kind: "sent" | "failed" | "skipped" | "pending" | "not_due";
  /** ISO timestamp, for `sent`. */
  sentAt?: string;
  /** Stored error, already scrubbed with `safeError`, for `failed`. */
  error?: string;
  reason?: SkipReason;
}

export interface RefillRow {
  customerId: string;
  /** Numeric ID for `shopify://admin/customers/{id}` links. */
  adminId: string;
  /** `dog` or `cat`; the label comes from the copy module. */
  species: string;
  /** `estimate` or `cadence`; the label comes from the copy module. */
  basis: string;
  runOutOn: string;
  lastOrderOn: string;
  daysLeft: number;
  tone: RefillTone;
  dueSoon: boolean;
  /** The customer turned reminders off in checkout. */
  optedOut: boolean;
  reminder: ReminderLine[];
}

/**
 * One table row per forecast. Customers show by ID only: the page needs no
 * name or email (protected customer data level 2), and the link opens the
 * customer in the admin for anyone allowed to see more.
 */
export function toRefillRow(
  forecast: { customerId: string; species: string; basis: string; runOutOn: string; lastOrderOn: string },
  today: string,
  extras: { optedOut?: boolean; reminder?: ReminderLine[] } = {},
): RefillRow {
  const left = daysLeft(forecast, today);
  const dueSoon = isDueSoon(forecast, today);
  return {
    customerId: forecast.customerId,
    adminId: legacyId(forecast.customerId),
    species: forecast.species,
    basis: forecast.basis,
    runOutOn: forecast.runOutOn,
    lastOrderOn: forecast.lastOrderOn,
    daysLeft: left,
    tone: left < 0 ? "critical" : dueSoon ? "caution" : "neutral",
    dueSoon,
    optedOut: extras.optedOut ?? false,
    reminder: extras.reminder ?? [],
  };
}

export type OptedOutFilter = "hide" | "show" | "only";

/** Anything other than `show` or `only` hides opted-out customers. */
export function parseOptedOutFilter(value: unknown): OptedOutFilter {
  return value === "show" || value === "only" ? value : "hide";
}

export function filterRows<T extends { optedOut: boolean }>(rows: readonly T[], filter: OptedOutFilter): T[] {
  if (filter === "show") return [...rows];
  return rows.filter((row) => (filter === "only" ? row.optedOut : !row.optedOut));
}

/** A stored reminder result, as read from the database. */
export interface StoredReminder {
  customerId: string;
  species: string;
  runOutOn: string;
  channel: string;
  status: string;
  error: string | null;
  sentAt: Date | string;
}

/** Hides email addresses and cuts a stored error to 200 characters. */
export function safeError(error: string | null | undefined): string {
  return (error ?? "").replace(/[^\s@<>()"',;]+@[^\s@<>()"',;]+/g, "[email]").slice(0, 200);
}

/**
 * The Reminder column of one forecast: one line per channel, from the stored
 * result of the current run-out date (older dates are ignored) or, when
 * nothing was stored, from what the plan says a run would do.
 */
export function reminderStatus(
  row: Pick<RefillRow, "customerId" | "species" | "runOutOn" | "dueSoon" | "optedOut">,
  stored: readonly StoredReminder[],
  plan: readonly PlannedReminder[],
): ReminderLine[] {
  const key = reminderKey(row);
  const results = new Map(stored.filter((r) => reminderKey(r) === key).map((r) => [r.channel, r]));
  const planned = new Map(plan.filter((p) => reminderKey(p) === key).map((p) => [p.channel, p.outcome]));

  return REMINDER_CHANNELS.map((channel): ReminderLine => {
    const result = results.get(channel);
    if (result?.status === "SENT") {
      return { channel, kind: "sent", sentAt: new Date(result.sentAt).toISOString() };
    }
    if (result?.status === "FAILED") return { channel, kind: "failed", error: safeError(result.error) };
    if (!row.dueSoon) return { channel, kind: "not_due" };
    if (row.optedOut) return { channel, kind: "skipped", reason: "opted_out" };
    const outcome = planned.get(channel);
    if (outcome === "no_email" || outcome === "not_subscribed" || outcome === "channel_off") {
      return { channel, kind: "skipped", reason: outcome };
    }
    return { channel, kind: "pending" };
  });
}

/** The text of one Reminder line, e.g. `Flow: Sent (Nov 20, 2026)`. */
export function reminderLineText(copy: RefillCopy, line: ReminderLine): string {
  let text: string;
  switch (line.kind) {
    case "sent":
      text = copy.status.sent(formatDate(copy.locale, line.sentAt ?? ""));
      break;
    case "failed":
      text = copy.status.failed(line.error ?? "");
      break;
    case "skipped":
      text = copy.status.skipped(copy.outcomes[line.reason ?? "opted_out"]);
      break;
    case "pending":
      text = copy.status.notSentYet;
      break;
    default:
      text = copy.status.notDue;
  }
  return copy.status.line(copy.channels[line.channel], text);
}

export function lineTone(line: ReminderLine): "success" | "critical" | "caution" | "neutral" {
  if (line.kind === "sent") return "success";
  if (line.kind === "failed") return "critical";
  return line.kind === "pending" ? "caution" : "neutral";
}

/** Whether any channel already delivered the current run-out date: the row offers Resend, not Send. */
export function hasSent(row: Pick<RefillRow, "reminder">): boolean {
  return row.reminder.some((line) => line.kind === "sent");
}

/** Preview outcome in words: `Will send`, `Skipped: opted out`, ... */
export function outcomeText(copy: RefillCopy, outcome: PlannedReminder["outcome"]): string {
  if (outcome === "send" || outcome === "already_sent" || outcome === "not_due") return copy.outcomes[outcome];
  return copy.status.skipped(copy.outcomes[outcome]);
}
