/** Consent older than this is not sent: Shopify retries a webhook for 4 hours, so a later one isn't a new choice. */
const MAX_CONSENT_AGE_MS = 24 * 60 * 60 * 1000;

/** Stored by Klaviyo on the consent record. */
export const CONSENT_SOURCE = "Shopify";

/** A customer's email consent as Shopify has it now. */
export interface EmailConsent {
  email: string;
  /** `CustomerEmailAddressMarketingState`: SUBSCRIBED, UNSUBSCRIBED, NOT_SUBSCRIBED, PENDING… */
  state: string;
  /** ISO date of the last change; null when Shopify has none. */
  updatedAt: string | null;
}

export type ConsentChange =
  | { action: "subscribe"; email: string; consentedAt: string }
  | { action: "unsubscribe"; email: string };

/**
 * What Klaviyo has to know, or null for nothing. Klaviyo's subscribe call lifts an earlier
 * unsubscribe, so an old "yes" is never repeated: the shopper may have left from a Klaviyo email since.
 */
export function consentChange({ email, state, updatedAt }: EmailConsent, now: Date): ConsentChange | null {
  if (state !== "SUBSCRIBED" && state !== "UNSUBSCRIBED") return null;
  if (!updatedAt || now.getTime() - Date.parse(updatedAt) > MAX_CONSENT_AGE_MS) return null;
  return state === "SUBSCRIBED"
    ? { action: "subscribe", email, consentedAt: updatedAt }
    : { action: "unsubscribe", email };
}

/** The body of a subscribe or unsubscribe job (JSON:API). */
export interface KlaviyoConsentBody {
  data: {
    type: "profile-subscription-bulk-create-job" | "profile-subscription-bulk-delete-job";
    attributes: {
      custom_source?: string;
      historical_import?: true;
      profiles: {
        data: {
          type: "profile";
          attributes: {
            email: string;
            subscriptions: {
              email: { marketing: { consent: "SUBSCRIBED" | "UNSUBSCRIBED"; consented_at?: string } };
            };
          };
        }[];
      };
    };
  };
}

/** `historical_import` keeps Shopify's consent date and skips Klaviyo's confirmation email. */
export function consentBody(change: ConsentChange): KlaviyoConsentBody {
  if (change.action === "unsubscribe") {
    return {
      data: {
        type: "profile-subscription-bulk-delete-job",
        attributes: {
          profiles: {
            data: [
              {
                type: "profile",
                attributes: {
                  email: change.email,
                  subscriptions: { email: { marketing: { consent: "UNSUBSCRIBED" } } },
                },
              },
            ],
          },
        },
      },
    };
  }
  return {
    data: {
      type: "profile-subscription-bulk-create-job",
      attributes: {
        custom_source: CONSENT_SOURCE,
        historical_import: true,
        profiles: {
          data: [
            {
              type: "profile",
              attributes: {
                email: change.email,
                subscriptions: { email: { marketing: { consent: "SUBSCRIBED", consented_at: change.consentedAt } } },
              },
            },
          ],
        },
      },
    },
  };
}
