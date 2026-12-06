import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useState } from "preact/hooks";

import { canEditLine, maxQuantity, parseQuantity } from "./quantity";

export default async () => {
  render(<Extension />, document.body);
};

/**
 * Quantity stepper under each line of the order summary. Hidden where checkout doesn't allow line
 * changes (accelerated checkouts, draft orders) and on bundle lines.
 */
function Extension() {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const line = shopify.target.value;
  if (!canEditLine(line, shopify.instructions.value.lines.canUpdateCartLine)) return null;

  const { translate } = shopify.i18n;
  const isBusiness = Boolean(shopify.buyerIdentity?.purchasingCompany.value);
  const max = maxQuantity(shopify.settings.value.max_quantity, isBusiness);

  async function onChange(event: Event) {
    const quantity = parseQuantity((event.currentTarget as HTMLInputElement).value, max);
    if (quantity === null || quantity === line.quantity) return;
    setBusy(true);
    // Line IDs aren't stable, so read the current one right before the change.
    const result = await shopify.applyCartLinesChange({
      type: "updateCartLine",
      id: shopify.target.value.id,
      quantity,
    });
    setFailed(result.type === "error");
    setBusy(false);
  }

  return (
    <s-stack gap="small-200">
      <s-number-field
        label={translate("label")}
        controls="stepper"
        min={1}
        max={max}
        step={1}
        value={String(line.quantity)}
        disabled={busy}
        onChange={onChange}
      />
      {failed && <s-text tone="critical">{translate("failed")}</s-text>}
    </s-stack>
  );
}
