import { useEffect, useRef, useState } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, useFetcher, useLoaderData, useRevalidator, useSearchParams, useSubmit } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";

import { AdminApiError } from "../lib/admin/errors";
import { getAppUrl } from "../lib/app-url.server";
import { refreshStaleJobs } from "../lib/bulk/jobs.server";
import { toJobView } from "../lib/bulk/job-view";
import { legacyId } from "../lib/health/product";
import {
  formatDate,
  formatNumber,
  localeFromAcceptLanguage,
  refillCopy,
  resolveRefillLocale,
  type RefillCopy,
  type RefillLocale,
  type SendErrorCode,
} from "../lib/refill/copy";
import { FUNNEL_DAYS } from "../lib/refill/events";
import { loadReminderMetrics } from "../lib/refill/events.server";
import { DUE_SOON_DAYS, REFERENCE_DAILY_KCAL } from "../lib/refill/forecast";
import { connectRefillPixel, findRefillPixel, syncRefillPixel } from "../lib/refill/pixel.server";
import { countOptedOut, optedOutCustomers } from "../lib/refill/preference.server";
import type { PlannedReminder, ReminderRun } from "../lib/refill/reminder-plan";
import { rowOutcome } from "../lib/refill/row-outcome";
import {
  loadReminderPlan,
  loadReminderRows,
  loadReminderStatus,
  previewReminders,
  sendDueReminders,
  sendOneReminder,
  type ChannelStatus,
  type PreviewRow,
} from "../lib/refill/reminders.server";
import { loadMissingDefinitions } from "../lib/refill/definitions.server";
import { loadForecasts, processLatestRefillLoad, rewriteForecasts, startRefillLoad } from "../lib/refill/store.server";
import {
  filterRows,
  hasSent,
  lineTone,
  outcomeText,
  parseOptedOutFilter,
  reminderLineText,
  reminderStatus,
  safeError,
  toRefillRow,
  type RefillRow,
} from "../lib/refill/view";
import { authenticate } from "../shopify.server";

const POLL_INTERVAL_MS = 3000;

/** Embedded-app and language parameters the filter form must carry, or the GET drops them. */
const KEPT_PARAMS = ["locale", "host", "shop", "embedded"];

/** The `locale` query parameter, then `Accept-Language`, then English. */
function requestLocale(request: Request): RefillLocale {
  const param = new URL(request.url).searchParams.get("locale");
  return param ? resolveRefillLocale(param) : localeFromAcceptLanguage(request.headers.get("accept-language"));
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const optedOutFilter = parseOptedOutFilter(new URL(request.url).searchParams.get("optedOut"));

  let error: string | null = null;
  let load = null;
  let pixelConnected = false;
  let missingDefinitions: { key: string; type: string }[] = [];
  let plan: PlannedReminder[] = [];
  try {
    missingDefinitions = await loadMissingDefinitions(admin.graphql);
    await refreshStaleJobs(admin.graphql, session.shop);
    load = await processLatestRefillLoad(admin.graphql, session.shop);
    const pixel = await findRefillPixel(admin.graphql);
    // The app's URL changes with each development tunnel: keep the pixel pointed at it.
    if (pixel) await syncRefillPixel(admin.graphql, pixel, getAppUrl());
    pixelConnected = pixel !== null;
    // What a run would do with each due customer. Reads only: nothing is sent.
    plan = (await loadReminderPlan(admin.graphql, session.shop)).plan;
  } catch (caught) {
    if (!(caught instanceof AdminApiError)) throw caught;
    error = caught.message;
  }

  const today = new Date().toISOString().slice(0, 10);
  const forecasts = await loadForecasts(session.shop);
  const optedOutIds = await optedOutCustomers(session.shop, [...new Set(forecasts.map((f) => f.customerId))]);
  const stored = await loadReminderRows(session.shop);
  const allRows = forecasts.map((forecast) => {
    const row = toRefillRow(forecast, today, { optedOut: optedOutIds.has(forecast.customerId) });
    return { ...row, reminder: reminderStatus(row, stored, plan) };
  });
  const rows = filterRows(allRows, optedOutFilter);
  const loadView = load ? toJobView(load) : null;
  return {
    error,
    locale: requestLocale(request),
    optedOutFilter,
    optedOutRows: allRows.filter((row) => row.optedOut).length,
    load: loadView && {
      running: loadView.running || (load?.status === "COMPLETED" && !load.processedAt),
      failed: load?.status === "FAILED" ? (loadView.errorCode ?? "FAILED") : null,
      completedAt: loadView.completedAt,
    },
    totalRows: allRows.length,
    dueSoon: rows.filter((row) => row.dueSoon),
    later: rows.filter((row) => !row.dueSoon),
    pixelConnected,
    missingDefinitions,
    funnel: await loadReminderMetrics(session.shop),
    reminders: await loadReminderStatus(session.shop),
    optedOut: await countOptedOut(session.shop),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = form.get("intent");
  try {
    if (intent === "connect-pixel") await connectRefillPixel(admin.graphql, getAppUrl());
    else if (intent === "send-reminders") return { error: null, runs: await sendDueReminders(admin.graphql, session.shop) };
    else if (intent === "preview-reminders") {
      return { error: null, preview: await previewReminders(admin.graphql, session.shop) };
    } else if (intent === "send-reminder") {
      return await sendOneReminder(admin.graphql, session.shop, {
        customerId: form.get("customerId"),
        species: form.get("species"),
        force: form.get("force") === "true",
      });
    } else if (intent === "rewrite-forecasts") return { error: null, rewritten: await rewriteForecasts(admin.graphql, session.shop) };
    else await startRefillLoad(admin.graphql, session.shop);
    return { error: null };
  } catch (error) {
    if (error instanceof AdminApiError) return { error: error.message };
    throw error;
  }
};

export default function RefillRadar() {
  const {
    load,
    dueSoon,
    later,
    totalRows,
    pixelConnected,
    missingDefinitions,
    funnel,
    reminders,
    optedOut,
    optedOutFilter,
    optedOutRows,
    locale: serverLocale,
    error: loadError,
  } = useLoaderData<typeof loader>();
  // The admin passes `locale` on the document load only: switch to App Bridge's language after hydration.
  const [locale, setLocale] = useState<RefillLocale>(serverLocale);
  useEffect(() => {
    const tag = typeof shopify !== "undefined" ? shopify.config?.locale : undefined;
    if (tag) setLocale(resolveRefillLocale(tag));
  }, []);
  const copy = refillCopy(locale);

  const [searchParams] = useSearchParams();
  const submitFilter = useSubmit();
  // Local value so the select keeps focus and shows the choice at once while the page reloads its data.
  const [filterValue, setFilterValue] = useState(optedOutFilter);
  useEffect(() => setFilterValue(optedOutFilter), [optedOutFilter]);
  const fetcher = useFetcher<typeof action>();
  const rewriteFetcher = useFetcher<typeof action>();
  const rewritten = rewriteFetcher.data && "rewritten" in rewriteFetcher.data ? rewriteFetcher.data.rewritten : null;
  const pixelFetcher = useFetcher<typeof action>();
  const reminderFetcher = useFetcher<typeof action>();
  const previewFetcher = useFetcher<typeof action>();
  const [previewOpen, setPreviewOpen] = useState(false);
  const runs = reminderFetcher.data && "runs" in reminderFetcher.data ? reminderFetcher.data.runs : null;
  const preview = previewFetcher.data && "preview" in previewFetcher.data ? previewFetcher.data.preview : null;
  const revalidator = useRevalidator();
  const running = fetcher.state !== "idle" || Boolean(load?.running);
  const error =
    fetcher.data?.error ??
    pixelFetcher.data?.error ??
    reminderFetcher.data?.error ??
    rewriteFetcher.data?.error ??
    previewFetcher.data?.error ??
    loadError;
  const total = totalRows;
  const number = (value: number) => formatNumber(locale, value);

  useEffect(() => {
    if (!load?.running) return;
    const timer = setInterval(() => {
      if (revalidator.state === "idle") revalidator.revalidate();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [load?.running, revalidator]);

  return (
    <s-page heading={copy.heading}>
      <div className="et-actions">
        <button
          type="button"
          className="et-button"
          onClick={() => rewriteFetcher.submit({ intent: "rewrite-forecasts" }, { method: "post" })}
          disabled={running || rewriteFetcher.state !== "idle"}
        >
          {copy.actions.rewrite}
        </button>
        <button
          type="button"
          className="et-button et-button--primary"
          onClick={() => fetcher.submit({ intent: "rebuild" }, { method: "post" })}
          disabled={running}
        >
          {copy.actions.rebuild}
        </button>
      </div>

      {missingDefinitions.length > 0 && (
        <div className="et-banner et-banner--warning" role="alert">
          <strong>{copy.banners.missingTitle}</strong>
          {copy.banners.missingBody(missingDefinitions.map((definition) => `${definition.key} (${definition.type})`).join(", "))}
        </div>
      )}
      {rewritten !== null && (
        <div className="et-banner et-banner--success" role="status">
          <strong>{copy.banners.rewrittenTitle}</strong>
          {copy.banners.rewrittenBody(rewritten ?? 0)}
        </div>
      )}

      {error && (
        <div className="et-banner" role="alert">
          <strong>{copy.banners.errorTitle}</strong>
          {safeError(error)}
        </div>
      )}
      {load?.failed && (
        <div className="et-banner" role="alert">
          <strong>{copy.banners.rebuildFailedTitle}</strong>
          {copy.banners.rebuildFailedBody(load.failed)}
        </div>
      )}
      {running && (
        <div className="et-banner et-banner--info" role="status">
          <strong>{copy.banners.rebuildRunningTitle}</strong>
          {copy.banners.rebuildRunningBody}
        </div>
      )}

      {total === 0 ? (
        <div className="et-panel et-empty">
          <h3>{copy.empty.title}</h3>
          <p>{copy.empty.body}</p>
        </div>
      ) : (
        <>
          <section className="et-section">
            {/* The table filters as soon as the choice changes: no Apply button (filtering in place is not a change of context). */}
            <Form method="get" className="et-filter">
              {KEPT_PARAMS.filter((name) => searchParams.has(name)).map((name) => (
                <input key={name} type="hidden" name={name} value={searchParams.get(name) ?? ""} />
              ))}
              <div className="et-field">
                <label htmlFor="refill-opted-out">{copy.filter.label}</label>
                <select
                  id="refill-opted-out"
                  name="optedOut"
                  className="et-input"
                  value={filterValue}
                  aria-describedby="refill-opted-out-note"
                  onChange={(event) => {
                    setFilterValue(event.currentTarget.value as typeof optedOutFilter);
                    submitFilter(event.currentTarget.form, { replace: true, preventScrollReset: true });
                  }}
                >
                  <option value="hide">{copy.filter.hide}</option>
                  <option value="show">{copy.filter.show}</option>
                  <option value="only">{copy.filter.only}</option>
                </select>
              </div>
              <p id="refill-opted-out-note" className="et-filter__note" role="status">
                {copy.filter.note(optedOutRows, optedOutFilter)}
              </p>
            </Form>
          </section>
          <section className="et-section" aria-labelledby="refill-due">
            <h2 id="refill-due" className="et-section__heading">
              {copy.sections.dueHeading(DUE_SOON_DAYS)}
            </h2>
            {dueSoon.length === 0 ? (
              <div className="et-panel et-copy">
                <p>{copy.sections.dueNone}</p>
              </div>
            ) : (
              <div className="et-panel et-table__scroll">
                <ForecastTable rows={dueSoon} copy={copy} withActions />
              </div>
            )}
          </section>
          <section className="et-section" aria-labelledby="refill-later">
            <h2 id="refill-later" className="et-section__heading">
              {copy.sections.laterHeading}
            </h2>
            {later.length === 0 ? (
              <div className="et-panel et-copy">
                <p>{copy.sections.laterNone}</p>
              </div>
            ) : (
              <div className="et-panel et-table__scroll">
                <ForecastTable rows={later} copy={copy} />
              </div>
            )}
          </section>
          <section className="et-section" aria-labelledby="refill-reorders">
            <h2 id="refill-reorders" className="et-section__heading">
              {copy.reorders.heading(FUNNEL_DAYS)}
            </h2>
            <div className="et-panel et-copy">
              <p>{copy.reorders.repeat(number(funnel.repeatOrders))}</p>
              <p>{copy.reorders.storefront(number(funnel.viewed), number(funnel.clicked), number(funnel.reorders))}</p>
              <p className="et-inline" role="group">
                <span className={`et-badge et-badge--${pixelConnected ? "success" : "caution"}`}>
                  {pixelConnected ? copy.reorders.pixelOn : copy.reorders.pixelOff}
                </span>
                <button
                  type="button"
                  className="et-button"
                  onClick={() => pixelFetcher.submit({ intent: "connect-pixel" }, { method: "post" })}
                  disabled={pixelFetcher.state !== "idle"}
                >
                  {pixelConnected ? copy.reorders.reconnect : copy.reorders.connect}
                </button>
              </p>
              <p className="muted">{copy.reorders.note}</p>
            </div>
          </section>
          <section className="et-section" aria-labelledby="refill-reminders">
            <h2 id="refill-reminders" className="et-section__heading">
              {copy.reminders.heading}
            </h2>
            <div className="et-panel et-copy">
              <p className="et-inline" role="group">
                <span className={`et-badge et-badge--${reminders.KLAVIYO.connected ? "success" : "caution"}`}>
                  {reminders.KLAVIYO.connected ? copy.reminders.klaviyoOn : copy.reminders.klaviyoOff}
                </span>
                <span className="et-badge et-badge--success">{copy.reminders.flowOn}</span>
                <button
                  type="button"
                  className="et-button"
                  onClick={() => {
                    setPreviewOpen(true);
                    previewFetcher.submit({ intent: "preview-reminders" }, { method: "post" });
                  }}
                  disabled={previewFetcher.state !== "idle"}
                >
                  {copy.preview.button}
                </button>
                <button
                  type="button"
                  className="et-button"
                  onClick={() => reminderFetcher.submit({ intent: "send-reminders" }, { method: "post" })}
                  disabled={reminderFetcher.state !== "idle"}
                >
                  {copy.reminders.sendDue}
                </button>
              </p>
              {runs && (
                <div role="status">
                  {runLines(copy, runs).map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
              )}
              {previewOpen && preview && (
                <PreviewPanel copy={copy} rows={preview} onClose={() => setPreviewOpen(false)} />
              )}
              <p>{channelSummary(copy, "KLAVIYO", reminders.KLAVIYO)}</p>
              <p>{channelSummary(copy, "FLOW", reminders.FLOW)}</p>
              <p>{copy.reminders.optedOutCount(optedOut)}</p>
              <p>{copy.reminders.whenTitle}</p>
              <ul>
                {copy.reminders.when.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p>{copy.reminders.oncePerRunOut}</p>
              <p>{copy.reminders.noSchedule}</p>
              <p>{copy.reminders.optedOutRule}</p>
              <p>{copy.reminders.perRowRule}</p>
              <p>{copy.reminders.klaviyoFlowNote}</p>
              <p className="muted">
                {copy.reminders.channelsNote}
                {reminders.KLAVIYO.connected ? "" : copy.reminders.setKey}
              </p>
            </div>
          </section>
          <section className="et-section" aria-labelledby="refill-how">
            <h2 id="refill-how" className="et-section__heading">
              {copy.how.heading}
            </h2>
            <div className="et-panel et-copy">
              <p>{copy.how.body(REFERENCE_DAILY_KCAL.dog, REFERENCE_DAILY_KCAL.cat, load?.completedAt ?? "—")}</p>
            </div>
          </section>
        </>
      )}
    </s-page>
  );
}

function ForecastTable({ rows, copy, withActions = false }: { rows: RefillRow[]; copy: RefillCopy; withActions?: boolean }) {
  return (
    <table className="et-table">
      <thead>
        <tr>
          <th scope="col">{copy.table.customer}</th>
          <th scope="col">{copy.table.pet}</th>
          <th scope="col">{copy.table.lastOrder}</th>
          <th scope="col">{copy.table.runsOut}</th>
          <th scope="col">{copy.table.basis}</th>
          <th scope="col">{copy.table.reminder}</th>
          {withActions && <th scope="col">{copy.table.actions}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={`${row.customerId}-${row.species}`}>
            <td>
              <span className="et-inline">
                <a href={`shopify://admin/customers/${row.adminId}`} target="_top">
                  {copy.table.customerLink(row.adminId)}
                </a>
                {row.optedOut && <span className="et-badge et-badge--neutral">{copy.table.optedOutBadge}</span>}
              </span>
            </td>
            <td>{petLabel(copy, row.species)}</td>
            <td className="nowrap">{formatDay(copy, row.lastOrderOn)}</td>
            <td>
              <span className="et-inline nowrap">
                <span>{formatDay(copy, row.runOutOn)}</span>
                <span className={`et-badge et-badge--${row.tone}`}>{copy.dueLabel(row.daysLeft)}</span>
              </span>
            </td>
            <td>
              <span className="issues">{basisLabel(copy, row.basis)}</span>
            </td>
            <td>
              {row.reminder.map((line) => (
                <div key={line.channel} className="et-stack__item">
                  <span className={`et-badge et-badge--${lineTone(line)}`}>{reminderLineText(copy, line)}</span>
                </div>
              ))}
            </td>
            {withActions && <td>{row.dueSoon && !row.optedOut && <ReminderControl row={row} copy={copy} />}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Send or resend one customer's reminder; a resend asks to confirm first, inline. */
function ReminderControl({ row, copy }: { row: RefillRow; copy: RefillCopy }) {
  const fetcher = useFetcher<typeof action>();
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const resendRef = useRef<HTMLButtonElement>(null);
  /** Where focus goes back to Resend: at once after Cancel, once the request ends after Confirm. */
  const refocus = useRef<"cancel" | "confirm" | null>(null);
  const requestStarted = useRef(false);
  const busy = fetcher.state !== "idle";
  const resend = hasSent(row);
  const pet = petLabel(copy, row.species);

  useEffect(() => {
    if (confirming) {
      confirmRef.current?.focus();
      return;
    }
    if (refocus.current === "cancel") {
      refocus.current = null;
      resendRef.current?.focus();
    } else if (refocus.current === "confirm") {
      if (busy) requestStarted.current = true;
      else if (requestStarted.current) {
        refocus.current = null;
        requestStarted.current = false;
        resendRef.current?.focus();
      }
    }
  }, [confirming, busy]);

  const submit = (force: boolean) =>
    fetcher.submit({ intent: "send-reminder", customerId: row.customerId, species: row.species, force: String(force) }, { method: "post" });
  const data = fetcher.data;
  const result = data && "runs" in data && data.runs ? rowOutcome(data.runs) : null;

  return (
    <div>
      {resend && confirming ? (
        <span className="et-inline">
          <button
            ref={confirmRef}
            type="button"
            className="et-button et-button--compact et-button--primary"
            aria-label={copy.row.confirmLabel(row.adminId, pet)}
            disabled={busy}
            onClick={() => {
              refocus.current = "confirm";
              setConfirming(false);
              submit(true);
            }}
          >
            {copy.row.confirmResend}
          </button>
          <button
            type="button"
            className="et-button et-button--compact"
            aria-label={copy.row.cancelLabel(row.adminId, pet)}
            disabled={busy}
            onClick={() => {
              refocus.current = "cancel";
              setConfirming(false);
            }}
          >
            {copy.row.cancel}
          </button>
        </span>
      ) : (
        <button
          ref={resendRef}
          type="button"
          className="et-button et-button--compact"
          aria-label={resend ? copy.row.resendLabel(row.adminId, pet) : copy.row.sendLabel(row.adminId, pet)}
          disabled={busy}
          onClick={() => (resend ? setConfirming(true) : submit(false))}
        >
          {resend ? copy.row.resend : copy.row.send}
        </button>
      )}
      {data?.error && <p role="alert">{errorText(copy, data)}</p>}
      {/* The badges show the new status: announce success quietly, show only what did not go out. */}
      <p role="status" className={result && result.problems.length > 0 ? "et-row-note" : "visually-hidden"}>
        {result &&
          (result.problems.length > 0
            ? result.problems.map(({ channel, problem }) => copy.row.problem(copy.channels[channel], problem)).join(" ")
            : copy.row.resultSent)}
      </p>
    </div>
  );
}

function PreviewPanel({ copy, rows, onClose }: { copy: RefillCopy; rows: PreviewRow[]; onClose: () => void }) {
  const toSend = rows.filter((row) => row.outcome === "send").length;
  return (
    <div className="et-table__scroll">
      <p role="status">
        <strong>{copy.preview.heading}</strong> {rows.length === 0 ? copy.preview.empty : copy.preview.summary(toSend, rows.length - toSend)}
      </p>
      {rows.length > 0 && (
        <table className="et-table" aria-label={copy.preview.heading}>
          <thead>
            <tr>
              <th scope="col">{copy.preview.columns.customer}</th>
              <th scope="col">{copy.preview.columns.pet}</th>
              <th scope="col">{copy.preview.columns.channel}</th>
              <th scope="col">{copy.preview.columns.willSend}</th>
              <th scope="col">{copy.preview.columns.daysLeft}</th>
              <th scope="col">{copy.preview.columns.outcome}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.customerId}-${row.species}-${row.channel}`}>
                <td>
                  <a href={`shopify://admin/customers/${legacyId(row.customerId)}`} target="_top">
                    {copy.table.customerLink(legacyId(row.customerId))}
                  </a>
                </td>
                <td>{petLabel(copy, row.species)}</td>
                <td>{copy.channels[row.channel]}</td>
                <td>{copy.preview.willSend[row.channel]}</td>
                <td>{copy.preview.daysLeft(row.daysLeft)}</td>
                <td>{outcomeText(copy, row.outcome)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p>
        <button type="button" className="et-button et-button--compact" onClick={onClose}>
          {copy.preview.close}
        </button>
      </p>
    </div>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

/** App validation codes read in the staff language; anything else is third-party text, shown scrubbed. */
function errorText(copy: RefillCopy, data: { error?: string | null; errorCode?: SendErrorCode }): string {
  return data.errorCode ? copy.errors[data.errorCode] : safeError(data.error);
}

function petLabel(copy: RefillCopy, species: string): string {
  return species === "dog" || species === "cat" ? copy.species[species] : species;
}

function basisLabel(copy: RefillCopy, basis: string): string {
  return basis === "estimate" || basis === "cadence" ? copy.basis[basis] : basis;
}

function formatDay(copy: RefillCopy, day: string): string {
  return formatDate(copy.locale, day);
}

function runLines(copy: RefillCopy, runs: Record<"KLAVIYO" | "FLOW", ReminderRun | null>): string[] {
  return (["KLAVIYO", "FLOW"] as const).flatMap((channel) => {
    const run = runs[channel];
    return run ? [copy.reminders.runLine(copy.channels[channel], run)] : [];
  });
}

function channelSummary(copy: RefillCopy, channel: "KLAVIYO" | "FLOW", { lastSentAt, sent, failed }: ChannelStatus): string {
  const lastRun = lastSentAt ? lastSentAt.slice(0, 16).replace("T", " ") : null;
  return copy.reminders.channelSummary(copy.channels[channel], sent, failed, lastRun);
}
