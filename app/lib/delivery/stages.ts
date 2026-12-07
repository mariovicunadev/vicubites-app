/**
 * The steps of a simulated delivery. Only test orders can move along them: "shipped" creates a real
 * fulfillment in Shopify, and the rest are fulfillment events, so the order page, the admin and
 * Shopify's emails all show the same thing a real carrier would produce.
 */
export const STAGES = ["confirmed", "shipped", "in_transit", "out_for_delivery", "delivered"] as const;
export type Stage = (typeof STAGES)[number];

/** Fulfillment event each step after "shipped" creates. */
export const STAGE_EVENTS = {
  in_transit: "IN_TRANSIT",
  out_for_delivery: "OUT_FOR_DELIVERY",
  delivered: "DELIVERED",
} as const;

export function nextStage(stage: Stage): Stage | null {
  return STAGES[STAGES.indexOf(stage) + 1] ?? null;
}

/** The furthest step the order has reached, whatever the order of its events. */
export function currentStage(fulfillments: readonly { status: string; events: readonly string[] }[]): Stage {
  const live = fulfillments.filter((fulfillment) => fulfillment.status === "SUCCESS");
  if (live.length === 0) return "confirmed";
  const events = new Set(live.flatMap((fulfillment) => fulfillment.events));
  if (events.has(STAGE_EVENTS.delivered)) return "delivered";
  if (events.has(STAGE_EVENTS.out_for_delivery)) return "out_for_delivery";
  return events.has(STAGE_EVENTS.in_transit) ? "in_transit" : "shipped";
}
