import { describe, expect, it } from "vitest";

import { emptyRun } from "./reminder-plan";
import { rowOutcome } from "./row-outcome";

const run = (patch: Partial<ReturnType<typeof emptyRun>>) => ({ ...emptyRun(), ...patch });

describe("rowOutcome", () => {
  it("lists the channels that delivered and no problems on a clean send", () => {
    expect(rowOutcome({ KLAVIYO: run({ sent: 1 }), FLOW: run({ sent: 1 }) })).toEqual({
      sent: ["KLAVIYO", "FLOW"],
      problems: [],
    });
  });

  it("reports one reason per channel that did not deliver, failures first", () => {
    expect(rowOutcome({ KLAVIYO: run({ noEmail: 1, failed: 1 }), FLOW: run({ sent: 1 }) })).toEqual({
      sent: ["FLOW"],
      problems: [{ channel: "KLAVIYO", problem: "failed" }],
    });
    expect(rowOutcome({ KLAVIYO: run({ noEmail: 1 }), FLOW: run({ alreadySent: 1 }) }).problems).toEqual([
      { channel: "KLAVIYO", problem: "noEmail" },
      { channel: "FLOW", problem: "alreadySent" },
    ]);
  });

  it("skips a channel that is not connected", () => {
    expect(rowOutcome({ KLAVIYO: null, FLOW: run({ optedOut: 1 }) })).toEqual({
      sent: [],
      problems: [{ channel: "FLOW", problem: "optedOut" }],
    });
  });
});
