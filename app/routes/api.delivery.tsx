import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";

import { AdminApiError } from "../lib/admin/errors";
import { advanceDelivery, loadDelivery, type Delivery } from "../lib/delivery/delivery.server";
import { authenticate, unauthenticated } from "../shopify.server";

/**
 * Backend of the Demo delivery block on the order status page. The session token says which customer is
 * signed in; the order must be a test order of theirs.
 */
async function handle(request: Request, run: (context: {
  graphql: Awaited<ReturnType<typeof unauthenticated.admin>>["admin"]["graphql"];
  shop: string;
  customerId: string;
  orderId: string;
  from: string;
}) => Promise<Delivery | null>) {
  const { sessionToken, cors } = await authenticate.public.customerAccount(request);
  const customerId = sessionToken.sub;
  const params = new URL(request.url).searchParams;
  const orderId = params.get("order") ?? "";
  if (!customerId || !/^gid:\/\/shopify\/Order\/\d+$/.test(orderId)) {
    return cors(Response.json({ error: "Not available" }, { status: 403 }));
  }

  // The claim comes with or without the protocol.
  const shop = sessionToken.dest.replace(/^https:\/\//, "");
  try {
    const { admin } = await unauthenticated.admin(shop);
    const delivery = await run({ graphql: admin.graphql, shop, customerId, orderId, from: params.get("from") ?? "" });
    return cors(delivery ? Response.json(delivery) : Response.json({ error: "Not available" }, { status: 404 }));
  } catch (error) {
    if (!(error instanceof AdminApiError)) throw error;
    console.error(error.message);
    return cors(Response.json({ error: "Try again" }, { status: 502 }));
  }
}

export const loader = ({ request }: LoaderFunctionArgs) =>
  handle(request, ({ graphql, orderId, customerId }) => loadDelivery(graphql, orderId, customerId));

export const action = ({ request }: ActionFunctionArgs) =>
  handle(request, ({ graphql, ...context }) =>
    advanceDelivery(graphql, { ...context, secret: process.env.SHOPIFY_API_SECRET || "" }),
  );
