import type { ActionFunctionArgs } from "react-router";

import { isPermanentFailure, syncCustomerConsent } from "../lib/klaviyo/consent.server";
import { klaviyoKey } from "../lib/refill/reminders.server";
import { authenticate } from "../shopify.server";

/** `customers/create` sends the customer; `customers_email_marketing_consent/update` only its numeric ID. */
interface ConsentWebhookPayload {
  admin_graphql_api_id?: string;
  customer_id?: number;
}

/**
 * Keeps Klaviyo's email consent equal to Shopify's. The payload only says who changed; the state is
 * read through GraphQL. A temporary failure answers 500 so Shopify retries: a lost unsubscribe matters.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, payload, shop, topic } = await authenticate.webhook(request);
  const apiKey = klaviyoKey();
  if (!apiKey) return new Response();
  if (!admin) {
    console.warn(`${topic} for ${shop}: no offline session, webhook skipped`);
    return new Response();
  }

  const { admin_graphql_api_id: gid, customer_id: id } = payload as ConsentWebhookPayload;
  const customerId = gid ?? (id ? `gid://shopify/Customer/${id}` : null);
  if (!customerId) return new Response();

  try {
    const sent = await syncCustomerConsent(admin.graphql, apiKey, customerId);
    if (sent) console.info(`${topic} ${customerId}: Klaviyo ${sent}`);
  } catch (error) {
    console.error(`${topic} ${customerId}: consent not synced`, error instanceof Error ? error.message : error);
    if (!isPermanentFailure(error)) return new Response(null, { status: 500 });
  }
  return new Response();
};
