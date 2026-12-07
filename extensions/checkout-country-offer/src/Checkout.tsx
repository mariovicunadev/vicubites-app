import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useState } from "preact/hooks";

import { activeOffers, offerState } from "./offer";

export default async () => {
  render(<Extension />, document.body);
};

/**
 * Free shipping by country, claimed with a button. The button only adds a discount code: Shopify checks
 * the country and the one use per customer. The country comes from the checkout's localization, so the
 * extension never reads the buyer's address.
 */
function Extension() {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const { translate } = shopify.i18n;
  const language = shopify.localization.extensionLanguage.value.isoCode;
  const offers = activeOffers(shopify.appMetafields.value);

  // The editor's sample order rarely ships to an offer's country: show the first offer, so the block
  // can be seen and placed.
  if (shopify.extension.editor) {
    if (!offers[0]) return <s-banner heading={translate("empty")} />;
    return <OfferCard country={countryName(offers[0].country, language)} disabled />;
  }

  const offer = offers.find(({ country }) => country === shopify.localization.country.value?.isoCode);
  if (!offer) return null;
  const { code } = offer;
  const state = offerState({
    code,
    appliedCodes: shopify.discountCodes.value.map((discount) => discount.code),
    shippingCost: shopify.cost.totalShippingAmount.value?.amount,
    canUpdateCodes: shopify.instructions.value.discounts.canUpdateDiscountCodes,
    isBusiness: Boolean(shopify.buyerIdentity?.purchasingCompany.value),
  });
  if (state === "hidden") return null;

  const country = countryName(offer.country, language);
  if (state === "claimed") {
    return <s-banner tone="success" heading={translate("claimed", { country })} />;
  }

  async function claim() {
    setBusy(true);
    const result = await shopify.applyDiscountCodeChange({ type: "addDiscountCode", code });
    setFailed(result.type === "error");
    setBusy(false);
  }

  return <OfferCard country={country} busy={busy} failed={failed} onClaim={claim} />;
}

interface OfferCardProps {
  country: string;
  disabled?: boolean;
  busy?: boolean;
  failed?: boolean;
  onClaim?: () => void;
}

function OfferCard({ country, disabled, busy, failed, onClaim }: OfferCardProps) {
  const { translate } = shopify.i18n;
  return (
    <s-box border="base" borderRadius="base" padding="base">
      <s-stack gap="small-200">
        <s-heading>{translate("heading", { country })}</s-heading>
        <s-text>{translate("body")}</s-text>
        <s-button variant="secondary" loading={busy} disabled={disabled} onClick={onClaim}>
          {translate("claim")}
        </s-button>
        {failed && <s-text tone="critical">{translate("failed")}</s-text>}
      </s-stack>
    </s-box>
  );
}

/** The country's name in the buyer's language, or its code where the name isn't available. */
function countryName(code: string, language: string): string {
  try {
    return new Intl.DisplayNames([language], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
