import type { ReminderChannel } from "./reminder-channels";
import type { ReminderRun } from "./reminder-plan";

/** Why one channel did not deliver a single-customer send. */
export type RowProblem = "alreadySent" | "optedOut" | "noEmail" | "notSubscribed" | "failed";

/**
 * What a single-customer send means for the person who clicked it: which channels delivered and, per channel,
 * why it did not. The row's badges already show the new status, so the page only needs to say what went wrong.
 */
export interface RowOutcome {
  sent: ReminderChannel[];
  problems: { channel: ReminderChannel; problem: RowProblem }[];
}

const CHANNELS: readonly ReminderChannel[] = ["KLAVIYO", "FLOW"];

export function rowOutcome(runs: Record<ReminderChannel, ReminderRun | null>): RowOutcome {
  const outcome: RowOutcome = { sent: [], problems: [] };
  for (const channel of CHANNELS) {
    const run = runs[channel];
    if (!run) continue; // channel not connected: the page says so elsewhere
    if (run.sent > 0) outcome.sent.push(channel);
    else if (run.failed > 0) outcome.problems.push({ channel, problem: "failed" });
    else if (run.noEmail > 0) outcome.problems.push({ channel, problem: "noEmail" });
    else if (run.notSubscribed > 0) outcome.problems.push({ channel, problem: "notSubscribed" });
    else if (run.optedOut > 0) outcome.problems.push({ channel, problem: "optedOut" });
    else if (run.alreadySent > 0) outcome.problems.push({ channel, problem: "alreadySent" });
  }
  return outcome;
}
