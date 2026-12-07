import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";

import { adminGraphql } from "../admin/graphql.server";
import { KlaviyoError, sendKlaviyoConsent, type KlaviyoClientOptions } from "./client.server";
import { consentChange, type ConsentChange } from "./consent";

/** The address is read at send time, never stored or logged. */
const CUSTOMER_EMAIL_CONSENT = `#graphql
  query customerEmailConsent($id: ID!) {
    customer(id: $id) {
      defaultEmailAddress {
        emailAddress
        marketingState
        marketingUpdatedAt
      }
    }
  }
`;

/** Sends a customer's current email consent to Klaviyo. Returns what was sent, or null when there was nothing to send. */
export async function syncCustomerConsent(
  graphql: AdminApiContext["graphql"],
  apiKey: string,
  customerId: string,
  { now = new Date(), ...client }: KlaviyoClientOptions & { now?: Date } = {},
): Promise<ConsentChange["action"] | null> {
  const { customer } = await adminGraphql(graphql, CUSTOMER_EMAIL_CONSENT, { variables: { id: customerId } });
  const address = customer?.defaultEmailAddress;
  if (!address) return null;

  const change = consentChange(
    { email: address.emailAddress, state: address.marketingState, updatedAt: address.marketingUpdatedAt ?? null },
    now,
  );
  if (!change) return null;
  await sendKlaviyoConsent(apiKey, change, client);
  return change.action;
}

/** Klaviyo rejected the request itself (bad key scope, invalid address): sending it again fails the same way. */
export function isPermanentFailure(error: unknown): boolean {
  return error instanceof KlaviyoError && error.status < 500 && error.status !== 429;
}
