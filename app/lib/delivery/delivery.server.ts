import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";

import type { FulfillmentEventStatus } from "../../types/admin.types";
import { assertNoUserErrors } from "../admin/errors";
import { adminGraphql } from "../admin/graphql.server";
import { currentStage, nextStage, STAGE_EVENTS, type Stage } from "./stages";
import { createTrackingNumber, readTrackingNumber } from "./tracking-number.server";

type AdminGraphql = AdminApiContext["graphql"];

/** Path of the app proxy page, on the store's own domain. */
export const TRACKING_PATH = "/apps/track-order";
const CARRIER = "Vicubites Demo Delivery";

const DELIVERY_ORDER = `#graphql
  query deliveryOrder($id: ID!) {
    order(id: $id) {
      id
      name
      test
      cancelledAt
      customer {
        id
      }
      fulfillmentOrders(first: 20) {
        nodes {
          id
          supportedActions {
            action
          }
        }
      }
      fulfillments(first: 20) {
        id
        status
        events(first: 20) {
          nodes {
            status
          }
        }
      }
    }
    shop {
      url
    }
  }
`;

const DELIVERY_BY_NAME = `#graphql
  query deliveryByName($query: String!) {
    orders(first: 5, query: $query) {
      nodes {
        name
        test
        cancelledAt
        fulfillments(first: 20) {
          status
          events(first: 20) {
            nodes {
              status
            }
          }
        }
      }
    }
  }
`;

const DELIVERY_SHIP = `#graphql
  mutation deliveryShip($fulfillment: FulfillmentInput!) {
    fulfillmentCreate(fulfillment: $fulfillment) {
      fulfillment {
        id
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const DELIVERY_EVENT = `#graphql
  mutation deliveryEvent($event: FulfillmentEventInput!) {
    fulfillmentEventCreate(fulfillmentEvent: $event) {
      fulfillmentEvent {
        id
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const toStage = (fulfillments: readonly { status: string; events: { nodes: readonly { status: string }[] } }[]) =>
  currentStage(
    fulfillments.map(({ status, events }) => ({ status, events: events.nodes.map((event) => event.status) })),
  );

export interface Delivery {
  stage: Stage;
  /** `null` when there is nothing left to do, or nothing to ship. */
  next: Stage | null;
}

async function readDelivery(graphql: AdminGraphql, orderId: string, customerId: string) {
  const { order, shop } = await adminGraphql(graphql, DELIVERY_ORDER, { variables: { id: orderId } });
  // Real orders are never touched, and a customer only moves their own.
  if (!order?.test || order.cancelledAt || order.customer?.id !== customerId) return null;

  const stage = toStage(order.fulfillments);
  const toShip = order.fulfillmentOrders.nodes.filter(({ supportedActions }) =>
    supportedActions.some(({ action }) => action === "CREATE_FULFILLMENT"),
  );
  const next = stage === "confirmed" && toShip.length === 0 ? null : nextStage(stage);
  return { order, shopUrl: shop.url as string, toShip, delivery: { stage, next } satisfies Delivery };
}

/** The customer's simulated delivery, or `null` when the order isn't a test order of theirs. */
export async function loadDelivery(graphql: AdminGraphql, orderId: string, customerId: string): Promise<Delivery | null> {
  return (await readDelivery(graphql, orderId, customerId))?.delivery ?? null;
}

/**
 * Moves the delivery one step. `from` is the step the customer saw: if the order has moved on since (a
 * double click, another tab), nothing happens and the current step comes back.
 */
export async function advanceDelivery(
  graphql: AdminGraphql,
  { shop, secret, orderId, customerId, from }: {
    shop: string;
    secret: string;
    orderId: string;
    customerId: string;
    from: string;
  },
): Promise<Delivery | null> {
  const state = await readDelivery(graphql, orderId, customerId);
  if (!state) return null;
  const { order, shopUrl, toShip, delivery } = state;
  const { stage, next } = delivery;
  if (!next || stage !== from) return delivery;

  if (next === "shipped") {
    const number = createTrackingNumber(shop, order.name, secret);
    const { fulfillmentCreate } = await adminGraphql(graphql, DELIVERY_SHIP, {
      variables: {
        fulfillment: {
          lineItemsByFulfillmentOrder: toShip.map(({ id }) => ({ fulfillmentOrderId: id })),
          notifyCustomer: true,
          trackingInfo: {
            company: CARRIER,
            number,
            url: `${shopUrl}${TRACKING_PATH}?number=${encodeURIComponent(number)}`,
          },
        },
      },
    });
    assertNoUserErrors("deliveryShip", fulfillmentCreate?.userErrors);
  } else if (next !== "confirmed") {
    for (const { id, status } of order.fulfillments) {
      if (status !== "SUCCESS") continue;
      const { fulfillmentEventCreate } = await adminGraphql(graphql, DELIVERY_EVENT, {
        variables: { event: { fulfillmentId: id, status: STAGE_EVENTS[next] as FulfillmentEventStatus } },
      });
      assertNoUserErrors("deliveryEvent", fulfillmentEventCreate?.userErrors);
    }
  }
  return { stage: next, next: nextStage(next) };
}

/** What the public tracking page shows for a number: the step only, no personal data. */
export async function findDelivery(
  graphql: AdminGraphql,
  { shop, secret, trackingNumber }: { shop: string; secret: string; trackingNumber: string },
): Promise<{ stage: Stage } | null> {
  const orderNumber = readTrackingNumber(shop, trackingNumber, secret);
  if (!orderNumber) return null;
  const { orders } = await adminGraphql(graphql, DELIVERY_BY_NAME, { variables: { query: `name:${orderNumber}` } });
  // The search can match more than the exact name.
  const order = orders.nodes.find(({ name }) => name.replace(/\D/g, "") === orderNumber);
  return order?.test && !order.cancelledAt ? { stage: toStage(order.fulfillments) } : null;
}
