/** An agent's saved rows, graded and grouped: its picks, and apart from them the stocks it turned down. Made-up rows and prices. */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { BENCHMARK, gradeRows, type PickRow } from "./pick-grades-load";
import type { DayBar } from "./pick-grades";

// Mon Nov 2 .. Fri Nov 13 2026, ten sessions.
const DAYS = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"];
/** Bars that open at 100 every session and close the fifth at `fifth`. */
const bars = (fifth: number, n = 10): DayBar[] => DAYS.slice(0, n).map((date, k) => ({ date, open: 100, close: k === 4 ? fifth : 100 }));
// 9:00 AM ET on Mon Nov 2 2026: bought at that day's open.
const row = (id: string, ticker: string, over: Partial<PickRow> = {}): PickRow => ({ id, agent: "discovery_x", analystId: "a1", ticker, mode: "TRIAL", brief: "", createdAt: new Date("2026-11-02T14:00:00Z"), turnedDown: false, ...over });

describe("gradeRows", () => {
  const prices = new Map<string, DayBar[]>([
    [BENCHMARK, bars(100)],
    ["AAA", bars(110)],
    ["BBB", bars(120)],
    ["CCC", bars(105)],
    ["SMH", bars(104)],
    ["XLF", []],
  ]);
  const fundOf = new Map([
    ["AAA", "SMH"],
    ["CCC", "XLF"],
  ]);
  const out = gradeRows([row("1", "AAA"), row("2", "BBB", { turnedDown: true }), row("3", "CCC", { turnedDown: true }), row("4", "AAA", { mode: "OFF" })], prices, fundOf);
  const agent = out.discovery_x;

  it("grades a turned-down stock the same way, apart from the picks and out of their average", () => {
    expect(agent.picks.map((p) => p.ticker)).toEqual(["AAA"]);
    expect(agent.turnedDown.picks.map((p) => p.ticker)).toEqual(["BBB", "CCC"]);
    const five = agent.turnedDown.picks[0].grade.horizons[5];
    expect(five.status === "graded" && five.excess).toBeCloseTo(0.2);
    expect(agent.summary[5].graded).toBe(1);
    expect(agent.summary[5].avgExcess).toBeCloseTo(0.1);
    expect(agent.turnedDown.summary[5].graded).toBe(2);
    expect(agent.turnedDown.summary[5].avgExcess).toBeCloseTo(0.125);
  });

  it("grades each against its own fund, and says which is missing when it can't", () => {
    const pick = agent.picks[0];
    expect(pick.fund).toBe("SMH");
    const five = pick.vsFund[5];
    expect(five.status === "graded" && five.excess).toBeCloseTo(0.06);
    expect(agent.fundSummary[5]).toMatchObject({ graded: 1, beat: 1 });
    expect(agent.turnedDown.picks[0].fund).toBeNull();
    expect(agent.turnedDown.picks[0].vsFund[5]).toEqual({ status: "no_fund", missing: "classification" });
    expect(agent.turnedDown.picks[1].vsFund[5]).toEqual({ status: "no_fund", missing: "bars" });
    expect(agent.turnedDown.fundSummary[5].graded).toBe(0);
  });
});
