import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useState } from "preact/hooks";

import { CONSENT_KEY, consentChecked, consentView, hasDryFood, remindersOff } from "./refill";

export default async () => {
  render(<Extension />, document.body);
};

/**
 * The only email checkbox in checkout. With dry food in the cart it also covers
 * Refill Radar alerts. The choice is a cart metafield that Shopify copies to the
 * order; the app subscribes the customer when the order arrives.
 */
function Extension() {
  const [failed, setFailed] = useState(false);
  const metafields = shopify.appMetafields.value;
  const lines = shopify.lines.value.map((line) => ({
    productId: line.merchandise.product.id,
    variantId: line.merchandise.id,
  }));
  const view = consentView({
    // Business orders have no refill forecast.
    dryFood: !shopify.buyerIdentity?.purchasingCompany.value && hasDryFood(lines, metafields),
    subscribed: shopify.buyerIdentity?.customer.value?.acceptsEmailMarketing ?? false,
    remindersOff: remindersOff(metafields),
    // Accelerated checkouts (Apple Pay, Google Pay) and draft orders can't set cart metafields.
    canChoose: shopify.instructions.value.metafields.canSetCartMetafields,
  });
  if (!view) return null;

  const { translate } = shopify.i18n;

  async function onChange(event: Event) {
    const checked = (event.currentTarget as HTMLInputElement).checked;
    const result = await shopify.applyMetafieldChange({
      type: "updateCartMetafield",
      metafield: { namespace: "$app", key: CONSENT_KEY, type: "boolean", value: String(checked) },
    });
    setFailed(result.type === "error");
  }

  if (view === "listed") return <s-text>{translate("listed")}</s-text>;

  return (
    <s-stack gap="small-200">
      <s-heading>{translate(`${view}.heading`)}</s-heading>
      <s-checkbox label={translate(`${view}.checkbox`)} checked={consentChecked(metafields)} onChange={onChange} />
      <s-text color="subdued">{translate("unsubscribe")}</s-text>
      {failed && <s-text tone="critical">{translate("saveFailed")}</s-text>}
    </s-stack>
  );
}
