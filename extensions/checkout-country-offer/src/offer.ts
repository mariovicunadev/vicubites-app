export const DEFAULT_COUNTRY = "VE";
export const DEFAULT_CODE = "ENVIOVE";

export type OfferState = "hidden" | "available" | "claimed";

interface Checkout {
  /** Country the order ships to, unknown until the buyer picks one. */
  country: string | undefined;
  offerCountry: string;
  code: string;
  appliedCodes: string[];
  /** Shipping cost after discounts, undefined until checkout calculates it. */
  shippingCost: number | undefined;
  canUpdateCodes: boolean;
  isBusiness: boolean;
}

/** A text setting in capitals, or the default when it's empty. */
export function textSetting(value: unknown, fallback: string): string {
  return (typeof value === "string" && value.trim().toUpperCase()) || fallback;
}

/** The offer shows only where it saves money: to its country, for a shopper who still pays shipping. */
export function offerState(checkout: Checkout): OfferState {
  if (checkout.isBusiness || checkout.country !== checkout.offerCountry) return "hidden";
  const applied = checkout.appliedCodes.some((code) => code.toUpperCase() === checkout.code);
  // A code can stay in the list without covering the shipping, so the cost decides.
  if (applied) return checkout.shippingCost === 0 ? "claimed" : "hidden";
  return checkout.canUpdateCodes && checkout.shippingCost ? "available" : "hidden";
}
