import "@shopify/ui-extensions/preact";
import { render } from "preact";

export default async () => {
  render(<Extension />, document.body);
};

/** Tells a visitor of the demo store which card details complete a test order. */
function Extension() {
  const { translate } = shopify.i18n;

  return (
    <s-banner tone="info" heading={translate("heading")}>
      <s-stack gap="small-200">
        <s-text>{translate("card")}</s-text>
        <s-text>{translate("warning")}</s-text>
      </s-stack>
    </s-banner>
  );
}
