/**
 * The floor a buy gets when it names none (playbookFloor): its floor's words
 * in code, on the chart, held to the sale rules. TRV's chart as its
 * 2026-10-21 trigger run read it: a $398.95 buy, the base's low $341.52, the
 * last swing low $353.79, the 50-day $370.18, ATR $7.78, and a gap on 10-16
 * whose low was $368.63.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { holdingTriggersText, playbookFloor } from "./playbooks";
import { PLAYBOOK_TEMPLATES } from "./playbook-templates";
import { getSetup } from "./setups";
import type { PriceStructure } from "@/lib/market-data/price-structure";

const TRV = {
  price: 398.95,
  sma: { d20: { value: 371.38 }, d50: { value: 370.18 } },
  atr14: { dollars: 7.78, pct: 1.95 },
  swings: { lastLow: { price: 353.79, date: "2026-10-01" } },
  base: { pivot: 398.7, low: 341.52 },
  range: { high20: 399.71, low20: 353.79 },
  gaps: [{ date: "2026-10-16", direction: "DOWN", pct: -3.62, volumeRatio: 2.56, low: 368.63, mid: 379.77, high: 390.91 }],
} as unknown as PriceStructure;
const at = (setupId: string, o: { entry?: number; chart?: PriceStructure | null; atr?: number | null; buyAverage?: string | null } = {}) =>
  playbookFloor({ setup: getSetup(setupId)!, entry: o.entry ?? 398.95, chart: o.chart === undefined ? TRV : o.chart, atr: o.atr === undefined ? 7.78 : o.atr, buyAverage: o.buyAverage === undefined ? "sma50" : o.buyAverage });

describe("the playbook's floor, when a buy names none: its words in code", () => {
  it("the key its words name: a run-up's swing low, a compounder's swing low inside its 15%", () => {
    expect(at("PRE_CATALYST")).toEqual({ price: 353.79 });
    expect(at("COMPOUNDER_ACCUMULATION")).toEqual({ price: 353.79 });
  });

  it("a breakout's base low 14.4% under the buy: the floor is 8% under the buy, the higher of the two (review 1.3)", () => {
    // Until Dec 3, 2026 a base low past 8% was refused, and on 122 of 122 replay breakouts it was.
    expect(at("BASE_BREAKOUT")).toEqual({ price: 367.03 });
  });

  it("the words' other level when it is higher: PEAD's 8% under the buy", () => {
    // The report day's low $368.63 against 8% under the buy: $367.03 at $398.95, $377.20 at $410. The floor is the
    // report day's (review 1.6), gap or no gap: TRV's 10-16 session, read as the session that traded a report.
    const g = TRV.gaps[0];
    const reported = { ...TRV, reportDay: { reportDate: "2026-10-16", hour: "bmo", date: g.date, pct: 2, openPct: g.pct, spyPct: 0.5, volumeRatio: g.volumeRatio, low: g.low, mid: g.mid, high: g.high, sessionsAgo: 3 } } as unknown as PriceStructure;
    expect(at("PEAD", { chart: reported })).toEqual({ price: 368.63 });
    expect(at("PEAD", { chart: reported, entry: 410 })).toEqual({ price: 377.2 });
    expect(at("PEAD")).toEqual({ refused: "The playbook's floor is {reportDayLow} (the report day's low), and the chart has no report day in the last 10 sessions: no report, its session hasn't closed yet, or the calendar couldn't be read." });
  });

  it("a pullback's floor is one ATR under the average its buy names, or under the buy when that is lower, at most 8% under the buy", () => {
    // A touch at $375 over the $370.18 50-day: $370.18 − $7.78. Edited to the 20-day: $371.38 − $7.78. Under the average at $365: $365 − $7.78, rounded down.
    expect(at("MA_PULLBACK", { entry: 375 })).toEqual({ price: 362.4 });
    expect(at("MA_PULLBACK", { entry: 375, buyAverage: "sma20" })).toEqual({ price: 363.6 });
    expect(at("MA_PULLBACK", { entry: 365 })).toEqual({ price: 357.21 });
    // TRV's $398.95 buy was 7.8% over its 50-day, not a pullback: the floor would be 9.2% under it.
    expect(at("MA_PULLBACK")).toEqual({ refused: "The playbook's floor one ATR under the 50-day average at $362.40 is 9.2% under the buy, and its words allow at most 8%." });
  });

  it("refused when it can't be checked: no ATR, a buy trigger that names no average, or its average unread", () => {
    expect(at("PRE_CATALYST", { atr: null, chart: { ...TRV, atr14: null } as PriceStructure })).toEqual({ refused: "The ATR couldn't be read, so the floor's distance from the buy can't be checked." });
    expect(at("MA_PULLBACK", { buyAverage: null })).toEqual({ refused: "The playbook's floor is one ATR under the average bought, and its buy trigger names no average." });
    expect(at("MA_PULLBACK", { chart: { ...TRV, sma: { d50: null } } as unknown as PriceStructure })).toEqual({ refused: "The playbook's floor is one ATR under the 50-day average, and it couldn't be read." });
  });

  it("refused when the level is within one ATR of the buy, or not under it", () => {
    expect(at("PRE_CATALYST", { entry: 358 })).toEqual({ refused: expect.stringMatching(/fails its rule: the sale \$353\.79 is 0\.54 ATR from the \$358\.00 buy/) });
    expect(at("PRE_CATALYST", { entry: 350 })).toEqual({ refused: "The playbook's floor {swingLow} is $353.79, not under the $350.00 buy." });
  });

  it("a flag's floor is the flag's low or 8% under the buy, whichever is higher (expert review 1.9a)", () => {
    // TRV's 20-day low is far under its $398.95 buy, so the floor is 8% under it.
    expect(at("MOMENTUM_FLAG")).toEqual({ price: 367.03 });
  });

  it("refused when its words name no key, or the chart has no number for it", () => {
    expect(at("INSIDER_CLUSTER")).toEqual({ refused: "The playbook's floor names no chart key." });
    expect(at("EPISODIC_PIVOT", { chart: { ...TRV, gaps: [] } as unknown as PriceStructure })).toEqual({ refused: "The playbook's floor is {gapDayLow} (the gap day's low), and the chart has no gap up of 3% or more in the last 10 sessions." });
    expect(at("BASE_BREAKOUT", { chart: null })).toEqual({ refused: "The playbook's floor is {baseLow} (the base's low), and the chart couldn't be read." });
  });
});

describe("the holding's playbook triggers, as the run after the buy reads them", () => {
  it("shows the floor as on, with its price and that it came with the buy, and lists the rest by the playbook's own numbers", () => {
    const text = holdingTriggersText({ ticker: "GEV", playbook: "Compounder accumulation", templates: PLAYBOOK_TEMPLATES.COMPOUNDER_ACCUMULATION, floor: "Sell if below $868" });
    expect(text.split("\n")).toEqual([
      "$GEV's playbook: Compounder accumulation.",
      "The floor is on already: Sell if below $868. It came with the buy.",
      "The triggers written at the fill:",
      "- H2 · Review every 30 days — The watch's clock, kept on the holding.",
      "- H3 · Review 60 days after the buy — The business checkpoint.",
      "- H4 · Add if above 7% from our entry — The second half.",
    ]);
    expect(text).not.toContain("H1");
    expect(text).not.toContain("{sellPrice}");
  });
});
