import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useState } from "preact/hooks";

import { canEditLine, maxQuantity, parseQuantity } from "./quantity";

export default async () => {
  render(<Extension />, document.body);
};

/**
 * Quantity control under each line of the order summary: a field to type in, with buttons to step by
 * one. The buttons are ours because the field's built-in stepper didn't change the quantity in a live
 * checkout. Hidden where checkout doesn't allow line changes (accelerated checkouts, draft orders)
 * and on bundle lines.
 */
function Extension() {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const line = shopify.target.value;
  if (!canEditLine(line, shopify.instructions.value.lines.canUpdateCartLine)) return null;

  const { translate } = shopify.i18n;
  const isBusiness = Boolean(shopify.buyerIdentity?.purchasingCompany.value);
  const max = maxQuantity(shopify.settings.value.max_quantity, isBusiness);

  async function setQuantity(quantity: number | null) {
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

  const step = (by: number) => setQuantity(parseQuantity(String(line.quantity + by), max));

  return (
    <s-stack gap="small-200">
      <s-grid gridTemplateColumns="auto 1fr auto" gap="small-200" alignItems="center">
        <s-button
          variant="secondary"
          accessibilityLabel={translate("decrease")}
          disabled={busy || line.quantity <= 1}
          onClick={() => step(-1)}
        >
          −
        </s-button>
        <s-number-field
          label={translate("label")}
          controls="none"
          min={1}
          max={max}
          value={String(line.quantity)}
          disabled={busy}
          onChange={(event: Event) =>
            setQuantity(parseQuantity((event.currentTarget as HTMLInputElement).value, max))
          }
        />
        <s-button
          variant="secondary"
          accessibilityLabel={translate("increase")}
          disabled={busy || (max !== undefined && line.quantity >= max)}
          onClick={() => step(1)}
        >
          +
        </s-button>
      </s-grid>
      {failed && <s-text tone="critical">{translate("failed")}</s-text>}
    </s-stack>
  );
}
