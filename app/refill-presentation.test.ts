import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ loader: {} as Record<string, unknown>, fetcher: {} as Record<string, unknown>, search: "" }));
vi.mock("./shopify.server", () => ({ authenticate: { admin: vi.fn() } }));
vi.mock("./db.server", () => ({ default: {} }));
vi.mock("./lib/bulk/jobs.server", () => ({ refreshStaleJobs: vi.fn() }));
vi.mock("./lib/app-url.server", () => ({ getAppUrl: vi.fn() }));
vi.mock("./lib/refill/events.server", () => ({ loadReminderMetrics: vi.fn() }));
vi.mock("./lib/refill/pixel.server", () => ({ connectRefillPixel: vi.fn(), findRefillPixel: vi.fn(), syncRefillPixel: vi.fn() }));
vi.mock("./lib/refill/preference.server", () => ({ countOptedOut: vi.fn(), optedOutCustomers: vi.fn() }));
vi.mock("./lib/refill/definitions.server", () => ({ loadMissingDefinitions: vi.fn() }));
vi.mock("./lib/refill/store.server", () => ({
  loadForecasts: vi.fn(),
  processLatestRefillLoad: vi.fn(),
  rewriteForecasts: vi.fn(),
  startRefillLoad: vi.fn(),
}));
vi.mock("./lib/refill/reminders.server", () => ({
  loadReminderPlan: vi.fn(),
  loadReminderRows: vi.fn(),
  loadReminderStatus: vi.fn(),
  previewReminders: vi.fn(),
  sendDueReminders: vi.fn(),
  sendOneReminder: vi.fn(),
}));
vi.mock("react-router", async (importOriginal) => ({
  ...await importOriginal<typeof import("react-router")>(),
  useLoaderData: () => state.loader,
  useFetcher: () => ({ state: "idle", submit: vi.fn(), ...state.fetcher }),
  useRevalidator: () => ({ state: "idle", revalidate: vi.fn() }),
  useSubmit: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(state.search)],
  Form: ({ children, ...props }: Record<string, unknown>) => createElement("form", props, children as never),
}));

import RefillRadar from "./routes/app.refill";
import { toRefillRow, reminderStatus } from "./lib/refill/view";

const TODAY = "2026-11-03";
function row(id: number, runOutOn: string, extras: { optedOut?: boolean } = {}) {
  const base = toRefillRow(
    { customerId: `gid://shopify/Customer/${id}`, species: "dog", basis: "cadence", runOutOn, lastOrderOn: "2026-11-20" },
    TODAY,
    extras,
  );
  return { ...base, reminder: reminderStatus(base, [], []) };
}
const status = { connected: true, lastSentAt: null, sent: 0, failed: 0 };

function load(locale: "en" | "es", over: Record<string, unknown> = {}) {
  state.loader = {
    error: null,
    locale,
    optedOutFilter: "hide",
    optedOutRows: 2,
    load: null,
    totalRows: 3,
    dueSoon: [row(1, "2026-11-12"), row(2, "2026-11-10", { optedOut: true })],
    later: [row(3, "2026-12-30")],
    pixelConnected: true,
    missingDefinitions: [],
    funnel: { repeatOrders: 1234, viewed: 0, clicked: 0, reorders: 0 },
    reminders: { KLAVIYO: { ...status, connected: false }, FLOW: status },
    optedOut: 2,
    ...over,
  };
}

beforeEach(() => {
  state.fetcher = {};
  state.search = "";
});

describe("Refill Radar presentation", () => {
  it("renders the Send button only on due rows that did not opt out", () => {
    load("en");
    const html = renderToStaticMarkup(createElement(RefillRadar));
    expect(html.match(/Send reminder to customer/g)).toHaveLength(1);
    expect(html).toContain("Send reminder to customer 1 for Dog");
    expect(html).not.toContain("customer 2 for Dog");
    expect(html).not.toContain("customer 3 for Dog");
    expect(html).toContain("Opted out");
    expect(html).toContain("2 customers turned reminders off: hidden.");
    expect(html).not.toContain(">Apply<");
    expect(html).toContain('aria-describedby="refill-opted-out-note"');
    expect(html).toContain('for="refill-opted-out"');
    expect(html.match(/scope="col"/g)?.length).toBeGreaterThan(10);
    expect(html).toContain("no daily schedule");
    expect(html).toContain("Nov 20, 2026");
  });

  it("reads in Spanish with Spanish dates and numbers", () => {
    load("es");
    const html = renderToStaticMarkup(createElement(RefillRadar));
    expect(html).toContain("Enviar recordatorio al cliente 1 para Perro");
    expect(html).toContain("20 nov 2026");
    expect(html).toContain("1.234");
    expect(html).toContain("2 clientes desactivaron los recordatorios: ocultos.");
    expect(html).not.toContain("Send");
  });

  it("offers Resend when a channel already sent", () => {
    load("en", {
      dueSoon: [
        {
          ...row(1, "2026-11-12"),
          reminder: [{ channel: "FLOW", kind: "sent", sentAt: "2026-11-04T10:00:00.000Z" }],
        },
      ],
    });
    const html = renderToStaticMarkup(createElement(RefillRadar));
    expect(html).toContain("Resend reminder to customer 1 for Dog");
    expect(html).toContain("Flow: Sent (Nov 4, 2026)");
    expect(html).not.toContain("Confirm resend");
  });

  it("after a send shows only what did not go out, never the raw counters", () => {
    load("en");
    const run = { sent: 0, alreadySent: 0, optedOut: 0, noEmail: 0, notSubscribed: 0, failed: 0 };
    state.fetcher = { data: { error: null, runs: { KLAVIYO: { ...run, noEmail: 1 }, FLOW: { ...run, sent: 1 } } } };
    const html = renderToStaticMarkup(createElement(RefillRadar));
    expect(html).toContain("Klaviyo: not sent, the customer has no email address.");
    expect(html).not.toContain("already sent 0");
    expect(html).not.toContain("failed 0");
  });

  it("announces a clean send without visible counters", () => {
    load("en");
    const run = { sent: 1, alreadySent: 0, optedOut: 0, noEmail: 0, notSubscribed: 0, failed: 0 };
    state.fetcher = { data: { error: null, runs: { KLAVIYO: run, FLOW: run } } };
    const html = renderToStaticMarkup(createElement(RefillRadar));
    expect(html).toContain('class="visually-hidden">Reminder sent.</p>');
  });

  it("keeps the language and embedded parameters in the filter form", () => {
    load("en");
    state.search = "locale=es&host=abc&shop=x.myshopify.com&embedded=1&other=1";
    const html = renderToStaticMarkup(createElement(RefillRadar));
    for (const name of ["locale", "host", "shop", "embedded"]) expect(html).toContain(`type="hidden" name="${name}"`);
    expect(html).not.toContain('name="other"');
  });
});
