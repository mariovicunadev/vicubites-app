import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";

import type { CustomerEmailMarketingState, CustomerMarketingOptInLevel } from "../../types/admin.types";
import { adminGraphql } from "../admin/graphql.server";
import { subscriptionDate } from "./email-consent";
import type { OrderData } from "./orders";

type AdminGraphql = AdminApiContext["graphql"];

const ORDER_CUSTOMER_CONSENT = `#graphql
  query orderCustomerConsent($id: ID!) {
    customer(id: $id) {
      defaultEmailAddress {
        marketingState
        marketingUpdatedAt
      }
    }
  }
`;

const SUBSCRIBE_ORDER_CUSTOMER = `#graphql
  mutation subscribeOrderCustomer($input: CustomerEmailMarketingConsentUpdateInput!) {
    customerEmailMarketingConsentUpdate(input: $input) {
      userErrors {
        field
        message
      }
    }
  }
`;

/**
 * Subscribes the customer of an order placed with the email box ticked. Never unsubscribes.
 * A failed request throws, so Shopify retries the webhook; a rejected change is only logged,
 * because a retry would be rejected too. Returns whether the customer was subscribed.
 */
export async function subscribeFromOrder(graphql: AdminGraphql, order: OrderData, now = new Date()): Promise<boolean> {
  const { customerId, emailConsent, processedAt } = order;
  if (!customerId || !emailConsent) return false;

  const { customer } = await adminGraphql(graphql, ORDER_CUSTOMER_CONSENT, { variables: { id: customerId } });
  const address = customer?.defaultEmailAddress;
  if (!address) return false;
  const consentUpdatedAt = subscriptionDate(
    processedAt,
    { state: address.marketingState, updatedAt: address.marketingUpdatedAt ?? null },
    now,
  );
  if (!consentUpdatedAt) return false;

  const { customerEmailMarketingConsentUpdate: result } = await adminGraphql(graphql, SUBSCRIBE_ORDER_CUSTOMER, {
    variables: {
      input: {
        customerId,
        emailMarketingConsent: {
          marketingState: "SUBSCRIBED" as CustomerEmailMarketingState,
          marketingOptInLevel: "SINGLE_OPT_IN" as CustomerMarketingOptInLevel,
          consentUpdatedAt,
        },
      },
    },
  });
  const errors = result?.userErrors ?? [];
  if (errors.length > 0) {
    console.error(`${customerId} not subscribed: ${errors.map((error) => error.message).join("; ")}`);
    return false;
  }
  return true;
}
