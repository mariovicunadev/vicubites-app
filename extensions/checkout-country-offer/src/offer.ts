export interface Offer {
  country: string;
  code: string;
}

export type OfferState = "hidden" | "available" | "claimed";

interface AppMetafield {
  target: { type: string };
  metafield: { key: string; value: string | number | boolean };
}

interface Checkout {
  code: string;
  appliedCodes: string[];
  /** Shipping cost after discounts, undefined until checkout calculates it. */
  shippingCost: number | undefined;
  canUpdateCodes: boolean;
  isBusiness: boolean;
}

/** The offers that are on, from the shop's metafield. Anything unreadable means no offers. */
export function activeOffers(metafields: readonly AppMetafield[]): Offer[] {
  const entry = metafields.find(
    ({ target, metafield }) => target.type === "shop" && metafield.key === "country-offers",
  );
  try {
    const list: unknown = JSON.parse(String(entry?.metafield.value ?? "[]"));
    if (!Array.isArray(list)) return [];
    return list.filter((offer) => offer?.active === true && offer.country && offer.code);
  } catch {
    return [];
  }
}

/** The offer shows only where it saves money: for a shopper who still pays shipping. */
export function offerState(checkout: Checkout): OfferState {
  if (checkout.isBusiness) return "hidden";
  const applied = checkout.appliedCodes.some((code) => code.toUpperCase() === checkout.code);
  // A code can stay in the list without covering the shipping, so the cost decides.
  if (applied) return checkout.shippingCost === 0 ? "claimed" : "hidden";
  return checkout.canUpdateCodes && checkout.shippingCost ? "available" : "hidden";
}
