/**
 * get_discovery's lines: a pick against the S&P at each horizon, and an agent's job, setting and record. Made-up
 * picks and prices.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { discoveryAgentLine, horizonWords, pickLine } from "./get-discovery";
import type { GradedPick } from "@/lib/discovery/pick-grades-load";

const pick: GradedPick = {
  id: "p1",
  ticker: "DOCU",
  analystId: "a1",
  mode: "ON",
  brief: "Beat and raised;\n gapped up on 3x volume.",
  pickedAt: "2026-11-02T23:30:00.000Z",
  grade: {
    boughtOn: "2026-11-03",
    horizons: {
      5: { status: "graded", ret: 0.061, spy: 0.012, excess: 0.049, soldOn: "2026-11-10" },
      20: { status: "graded", ret: -0.02, spy: 0.01, excess: -0.03, soldOn: "2026-12-02" },
      60: { status: "not_yet", dueOn: "2027-01-30" },
    },
  },
};

describe("get_discovery's lines", () => {
  it("says a horizon as the pick's move and the S&P's, or when it is due", () => {
    expect(horizonWords(pick.grade.horizons[5])).toBe("+6.1%, S&P +1.2%");
    expect(horizonWords(pick.grade.horizons[60])).toBe("due 2027-01-30");
    expect(horizonWords({ status: "no_price" })).toBe("no price");
  });

  it("a pick: the stock, its analyst, the day, sent or saved, and each horizon; full adds its brief on one line", () => {
    expect(pickLine(pick, "PEAD Specialist")).toBe("DOCU · for PEAD Specialist · picked 2026-11-02 · sent to research · 5 days +6.1%, S&P +1.2% · 20 days −2.0%, S&P +1.0% · 60 days due 2027-01-30");
    expect(pickLine({ ...pick, mode: "TRIAL" }, "PEAD Specialist")).toContain("· saved on trial ·");
    expect(pickLine(pick, "PEAD Specialist", "full").split("\n")[1]).toBe("  Brief: Beat and raised; gapped up on 3x volume.");
  });

  it("an agent: its job, the owner's setting, when it runs, whom it feeds, and its picks against the S&P", () => {
    const line = discoveryAgentLine(
      { id: "discovery_earnings_winners", name: "Earnings winners", does: "Screens the day's reports.", when: "Weekdays at 6:30 PM ET" },
      { mode: "TRIAL", sendsPerRun: 3, analystIds: ["a1"] },
      ["PEAD Specialist"],
      [pick],
    );
    expect(line).toBe(
      "Earnings winners (discovery_earnings_winners): Screens the day's reports. · on trial: saves its picks and sends none · Weekdays at 6:30 PM ET · feeds PEAD Specialist · up to 3 a run · 1 pick against the S&P · 5 days: 1 of 1 beat it, +4.9% on average · 20 days: 0 of 1 beat it, −3.0% on average · 60 days: none graded yet",
    );
    expect(discoveryAgentLine({ id: "x", name: "X", does: "", when: "" }, { mode: "OFF", sendsPerRun: 3, analystIds: [] }, [], [])).toContain("· off · ");
  });
});
