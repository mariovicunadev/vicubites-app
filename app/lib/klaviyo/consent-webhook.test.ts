import type { ActionFunctionArgs } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

const { graphql } = vi.hoisted(() => ({ graphql: vi.fn() }));

vi.mock("../../shopify.server", () => ({
  authenticate: {
    webhook: () =>
      Promise.resolve({
        admin: { graphql },
        payload: { customer_id: 42 },
        shop: "demo.myshopify.com",
        topic: "CUSTOMERS_EMAIL_MARKETING_CONSENT_UPDATE",
      }),
  },
}));
vi.mock("../../db.server", () => ({ default: {} }));

import { action } from "../../routes/webhooks.customers.consent";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("answers 200 and sends nothing without a Klaviyo key", async () => {
  vi.stubEnv("KLAVIYO_PRIVATE_KEY", "");
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const request = new Request("https://app.example/webhooks/customers/consent", { method: "POST" });
  const response = await action({ request } as ActionFunctionArgs);
  expect(response.status).toBe(200);
  expect(graphql).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});
