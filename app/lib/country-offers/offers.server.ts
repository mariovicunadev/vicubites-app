import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";

import type { CountryCode, DiscountBuyerSelection } from "../../types/admin.types";
import { assertNoUserErrors } from "../admin/errors";
import { adminGraphql } from "../admin/graphql.server";
import {
  COUNTRY_OFFERS_KEY,
  matchesOffer,
  readOffers,
  validateOfferForm,
  type CountryOffer,
  type CountryOffersView,
  type OfferFieldErrors,
} from "./offers";

type AdminGraphql = AdminApiContext["graphql"];

const COUNTRY_OFFERS_OVERVIEW = `#graphql
  query countryOffersOverview {
    shop {
      id
      shipsToCountries
      offers: metafield(namespace: "$app", key: "country-offers") {
        jsonValue
      }
    }
  }
`;

const COUNTRY_OFFER_STATUSES = `#graphql
  query countryOfferStatuses($ids: [ID!]!) {
    nodes(ids: $ids) {
      id
      ... on DiscountCodeNode {
        codeDiscount {
          __typename
          ... on DiscountCodeFreeShipping {
            status
          }
        }
      }
    }
  }
`;

const COUNTRY_OFFER_BY_CODE = `#graphql
  query countryOfferByCode($code: String!) {
    codeDiscountNodeByCode(code: $code) {
      id
      codeDiscount {
        __typename
        ... on DiscountCodeFreeShipping {
          status
          destinationSelection {
            __typename
            ... on DiscountCountries {
              countries
              includeRestOfWorld
            }
          }
        }
      }
    }
  }
`;

const COUNTRY_OFFER_CREATE = `#graphql
  mutation countryOfferCreate($discount: DiscountCodeFreeShippingInput!) {
    discountCodeFreeShippingCreate(freeShippingCodeDiscount: $discount) {
      codeDiscountNode {
        id
      }
      userErrors {
        field
        message
        code
      }
    }
  }
`;

const COUNTRY_OFFER_ACTIVATE = `#graphql
  mutation countryOfferActivate($id: ID!) {
    discountCodeActivate(id: $id) {
      userErrors {
        field
        message
        code
      }
    }
  }
`;

const COUNTRY_OFFER_DEACTIVATE = `#graphql
  mutation countryOfferDeactivate($id: ID!) {
    discountCodeDeactivate(id: $id) {
      userErrors {
        field
        message
        code
      }
    }
  }
`;

const COUNTRY_OFFERS_SET = `#graphql
  mutation countryOffersSet($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      metafields {
        id
      }
      userErrors {
        field
        message
        code
      }
    }
  }
`;

async function readState(graphql: AdminGraphql) {
  const { shop } = await adminGraphql(graphql, COUNTRY_OFFERS_OVERVIEW);
  return {
    shopId: shop.id,
    countries: shop.shipsToCountries as string[],
    offers: readOffers(shop.offers?.jsonValue),
  };
}

async function readStatuses(graphql: AdminGraphql, ids: string[]): Promise<Map<string, string>> {
  const statuses = new Map<string, string>();
  if (ids.length === 0) return statuses;
  const { nodes } = await adminGraphql(graphql, COUNTRY_OFFER_STATUSES, { variables: { ids } });
  for (const node of nodes) {
    if (node && "codeDiscount" in node && node.codeDiscount.__typename === "DiscountCodeFreeShipping") {
      statuses.set(node.id, node.codeDiscount.status);
    }
  }
  return statuses;
}

export async function loadCountryOffers(graphql: AdminGraphql): Promise<CountryOffersView> {
  const { offers, countries } = await readState(graphql);
  const statuses = await readStatuses(graphql, offers.map((offer) => offer.discountId));
  return {
    countries,
    offers: offers.map((offer) => ({ ...offer, discountStatus: statuses.get(offer.discountId) ?? null })),
  };
}

async function writeOffers(graphql: AdminGraphql, ownerId: string, offers: CountryOffer[]): Promise<void> {
  const metafield = { ownerId, namespace: "$app", key: COUNTRY_OFFERS_KEY, type: "json", value: JSON.stringify(offers) };
  const data = await adminGraphql(graphql, COUNTRY_OFFERS_SET, { variables: { metafields: [metafield] } });
  assertNoUserErrors("countryOffersSet", data.metafieldsSet?.userErrors);
}

async function activate(graphql: AdminGraphql, id: string): Promise<void> {
  const data = await adminGraphql(graphql, COUNTRY_OFFER_ACTIVATE, { variables: { id } });
  assertNoUserErrors("countryOfferActivate", data.discountCodeActivate?.userErrors);
}

/** Turns the code off in Shopify, unless it's already off or deleted. */
async function deactivate(graphql: AdminGraphql, id: string): Promise<void> {
  if ((await readStatuses(graphql, [id])).get(id) !== "ACTIVE") return;
  const data = await adminGraphql(graphql, COUNTRY_OFFER_DEACTIVATE, { variables: { id } });
  assertNoUserErrors("countryOfferDeactivate", data.discountCodeDeactivate?.userErrors);
}

/**
 * Creates the free shipping code, or takes over an existing one that already ships free to that country
 * only, then adds the offer to the list. The discount goes first: checkout never shows an offer whose
 * code doesn't exist, and a retry picks up a code left behind by a failed save.
 *
 * Returns the fields to fix, or `null` once saved.
 */
export async function addCountryOffer(
  graphql: AdminGraphql,
  form: { get(name: string): FormDataEntryValue | null },
): Promise<OfferFieldErrors | null> {
  const state = await readState(graphql);
  const result = validateOfferForm(form, state);
  if (!result.ok) return result.fieldErrors;
  const { country, code } = result.value;

  const existing = (await adminGraphql(graphql, COUNTRY_OFFER_BY_CODE, { variables: { code } })).codeDiscountNodeByCode;
  let discountId: string;
  if (existing) {
    if (!matchesOffer(existing.codeDiscount, country)) return { code: "This code already exists for another discount." };
    discountId = existing.id;
    if (!("status" in existing.codeDiscount) || existing.codeDiscount.status !== "ACTIVE") {
      await activate(graphql, discountId);
    }
  } else {
    const { discountCodeFreeShippingCreate: created } = await adminGraphql(graphql, COUNTRY_OFFER_CREATE, {
      variables: {
        discount: {
          title: code,
          code,
          startsAt: new Date().toISOString(),
          context: { all: "ALL" as DiscountBuyerSelection },
          destination: { countries: { add: [country as CountryCode] } },
          appliesOncePerCustomer: true,
          appliesOnOneTimePurchase: true,
          // On a repeat delivery, only the first order ships free.
          appliesOnSubscription: true,
          recurringCycleLimit: 1,
          combinesWith: { orderDiscounts: true, productDiscounts: true },
        },
      },
    });
    assertNoUserErrors("countryOfferCreate", created?.userErrors);
    if (!created?.codeDiscountNode) return { code: "Shopify didn't create the discount. Try again." };
    discountId = created.codeDiscountNode.id;
  }

  await writeOffers(graphql, state.shopId, [...state.offers, { country, code, discountId, active: true }]);
  return null;
}

/** Turns an offer and its code on or off together, in the order that never shows a dead offer. */
export async function setCountryOfferActive(graphql: AdminGraphql, country: string, active: boolean): Promise<void> {
  const { shopId, offers } = await readState(graphql);
  const offer = offers.find((item) => item.country === country);
  if (!offer) return;
  const next = offers.map((item) => (item === offer ? { ...item, active } : item));
  if (active) await activate(graphql, offer.discountId);
  await writeOffers(graphql, shopId, next);
  if (!active) await deactivate(graphql, offer.discountId);
}

/** Takes the offer off the list and turns its code off. The discount stays in Shopify with its history. */
export async function removeCountryOffer(graphql: AdminGraphql, country: string): Promise<void> {
  const { shopId, offers } = await readState(graphql);
  const offer = offers.find((item) => item.country === country);
  if (!offer) return;
  await writeOffers(graphql, shopId, offers.filter((item) => item !== offer));
  await deactivate(graphql, offer.discountId);
}
