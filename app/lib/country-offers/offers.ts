/**
 * Free shipping offers by country, claimed with a button in checkout.
 *
 * The list lives in one `$app` JSON metafield on the shop, which the checkout block reads. Each offer
 * points to a native free shipping code: Shopify checks the country and the one use per customer.
 */
export interface CountryOffer {
  /** ISO country code; a country has at most one offer. */
  country: string;
  code: string;
  discountId: string;
  active: boolean;
}

/** An offer plus its discount's status in Shopify; `null` when the discount was deleted. */
export interface CountryOfferView extends CountryOffer {
  discountStatus: string | null;
}

export interface CountryOffersView {
  offers: CountryOfferView[];
  /** ISO codes of the countries the store ships to. */
  countries: string[];
}

export const COUNTRY_OFFERS_KEY = "country-offers";

export type OfferFields = "country" | "code";
export type OfferFieldErrors = Partial<Record<OfferFields, string>>;
export type OfferFormResult =
  | { ok: true; value: Pick<CountryOffer, OfferFields> }
  | { ok: false; fieldErrors: OfferFieldErrors };

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

/** Reads the stored list, dropping anything that isn't a complete offer. */
export function readOffers(value: unknown): CountryOffer[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: Partial<CountryOffer> | null) =>
    isText(item?.country) && isText(item.code) && isText(item.discountId)
      ? [{ country: item.country, code: item.code, discountId: item.discountId, active: item.active === true }]
      : [],
  );
}

export function validateOfferForm(
  form: { get(name: string): FormDataEntryValue | null },
  { offers, countries }: { offers: readonly CountryOffer[]; countries: readonly string[] },
): OfferFormResult {
  const country = String(form.get("country") ?? "");
  const code = String(form.get("code") ?? "").trim().toUpperCase();
  const fieldErrors: OfferFieldErrors = {};

  if (!countries.includes(country)) fieldErrors.country = "Choose a country the store ships to.";
  else if (offers.some((offer) => offer.country === country)) {
    fieldErrors.country = "This country already has an offer. Remove it first.";
  }
  if (!/^[A-Z0-9-]{3,20}$/.test(code)) {
    fieldErrors.code = "Use 3 to 20 letters, numbers or hyphens.";
  } else if (offers.some((offer) => offer.code === code)) {
    fieldErrors.code = "Another offer uses this code.";
  }

  return Object.keys(fieldErrors).length > 0 ? { ok: false, fieldErrors } : { ok: true, value: { country, code } };
}

export interface ExistingDiscount {
  __typename: string;
  destinationSelection?: { __typename: string; countries?: readonly string[]; includeRestOfWorld?: boolean };
}

/** Whether a code that already exists does what the offer promises: free shipping to that country only. */
export function matchesOffer(discount: ExistingDiscount, country: string): boolean {
  const destination = discount.destinationSelection;
  return (
    discount.__typename === "DiscountCodeFreeShipping" &&
    destination?.__typename === "DiscountCountries" &&
    !destination.includeRestOfWorld &&
    destination.countries?.length === 1 &&
    destination.countries[0] === country
  );
}

/** The country's English name, for the admin page. */
export function countryName(code: string): string {
  return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
}
