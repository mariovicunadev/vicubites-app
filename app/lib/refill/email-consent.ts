/** Shopify retries a webhook for 4 hours: a later delivery is a replay, not a new choice. */
const MAX_ORDER_AGE_MS = 24 * 60 * 60 * 1000;

/** The customer's email consent as Shopify has it now. */
export interface CurrentConsent {
  /** `CustomerEmailAddressMarketingState`: SUBSCRIBED, UNSUBSCRIBED, NOT_SUBSCRIBED, PENDING… */
  state: string;
  /** ISO date of the last change; null when Shopify has none. */
  updatedAt: string | null;
}

/**
 * The consent date to record when an order with the email box ticked should subscribe its
 * customer, or null to leave the consent alone. A customer who unsubscribed after placing the
 * order stays unsubscribed. A new customer's record can be a moment newer than the order, so the
 * date never goes back behind it.
 */
export function subscriptionDate(processedAt: string, current: CurrentConsent, now: Date): string | null {
  const ordered = Date.parse(processedAt);
  const changed = current.updatedAt ? Date.parse(current.updatedAt) : 0;
  if (!(now.getTime() - ordered <= MAX_ORDER_AGE_MS)) return null;
  if (current.state === "UNSUBSCRIBED" && changed >= ordered) return null;
  if (current.state !== "UNSUBSCRIBED" && current.state !== "NOT_SUBSCRIBED") return null;
  return new Date(Math.max(ordered, changed)).toISOString();
}
