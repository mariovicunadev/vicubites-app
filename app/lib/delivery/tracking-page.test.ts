import { describe, expect, it } from "vitest";

import { trackingPage } from "./tracking-page";

describe("trackingPage", () => {
  it("marks the steps up to the current one", () => {
    const html = trackingPage({ searched: true, stage: "in_transit" });
    expect(html.match(/class="is-done"/g)).toHaveLength(3);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).not.toContain('role="alert"');
  });

  it("warns only after a search that found nothing", () => {
    expect(trackingPage({ searched: true, stage: null })).toContain('role="alert"');
    expect(trackingPage({ searched: false, stage: null })).not.toContain('role="alert"');
  });
});
