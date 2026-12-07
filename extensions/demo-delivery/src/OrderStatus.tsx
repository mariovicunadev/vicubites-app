import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

const ENDPOINT = "https://vicubites-app.vercel.app/api/delivery";

/** Mirrors the app's `Delivery` type. */
interface Delivery {
  stage: string;
  next: string | null;
}

export default async () => {
  render(<Extension />, document.body);
};

/**
 * Lets the customer of a test order move its delivery along. The backend decides: it answers only for a
 * test order of the signed-in customer, so on any other order the block stays hidden.
 */
function Extension() {
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [busy, setBusy] = useState(false);
  const [moved, setMoved] = useState(false);
  const [failed, setFailed] = useState(false);

  const orderId = shopify.order.value?.id;
  const signedIn = shopify.authenticationState.value === "fully_authenticated";
  const inEditor = Boolean(shopify.extension.editor);

  useEffect(() => {
    if (!orderId || !signedIn || inEditor) return;
    request("GET", orderId).then(setDelivery, () => setDelivery(null));
  }, [orderId, signedIn, inEditor]);

  const { translate } = shopify.i18n;
  if (inEditor) return <Card delivery={{ stage: "confirmed", next: "shipped" }} disabled />;
  if (!signedIn) {
    return (
      <s-section heading={translate("heading")}>
        <s-button variant="secondary" onClick={() => shopify.requireLogin()}>
          {translate("signIn")}
        </s-button>
      </s-section>
    );
  }
  if (!delivery || !orderId) return null;

  async function advance(id: string, from: string) {
    setBusy(true);
    try {
      setDelivery(await request("POST", id, from));
      setMoved(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <Card
      delivery={delivery}
      busy={busy}
      moved={moved}
      failed={failed}
      onAdvance={() => advance(orderId, delivery.stage)}
    />
  );
}

interface CardProps {
  delivery: Delivery;
  disabled?: boolean;
  busy?: boolean;
  moved?: boolean;
  failed?: boolean;
  onAdvance?: () => void;
}

function Card({ delivery, disabled, busy, moved, failed, onAdvance }: CardProps) {
  const { translate } = shopify.i18n;
  return (
    <s-section heading={translate("heading")}>
      <s-stack gap="base">
        <s-text>{translate("intro")}</s-text>
        <s-text type="strong">{translate(`stage.${delivery.stage}`)}</s-text>
        {delivery.next && (
          <s-button variant="secondary" loading={busy} disabled={disabled} onClick={onAdvance}>
            {translate(`next.${delivery.next}`)}
          </s-button>
        )}
        {moved && <s-text color="subdued">{translate("reload")}</s-text>}
        {failed && <s-text tone="critical">{translate("failed")}</s-text>}
      </s-stack>
    </s-section>
  );
}

async function request(method: "GET" | "POST", orderId: string, from = ""): Promise<Delivery> {
  const token = await shopify.sessionToken.get();
  const query = new URLSearchParams({ order: orderId, from });
  const response = await fetch(`${ENDPOINT}?${query}`, { method, headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Delivery request failed: ${response.status}`);
  return response.json();
}
