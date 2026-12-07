import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";

import prisma from "../../db.server";
import { adminGraphql } from "../admin/graphql.server";
import { fireRefillDue } from "../flow/trigger.server";
import { createKlaviyoEvent } from "../klaviyo/client.server";
import { refillDueEvent } from "../klaviyo/event";
import { daysLeft, isDueSoon, type ForecastBasis, type Species } from "./forecast";
import { optedOutCustomers } from "./preference.server";
import type { SendErrorCode } from "./copy";
import { REMINDER_CHANNELS, reminderKey, type ReminderChannel } from "./reminder-channels";
import { countRun, planReminders, type PlannedReminder, type ReminderRuns } from "./reminder-plan";

type AdminGraphql = AdminApiContext["graphql"];

/** Emails are read by ID at send time, never stored or logged. */
const REFILL_REMINDER_EMAILS = `#graphql
  query refillReminderEmails($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Customer {
        id
        defaultEmailAddress {
          emailAddress
          marketingState
        }
      }
    }
  }
`;

/** The `nodes` query takes up to 250 IDs. */
const EMAIL_BATCH = 250;

export type ReminderStatus = "SENT" | "FAILED";

export type { ReminderRun, ReminderRuns } from "./reminder-plan";

/** The Klaviyo private key, from the server environment; null when Klaviyo isn't connected. */
export function klaviyoKey(): string | null {
  return process.env.KLAVIYO_PRIVATE_KEY || null;
}

interface CustomerEmail {
  address: string;
  /** Subscribed to email marketing in Shopify. */
  subscribed: boolean;
}

async function customerEmails(graphql: AdminGraphql, customerIds: string[]): Promise<Map<string, CustomerEmail>> {
  const emails = new Map<string, CustomerEmail>();
  for (let start = 0; start < customerIds.length; start += EMAIL_BATCH) {
    const { nodes } = await adminGraphql(graphql, REFILL_REMINDER_EMAILS, {
      variables: { ids: customerIds.slice(start, start + EMAIL_BATCH) },
    });
    for (const node of nodes) {
      const email = node && "defaultEmailAddress" in node ? node.defaultEmailAddress : null;
      if (node && "id" in node && email?.emailAddress) {
        emails.set(node.id, { address: email.emailAddress, subscribed: email.marketingState === "SUBSCRIBED" });
      }
    }
  }
  return emails;
}

type StoredForecast = Awaited<ReturnType<typeof prisma.refillForecast.findMany>>[number];

interface Delivery {
  forecast: StoredForecast;
  daysLeft: number;
}

/** Sends one reminder on one channel; throws to record a failure. */
type Deliver = (delivery: Delivery) => Promise<void>;

async function klaviyoDelivery(
  graphql: AdminGraphql,
  targets: readonly StoredForecast[],
  apiKey: string,
  now: Date,
  force: boolean,
): Promise<Deliver> {
  const emails = await customerEmails(graphql, [...new Set(targets.map((f) => f.customerId))]);
  // A deliberate resend needs its own unique_id: Klaviyo ignores a repeated one.
  const suffix = force ? `:resend-${now.getTime()}` : "";
  return async ({ forecast, daysLeft: left }) => {
    const email = emails.get(forecast.customerId)?.address;
    if (!email) throw new Error("The customer has no email address.");
    await createKlaviyoEvent(
      apiKey,
      refillDueEvent(
        {
          customerId: forecast.customerId,
          email,
          species: forecast.species as Species,
          basis: forecast.basis as ForecastBasis,
          daysOfFood: forecast.daysOfFood,
          runOutOn: forecast.runOutOn,
          daysLeft: left,
        },
        now,
        suffix,
      ),
    );
  };
}

function flowDelivery(graphql: AdminGraphql): Deliver {
  return ({ forecast, daysLeft: left }) =>
    fireRefillDue(graphql, {
      customerId: forecast.customerId,
      species: forecast.species as Species,
      runOutOn: forecast.runOutOn,
      daysLeft: left,
      basis: forecast.basis as ForecastBasis,
    });
}

export interface PlanOptions {
  customerId?: string;
  species?: Species;
  now?: Date;
  /** Resend what a channel already delivered. */
  force?: boolean;
}

export interface LoadedPlan {
  plan: PlannedReminder[];
  /** The stored forecasts the plan refers to. */
  forecasts: StoredForecast[];
  runs: ReminderRuns;
  today: string;
}

/**
 * Gathers what `planReminders` needs: forecasts, delivered reminders, opt-outs
 * and which customers have an email and are subscribed (IDs only). Reads, never writes or sends.
 */
export async function loadReminderPlan(
  graphql: AdminGraphql,
  shop: string,
  { customerId, species, now = new Date(), force = false }: PlanOptions = {},
): Promise<LoadedPlan> {
  const apiKey = klaviyoKey();
  const channels: ReminderChannel[] = apiKey ? ["KLAVIYO", "FLOW"] : ["FLOW"];
  const today = now.toISOString().slice(0, 10);

  const forecasts = await prisma.refillForecast.findMany({
    where: { shop, ...(customerId ? { customerId } : {}), ...(species ? { species } : {}) },
  });
  const due = forecasts.filter((forecast) => isDueSoon(forecast, today));
  if (due.length === 0) {
    const none = new Set<string>();
    const plan = planReminders({ forecasts, sent: [], optedOut: none, withEmail: none, subscribed: none, channels, today, force });
    return { plan, forecasts, runs: countRun(plan, channels), today };
  }

  const dueCustomers = [...new Set(due.map((f) => f.customerId))];
  const optedOut = await optedOutCustomers(shop, dueCustomers);
  const sent = await prisma.refillReminder.findMany({
    where: { shop, status: "SENT", customerId: { in: dueCustomers } },
    select: { customerId: true, species: true, runOutOn: true, channel: true },
  });

  // Only customers a channel could still send to need a lookup. The addresses are dropped here.
  const delivered = new Set(sent.map((r) => `${r.channel}|${reminderKey(r)}`));
  const pending = due.filter(
    (f) => !optedOut.has(f.customerId) && (force || channels.some((channel) => !delivered.has(`${channel}|${reminderKey(f)}`))),
  );
  const emails = await customerEmails(graphql, [...new Set(pending.map((f) => f.customerId))]);
  const withEmail = new Set(emails.keys());
  const subscribed = new Set([...emails].filter(([, email]) => email.subscribed).map(([id]) => id));

  const plan = planReminders({ forecasts, sent, optedOut, withEmail, subscribed, channels, today, force });
  return { plan, forecasts, runs: countRun(plan, channels), today };
}

/**
 * Delivers the plan's `send` entries: a `Refill Due` event in Klaviyo and the
 * `Refill due` Flow trigger. Each channel is recorded on its own, so a failure
 * in one never blocks the other. Flow needs no key: it is always on. Opted-out
 * and unsubscribed customers, missing emails and disconnected channels are never sent, even with `force`.
 */
export async function sendDueReminders(
  graphql: AdminGraphql,
  shop: string,
  options: PlanOptions = {},
): Promise<ReminderRuns> {
  const { now = new Date(), force = false } = options;
  const apiKey = klaviyoKey();
  const { plan, forecasts, runs, today } = await loadReminderPlan(graphql, shop, options);
  const byKey = new Map(forecasts.map((forecast) => [reminderKey(forecast), forecast]));

  for (const channel of REMINDER_CHANNELS) {
    const run = runs[channel];
    if (!run) continue;
    const pending = plan
      .filter((entry) => entry.channel === channel && entry.outcome === "send")
      .map((entry) => byKey.get(reminderKey(entry)))
      .filter((forecast): forecast is StoredForecast => forecast !== undefined);
    if (pending.length === 0) continue;

    let deliver: Deliver;
    try {
      deliver =
        channel === "KLAVIYO" ? await klaviyoDelivery(graphql, pending, apiKey ?? "", now, force) : flowDelivery(graphql);
    } catch (cause) {
      // Setting up a channel (reading emails) failed: count its reminders as failed, keep the other channel going.
      run.failed += pending.length;
      console.error(`${channel} reminders not sent`, cause instanceof Error ? cause.message : cause);
      continue;
    }

    for (const forecast of pending) {
      let status: ReminderStatus = "SENT";
      let error: string | null = null;
      try {
        await deliver({ forecast, daysLeft: daysLeft(forecast, today) });
      } catch (cause) {
        status = "FAILED";
        error = cause instanceof Error ? cause.message : `${channel} request failed.`;
      }
      const key = { shop, customerId: forecast.customerId, species: forecast.species, runOutOn: forecast.runOutOn, channel };
      await prisma.refillReminder.upsert({
        where: { shop_customerId_species_runOutOn_channel: key },
        create: { ...key, status, error, sentAt: now },
        update: { status, error, sentAt: now },
      });
      run[status === "SENT" ? "sent" : "failed"]++;
    }
  }
  return runs;
}

const CUSTOMER_GID = /^gid:\/\/shopify\/Customer\/\d+$/;

/** A validation failure is a code the page translates; `error` repeats it for callers that only read `error`. */
export type SendOneResult = { error: SendErrorCode; errorCode: SendErrorCode } | { error: null; runs: ReminderRuns };

const fail = (code: SendErrorCode): SendOneResult => ({ error: code, errorCode: code });

/**
 * Sends (or, with `force`, resends) one customer's reminder for one species.
 * Validates the input and that a due-soon forecast of this shop exists first.
 */
export async function sendOneReminder(
  graphql: AdminGraphql,
  shop: string,
  input: { customerId: unknown; species: unknown; force?: boolean; now?: Date },
): Promise<SendOneResult> {
  const { customerId, species, force = false, now = new Date() } = input;
  if (typeof customerId !== "string" || !CUSTOMER_GID.test(customerId)) return fail("invalid_customer");
  if (species !== "dog" && species !== "cat") return fail("invalid_species");
  const forecast = await prisma.refillForecast.findFirst({ where: { shop, customerId, species } });
  if (!forecast || !isDueSoon(forecast, now.toISOString().slice(0, 10))) {
    return fail("not_due");
  }
  return { error: null, runs: await sendDueReminders(graphql, shop, { customerId, species, now, force }) };
}

/** One preview line: what a run would do. No name, no email. */
export interface PreviewRow {
  customerId: string;
  species: string;
  channel: ReminderChannel;
  daysLeft: number;
  outcome: PlannedReminder["outcome"];
}

/** What "Send due reminders" would do now. Reads only: nothing is sent or written. */
export async function previewReminders(graphql: AdminGraphql, shop: string, now = new Date()): Promise<PreviewRow[]> {
  const { plan } = await loadReminderPlan(graphql, shop, { now });
  return plan
    .filter((entry) => entry.outcome !== "not_due")
    .map(({ customerId, species, channel, daysLeft: left, outcome }) => ({ customerId, species, channel, daysLeft: left, outcome }));
}

/** Stored delivery results of the shop, for the status column. */
export function loadReminderRows(shop: string) {
  return prisma.refillReminder.findMany({
    where: { shop },
    select: { customerId: true, species: true, runOutOn: true, channel: true, status: true, error: true, sentAt: true },
  });
}

export interface ChannelStatus {
  connected: boolean;
  lastSentAt: string | null;
  sent: number;
  failed: number;
}

/** The latest reminder results per channel, for the Refill Radar page. */
export async function loadReminderStatus(shop: string): Promise<Record<ReminderChannel, ChannelStatus>> {
  const status = async (channel: ReminderChannel, connected: boolean): Promise<ChannelStatus> => {
    const [last, sent, failed] = await Promise.all([
      prisma.refillReminder.findFirst({ where: { shop, channel }, orderBy: { sentAt: "desc" }, select: { sentAt: true } }),
      prisma.refillReminder.count({ where: { shop, channel, status: "SENT" } }),
      prisma.refillReminder.count({ where: { shop, channel, status: "FAILED" } }),
    ]);
    return { connected, lastSentAt: last?.sentAt.toISOString() ?? null, sent, failed };
  };
  const [KLAVIYO, FLOW] = await Promise.all([status("KLAVIYO", klaviyoKey() !== null), status("FLOW", true)]);
  return { KLAVIYO, FLOW };
}
