import { retryAfterSeconds, wait } from "../http/retry";
import { consentBody, type ConsentChange, type KlaviyoConsentBody } from "./consent";
import { KLAVIYO_REVISION, type KlaviyoEventBody } from "./event";

export { retryAfterSeconds };

const API_URL = "https://a.klaviyo.com/api";

/** Attempts per request when Klaviyo answers 429 (rate limited). */
const MAX_ATTEMPTS = 3;

export class KlaviyoError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "KlaviyoError";
  }
}

export interface KlaviyoClientOptions {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

/** Sends one event. */
export function createKlaviyoEvent(apiKey: string, body: KlaviyoEventBody, options?: KlaviyoClientOptions): Promise<void> {
  return post(apiKey, "events", body, options);
}

/** Subscribes or unsubscribes one email address. Klaviyo applies it in the background. */
export function sendKlaviyoConsent(apiKey: string, change: ConsentChange, options?: KlaviyoClientOptions): Promise<void> {
  const job = change.action === "subscribe" ? "create" : "delete";
  return post(apiKey, `profile-subscription-bulk-${job}-jobs`, consentBody(change), options);
}

/**
 * Klaviyo answers 202 once a request is accepted for processing; 429 is
 * retried after `Retry-After`; anything else throws with Klaviyo's error
 * detail (which never contains the private key).
 */
async function post(
  apiKey: string,
  path: string,
  body: KlaviyoEventBody | KlaviyoConsentBody,
  { fetch: send = fetch, sleep = wait }: KlaviyoClientOptions = {},
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const response = await send(`${API_URL}/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Klaviyo-API-Key ${apiKey}`,
        revision: KLAVIYO_REVISION,
        "Content-Type": "application/vnd.api+json",
        Accept: "application/vnd.api+json",
      },
      body: JSON.stringify(body),
    });
    if (response.ok) return;
    if (response.status === 429 && attempt < MAX_ATTEMPTS) {
      await sleep(retryAfterSeconds(response.headers.get("Retry-After")) * 1000);
      continue;
    }
    throw new KlaviyoError(response.status, await errorDetail(response));
  }
}

async function errorDetail(response: Response): Promise<string> {
  try {
    const json = (await response.json()) as { errors?: { detail?: string }[] };
    const detail = json.errors?.[0]?.detail;
    if (detail) return `Klaviyo ${response.status}: ${detail}`;
  } catch {
    // Not JSON: fall through to the status.
  }
  return `Klaviyo ${response.status}`;
}
