import { useFetcher } from "react-router";

import { countryName, type CountryOffersView, type CountryOfferView, type OfferFieldErrors } from "../lib/country-offers/offers";
import { ScrollRegion } from "./et/ScrollRegion";

interface OffersActionResult {
  saved: boolean;
  error: string | null;
  fieldErrors: OfferFieldErrors;
}

function OfferBadge({ offer }: { offer: CountryOfferView }) {
  if (!offer.active) return <span className="et-badge et-badge--neutral">Off</span>;
  if (offer.discountStatus === "ACTIVE") return <span className="et-badge et-badge--success">Active</span>;
  // Changed in Shopify's Discounts page: the button would show, but the code no longer works.
  return (
    <span className="et-badge et-badge--critical">
      {offer.discountStatus ? "Code is off in Discounts" : "Code was deleted"}
    </span>
  );
}

/** Free shipping offers by country: the list, its on/off and remove buttons, and the form to add one. */
export function CountryOffersSection({ offers, countries }: CountryOffersView) {
  const fetcher = useFetcher<OffersActionResult>();
  const busy = fetcher.state !== "idle";
  const errors = fetcher.data?.fieldErrors ?? {};
  const free = countries
    .filter((code) => !offers.some((offer) => offer.country === code))
    .map((code) => ({ code, name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section className="et-section" aria-labelledby="rules-offers">
      <h2 id="rules-offers" className="et-section__heading">
        Free shipping by country
      </h2>
      <div className="et-panel et-copy et-rule-card">
        <p className="muted">
          When an order ships to one of these countries, the Country offer block in checkout shows a button that adds
          the code. One use per customer. Combines with order and product discounts. Turning an offer off or removing
          it also turns off its code.
        </p>
        {fetcher.data?.error ? (
          <div className="et-banner" role="alert">
            <strong>Shopify rejected the change</strong>
            {fetcher.data.error}
          </div>
        ) : null}
        {fetcher.data?.saved ? (
          <div className="et-banner et-banner--success" role="status">
            <strong>Saved. Checkout uses the new list now.</strong>
          </div>
        ) : null}
        {offers.length > 0 ? (
          <ScrollRegion label="Free shipping offers">
            <table className="et-table">
              <thead>
                <tr>
                  <th scope="col">Country</th>
                  <th scope="col">Code</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => {
                  const name = countryName(offer.country);
                  const working = offer.active && offer.discountStatus === "ACTIVE";
                  return (
                    <tr key={offer.country}>
                      <td>{name}</td>
                      <td className="nowrap">{offer.code}</td>
                      <td>
                        <OfferBadge offer={offer} />
                      </td>
                      <td>
                        <fetcher.Form method="post" className="et-inline">
                          <input type="hidden" name="country" value={offer.country} />
                          {offer.discountStatus ? (
                            <button
                              type="submit"
                              name="intent"
                              value={working ? "offer-off" : "offer-on"}
                              className="et-button et-button--compact"
                              aria-label={`Turn ${working ? "off" : "on"} the offer for ${name}`}
                              disabled={busy}
                            >
                              {working ? "Turn off" : "Turn on"}
                            </button>
                          ) : null}
                          <button
                            type="submit"
                            name="intent"
                            value="offer-remove"
                            className="et-button et-button--compact"
                            aria-label={`Remove the offer for ${name}`}
                            disabled={busy}
                          >
                            Remove
                          </button>
                        </fetcher.Form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollRegion>
        ) : (
          <p>No offers yet.</p>
        )}
        <fetcher.Form method="post" className="et-form" aria-busy={busy}>
          <input type="hidden" name="intent" value="offer-add" />
          <div className="et-fields-row">
            <div className="et-field">
              <label htmlFor="offer-country">Country</label>
              <select
                id="offer-country"
                name="country"
                className="et-input"
                defaultValue=""
                required
                aria-invalid={errors.country ? true : undefined}
                aria-describedby={errors.country ? "offer-country-error" : undefined}
              >
                <option value="">Choose a country</option>
                {free.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
              {errors.country ? (
                <span className="et-field__error" id="offer-country-error" role="alert">
                  {errors.country}
                </span>
              ) : null}
            </div>
            <div className="et-field">
              <label htmlFor="offer-code">Discount code</label>
              <input
                id="offer-code"
                name="code"
                className="et-input"
                maxLength={20}
                autoComplete="off"
                required
                aria-invalid={errors.code ? true : undefined}
                aria-describedby={errors.code ? "offer-code-error" : undefined}
              />
              {errors.code ? (
                <span className="et-field__error" id="offer-code-error" role="alert">
                  {errors.code}
                </span>
              ) : null}
            </div>
          </div>
          <div>
            <button type="submit" className="et-button et-button--compact et-button--primary" disabled={busy}>
              Add offer
            </button>
          </div>
        </fetcher.Form>
      </div>
    </section>
  );
}
