import { daysLeft, isDueSoon } from "./forecast";
import { reminderKey, REMINDER_CHANNELS, type ReminderChannel, type ReminderTarget, type SentReminder } from "./reminder-channels";

/**
 * What a run does with one forecast on one channel:
 * - `send`: it will be delivered;
 * - `already_sent`: the channel delivered it for this run-out date;
 * - `opted_out`: the customer turned reminders off in checkout;
 * - `no_email`: Klaviyo needs an address and the customer has none;
 * - `not_subscribed`: the customer doesn't get the store's emails;
 * - `channel_off`: the channel isn't connected;
 * - `not_due`: the run-out date is beyond the due-soon window.
 */
export type ReminderOutcome = "send" | "already_sent" | "opted_out" | "no_email" | "not_subscribed" | "channel_off" | "not_due";

export interface PlannedReminder extends ReminderTarget {
  daysLeft: number;
  channel: ReminderChannel;
  outcome: ReminderOutcome;
}

export interface PlanInput {
  forecasts: readonly ReminderTarget[];
  /** Reminders already delivered (status SENT), any channel. */
  sent: readonly SentReminder[];
  optedOut: ReadonlySet<string>;
  /** Customers known to have an email address. Only IDs: addresses never reach the plan. */
  withEmail: ReadonlySet<string>;
  /** Customers subscribed to email marketing in Shopify. */
  subscribed: ReadonlySet<string>;
  /** Channels that are connected. */
  channels: readonly ReminderChannel[];
  /** `YYYY-MM-DD`, UTC. */
  today: string;
  /** Resend what a channel already delivered. Never bypasses an opt-out, a missing email or subscription, or a disconnected channel. */
  force?: boolean;
}

/**
 * One entry per forecast and channel, deciding what a run would do. Pure: the
 * caller gathers the inputs and executes the `send` entries.
 */
export function planReminders({ forecasts, sent, optedOut, withEmail, subscribed, channels, today, force = false }: PlanInput): PlannedReminder[] {
  const delivered = new Set(sent.map((reminder) => `${reminder.channel}|${reminderKey(reminder)}`));
  const plan: PlannedReminder[] = [];
  for (const forecast of forecasts) {
    for (const channel of REMINDER_CHANNELS) {
      plan.push({
        customerId: forecast.customerId,
        species: forecast.species,
        runOutOn: forecast.runOutOn,
        daysLeft: daysLeft(forecast, today),
        channel,
        outcome: outcomeFor(forecast, channel),
      });
    }
  }
  return plan;

  function outcomeFor(forecast: ReminderTarget, channel: ReminderChannel): ReminderOutcome {
    if (!isDueSoon(forecast, today)) return "not_due";
    if (optedOut.has(forecast.customerId)) return "opted_out";
    if (!channels.includes(channel)) return "channel_off";
    if (!force && delivered.has(`${channel}|${reminderKey(forecast)}`)) return "already_sent";
    if (channel === "KLAVIYO" && !withEmail.has(forecast.customerId)) return "no_email";
    if (!subscribed.has(forecast.customerId)) return "not_subscribed";
    return "send";
  }
}

/** Counters of one channel in a run. */
export interface ReminderRun {
  sent: number;
  /** Already delivered for the same run-out date. */
  alreadySent: number;
  optedOut: number;
  /** Klaviyo only: the customer has no email address. */
  noEmail: number;
  notSubscribed: number;
  failed: number;
}

/** One run per channel; `null` when the channel isn't connected. */
export type ReminderRuns = Record<ReminderChannel, ReminderRun | null>;

export function emptyRun(): ReminderRun {
  return { sent: 0, alreadySent: 0, optedOut: 0, noEmail: 0, notSubscribed: 0, failed: 0 };
}

/** The skip counters of a plan; `sent` and `failed` start at zero and are filled while sending. */
export function countRun(plan: readonly PlannedReminder[], channels: readonly ReminderChannel[]): ReminderRuns {
  const runs: ReminderRuns = {
    KLAVIYO: channels.includes("KLAVIYO") ? emptyRun() : null,
    FLOW: channels.includes("FLOW") ? emptyRun() : null,
  };
  for (const { channel, outcome } of plan) {
    const run = runs[channel];
    if (!run) continue;
    if (outcome === "already_sent") run.alreadySent++;
    else if (outcome === "opted_out") run.optedOut++;
    else if (outcome === "no_email") run.noEmail++;
    else if (outcome === "not_subscribed") run.notSubscribed++;
  }
  return runs;
}
