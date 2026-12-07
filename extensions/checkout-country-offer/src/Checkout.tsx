import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useState } from "preact/hooks";

import { DEFAULT_CODE, DEFAULT_COUNTRY, offerState, textSetting } from "./offer";

export default async () => {
  render(<Extension />, document.body);
};

/**
 * Free shipping for one country, claimed with a button. The button only adds a discount code: Shopify
 * checks the country and the one use per customer. The country comes from the checkout's localization,
 * so the extension never reads the buyer's address.
 */
function Extension() {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const code = textSetting(shopify.settings.value.code, DEFAULT_CODE);
  const offerCountry = textSetting(shopify.settings.value.country, DEFAULT_COUNTRY);
  const state = offerState({
    country: shopify.localization.country.value?.isoCode,
    offerCountry,
    code,
    appliedCodes: shopify.discountCodes.value.map((discount) => discount.code),
    shippingCost: shopify.cost.totalShippingAmount.value?.amount,
    canUpdateCodes: shopify.instructions.value.discounts.canUpdateDiscountCodes,
    isBusiness: Boolean(shopify.buyerIdentity?.purchasingCompany.value),
  });
  if (state === "hidden") return null;

  const { translate } = shopify.i18n;
  const country = countryName(offerCountry, shopify.localization.extensionLanguage.value.isoCode);
  if (state === "claimed") {
    return <s-banner tone="success" heading={translate("claimed", { country })} />;
  }

  async function claim() {
    setBusy(true);
    const result = await shopify.applyDiscountCodeChange({ type: "addDiscountCode", code });
    setFailed(result.type === "error");
    setBusy(false);
  }

  return (
    <s-box border="base" borderRadius="base" padding="base">
      <s-stack gap="small-200">
        <s-heading>{translate("heading", { country })}</s-heading>
        <s-text>{translate("body")}</s-text>
        <s-button variant="secondary" loading={busy} onClick={claim}>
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
