import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Tracking numbers look like `VB1043-9F2C41D07A`: the order number plus a signature. The signature
 * can't be guessed from the order number, so the public tracking page needs no database and nobody can
 * walk through other people's orders.
 */
function signature(shop: string, orderNumber: string, secret: string): string {
  return createHmac("sha256", secret).update(`tracking:${shop}:${orderNumber}`).digest("hex").slice(0, 10).toUpperCase();
}

export function createTrackingNumber(shop: string, orderName: string, secret: string): string {
  const orderNumber = orderName.replace(/\D/g, "");
  return `VB${orderNumber}-${signature(shop, orderNumber, secret)}`;
}

/** The order number inside a valid tracking number, or `null`. */
export function readTrackingNumber(shop: string, trackingNumber: string, secret: string): string | null {
  const match = /^VB(\d{1,12})-([0-9A-F]{10})$/.exec(trackingNumber.trim().toUpperCase());
  if (!match || !secret) return null;
  const [, orderNumber, received] = match;
  const expected = signature(shop, orderNumber, secret);
  return timingSafeEqual(Buffer.from(received), Buffer.from(expected)) ? orderNumber : null;
}
