import type { LoaderFunctionArgs } from "react-router";

import { AdminApiError } from "../lib/admin/errors";
import { findDelivery } from "../lib/delivery/delivery.server";
import { trackingPage } from "../lib/delivery/tracking-page";
import { authenticate } from "../shopify.server";

/** Public tracking page, served by the app proxy at `/apps/track-order` inside the store's theme. */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session, liquid } = await authenticate.public.appProxy(request);
  const trackingNumber = new URL(request.url).searchParams.get("number") ?? "";
  if (!admin || !trackingNumber) return liquid(trackingPage({ searched: false, stage: null }));

  try {
    const delivery = await findDelivery(admin.graphql, {
      shop: session.shop,
      secret: process.env.SHOPIFY_API_SECRET || "",
      trackingNumber,
    });
    return liquid(trackingPage({ searched: true, stage: delivery?.stage ?? null }));
  } catch (error) {
    if (!(error instanceof AdminApiError)) throw error;
    console.error(error.message);
    return liquid(trackingPage({ searched: true, stage: null }));
  }
};
