/**
 * The stop a buy gets when it names none (playbookFloor): its playbook's chart
 * line, never wider than the analyst's widest stop. TRV's chart as its
 * 2026-10-21 trigger run read it: a $398.95 buy, the base's low $341.52, the
 * last swing low $353.79, the 50-day $370.18, ATR $7.78, and a gap on 10-16
 * whose low was $368.63.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
import { playbookFloor, stockPlaybookText } from "./playbooks";
import { PLAYBOOK_TEMPLATES } from "./playbook-templates";
import { getSetup } from "./setups";
import type { PriceStructure } from "@/lib/market-data/price-structure";

const TRV = {
  price: 398.95,
  sma: { d20: { value: 371.38 }, d50: { value: 370.18 } },
  atr14: { dollars: 7.78, pct: 1.95 },
  swings: { lastLow: { price: 353.79, date: "2026-10-01" } },
  // Its last tight area is set at the base's low here, so the breakout's line sits deeper than the widest stop.
  base: { pivot: 398.7, low: 341.52, lastContractionLow: 341.52 },
  range: { high20: 399.71, low20: 353.79 },
  gaps: [{ date: "2026-10-16", direction: "DOWN", pct: -3.62, volumeRatio: 2.56, low: 368.63, mid: 379.77, high: 390.91 }],
} as unknown as PriceStructure;
const at = (setupId: string, o: { entry?: number; chart?: PriceStructure | null; atr?: number | null; buyAverage?: string | null; widestPct?: number } = {}) =>
  playbookFloor({ setup: getSetup(setupId)!, entry: o.entry ?? 398.95, chart: o.chart === undefined ? TRV : o.chart, atr: o.atr === undefined ? 7.78 : o.atr, buyAverage: o.buyAverage === undefined ? "sma50" : o.buyAverage, widestPct: o.widestPct ?? 10 });
const price = (r: ReturnType<typeof playbookFloor>) => ("price" in r ? r.price : r.refused);

describe("the stop a buy gets when it names none: the playbook's chart line, never wider than the analyst's widest (expert review 1.12-1)", () => {
  it("the line when it is closer than the widest stop: a swing low 5.7% under a $375 buy", () => {
    const r = at("PRE_CATALYST", { entry: 375 });
    expect(r).toEqual({ price: 353.79, note: "The stop is the playbook's line {swingLow} (the last swing low), $353.79, 5.7% under the buy, inside this analyst's 10% widest stop." });
  });

  it("a line deeper than the widest: the stop sits at the widest, and the note says how far inside the line", () => {
    // TRV's base low $341.52 is 14.4% under the $398.95 buy; the analyst's widest is 10%: $359.06.
    const r = at("BASE_BREAKOUT");
    expect(price(r)).toBe(359.06);
    expect("note" in r && r.note).toMatch(/widest, 10% under the buy at \$359\.06: the playbook's line \{tightLow\} .* is \$341\.52, 14\.4% under the buy, so the stop sits \$17\.54 above that line/);
    // The same buy for an 8% analyst sits at $367.03.
    expect(price(at("BASE_BREAKOUT", { widestPct: 8 }))).toBe(367.03);
    expect(price(at("COMPOUNDER_ACCUMULATION"))).toBe(359.06);
  });

  it("PEAD's line is the report day's low; past the widest, the widest; no report day, the widest", () => {
    const g = TRV.gaps[0];
    const reported = { ...TRV, reportDay: { reportDate: "2026-10-16", hour: "bmo", date: g.date, pct: 2, openPct: g.pct, spyPct: 0.5, volumeRatio: g.volumeRatio, low: g.low, mid: g.mid, high: g.high, sessionsAgo: 3 } } as unknown as PriceStructure;
    expect(price(at("PEAD", { chart: reported }))).toBe(368.63);
    expect(price(at("PEAD", { chart: reported, widestPct: 7 }))).toBe(371.02);
    const none = at("PEAD");
    expect(price(none)).toBe(359.06);
    expect("note" in none && none.note).toMatch(/the chart has no report day in the last 10 sessions/);
  });

  it("a pullback's line is one ATR under the average its buy names, or under the buy when that is lower", () => {
    // A touch at $375 over the $370.18 50-day: $370.18 − $7.78. Edited to the 20-day: $371.38 − $7.78. Under the average at $365: $365 − $7.78, rounded down.
    expect(price(at("MA_PULLBACK", { entry: 375 }))).toBe(362.4);
    expect(price(at("MA_PULLBACK", { entry: 375, buyAverage: "sma20" }))).toBe(363.6);
    expect(price(at("MA_PULLBACK", { entry: 365 }))).toBe(357.21);
    // TRV's $398.95 buy is 9.2% over its line: inside a 10% widest, past an 8% one.
    expect(price(at("MA_PULLBACK"))).toBe(362.4);
    expect(price(at("MA_PULLBACK", { widestPct: 8 }))).toBe(367.03);
  });

  it("no line to read: the widest, saying why", () => {
    const why = (r: ReturnType<typeof playbookFloor>) => ("note" in r ? r.note : r.refused);
    // No catalog playbook lacks a line since the insider playbook went (expert review 1.9b): one with its line taken off.
    const d8 = getSetup("PRE_CATALYST")!;
    const noLine = { ...d8, triggers: d8.triggers.filter((t) => !t.floor) };
    expect(why(playbookFloor({ setup: noLine, entry: 398.95, chart: TRV, atr: 7.78, buyAverage: "sma50", widestPct: 10 }))).toBe("The stop is this analyst's widest, 10% under the buy at $359.06: the playbook names no chart line for it.");
    expect(why(at("PRE_CATALYST", { atr: null, chart: { ...TRV, atr14: null } as PriceStructure }))).toMatch(/^The stop is this analyst's widest.*the ATR couldn't be read/);
    expect(why(at("MA_PULLBACK", { buyAverage: null }))).toMatch(/one ATR under the average bought, couldn't be read/);
    expect(why(at("EPISODIC_PIVOT", { chart: { ...TRV, gaps: [] } as unknown as PriceStructure }))).toMatch(/^The stop is this analyst's widest.*no gap up of 3% or more/);
    expect(why(at("BASE_BREAKOUT", { chart: null }))).toMatch(/^The stop is this analyst's widest.*the chart couldn't be read/);
  });

  it("a line within one ATR of the buy: the stop is one ATR under the buy; a line above the buy is refused", () => {
    const r = at("PRE_CATALYST", { entry: 358 });
    expect(price(r)).toBe(350.21); // $358 − $7.78, a cent lower where float rounding left it inside 1 ATR
    expect("note" in r && r.note).toMatch(/is within 1 ATR of the buy, so the stop sits 1 ATR under the buy/);
    expect(at("PRE_CATALYST", { entry: 350 })).toEqual({ refused: "The playbook's line {swingLow} (the last swing low) is $353.79, not under the $350.00 buy." });
  });

  it("when one ATR is more than the widest, the stop is the widest and the note says an ordinary day can reach it: never refused (g-audit-too-volatile)", () => {
    const r = at("PRE_CATALYST", { atr: 45 });
    expect(price(r)).toBe(359.06);
    expect("note" in r && r.note).toBe(
      "The stop is this analyst's widest, 10% under the buy at $359.06, the furthest your setting allows. A normal day can reach this stop: $359.06 is 10.0% (0.89 ATR) from the $398.95 buy, the stock moves $45.00 on a normal day (1 ATR, 11.3%), and Pre-catalyst run-up (PDUFA and dated binaries) puts its stop at least 1 ATR ($45.00, 11.3%) under the buy.",
    );
  });
});

describe("the stock's playbook, as the run after the buy reads it (expert review 2.5-1)", () => {
  it("lists the holding's lines by the playbook's own numbers, each marked on the stock, with its line, or not on it", () => {
    const templates = PLAYBOOK_TEMPLATES.COMPOUNDER_ACCUMULATION;
    const floor = templates.find((t) => t.writtenOn === "PROPOSAL")!;
    const onStock = (t: (typeof templates)[number]) => (t === floor ? "Sell if below $868" : null);
    const text = stockPlaybookText({ ticker: "gev", held: true, triggers: [] }, getSetup("COMPOUNDER_ACCUMULATION")!, templates, onStock);
    expect(text).toMatchSnapshot();
    expect(text.split("\n")[0]).toBe("## $GEV's playbook");
    expect(text).toContain("On the stock: Sell if below $868.");
    expect(text).toContain("Not on it.");
    // The playbook whole, as every run reads it (expert review 1.16-6): its lines for a watch too, unmarked on a holding.
    expect(text).toMatch(/^- W1 · Buy if above \{pivot\}.* in a long uptrend\.$/m);
  });

  it("on a holding: what a buy needs said as a buy's, and a line that reads as the playbook's is marked, not repeated (expert review F1-28)", () => {
    const templates = PLAYBOOK_TEMPLATES.COMPOUNDER_ACCUMULATION;
    const clock = templates.find((t) => t.writtenOn !== "WATCH" && t.action === "REVIEW")!;
    const held = stockPlaybookText({ ticker: "GEV", held: true, triggers: [] }, getSetup("COMPOUNDER_ACCUMULATION")!, templates, (t) => (t === clock ? "Review every 30 days" : null));
    expect(held).toContain("What qualifies a buy: Return on capital");
    expect(held).toContain("Its rules: ");
    expect(held).toContain("- H2 · Review every 30 days — The watch's clock, kept on the holding. On the stock.");
    // A watch reads the same text, its watch lines marked.
    expect(stockPlaybookText({ ticker: "GEV", held: false, triggers: [] }, getSetup("COMPOUNDER_ACCUMULATION")!, templates)).toContain("What qualifies a buy: Return on capital");
  });

  it("says a stock with no playbook has none", () => {
    expect(stockPlaybookText({ ticker: "NVDA", held: false, triggers: [] }, null, null)).toBe("$NVDA has no playbook.");
  });
});
