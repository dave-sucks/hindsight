jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: jest.fn() }));
jest.mock("@/lib/market-data/live-quote", () => ({ getLiveQuotes: jest.fn() }));

import { isPlaybook, playbookOf, resultItems, resultLines } from "./get-trades";
import type { TradeResults } from "@/lib/performance/trade-results";

// One closed trade: MU bought at $100, sold at $110 on its stop five days later, the S&P up 5% over the same days.
const mu = {
  symbol: "MU", analyst: "Tech Leaders", setup: "Breakout", direction: "LONG", entry: 100, close: 110, gainPct: 10, r: 1.5, daysHeld: 5,
  realizedPnl: 250, closeReason: "STOP", openedAt: new Date("2026-12-03T15:00:00Z"), closedAt: new Date("2026-12-08T20:00:00Z"), spMove: 0.05,
};
const results: Partial<TradeResults> = {
  trades: 2,
  bySetup: [{ setup: "Breakout", trades: 2, winRatePct: 50, avgR: 0.4, avgHoldDays: 6, avgGiveBackPts: 3.2, spAvg: 0.014 }],
  byAnalyst: [
    { analyst: "Tech Leaders", trades: 1, winRatePct: 100, avgR: 1.5, avgGiveBackPts: 2, spAvg: 0.05 },
    { analyst: "Earnings Winners", trades: 1, winRatePct: 0, avgR: -0.7 },
  ],
  recent: [mu],
};
const text = (c: string | { text: string }) => (typeof c === "string" ? c : c.text);

describe("get_trades' closed trades on the run page", () => {
  it("draws the record by playbook, by analyst and the trades each as one table, the numbers before the names", () => {
    const items = resultItems(results, "2 closed trades.");
    expect(items.map((i) => i.kind)).toEqual(["generic", "table", "table", "table"]);
    const [, setups, analysts, trades] = items as Array<Extract<(typeof items)[number], { kind: "table" }>>;
    expect(setups.columns).toEqual(["Trades", "Win rate", "Average R", "Days held", "Given back from the peak", "S&P same days", "Playbook"]);
    expect(setups.rows[0].cells.map(text)).toEqual(["2", "50%", "+0.4R", "6d", "3.2 pts", "+1.4%", "Breakout"]);
    expect(analysts.columns).toEqual(["Trades", "Win rate", "Average R", "Given back from the peak", "S&P same days", "Analyst"]);
    expect(analysts.rows.map((r) => r.cells.map(text))).toEqual([["1", "100%", "+1.5R", "2.0 pts", "+5.0%", "Tech Leaders"], ["1", "0%", "-0.7R", "—", "—", "Earnings Winners"]]);
    expect(trades.rows[0].ticker).toBe("MU");
    expect(trades.rows[0].cells.map(text)).toEqual(["Win", "+10.0%", "+1.5R", "$100.00", "$110.00", "5d", "+$250.00", "+5.0%", "Dec 8 (stop)", "Breakout"]);
    expect(trades.rows[0].cells[1]).toEqual({ text: "+10.0%", tone: "pos" });
  });

  it("gives the model each row as its line, joined from the same cells the page draws", () => {
    expect(resultLines(results, "2 closed trades.")).toEqual([
      "2 closed trades.",
      "playbook Breakout \u00b7 2 trades \u00b7 50% win \u00b7 +0.4R \u00b7 6d held \u00b7 3.2 pts given back from the peak \u00b7 S&P +1.4% over the same days",
      "Tech Leaders \u00b7 1 trade \u00b7 100% win \u00b7 +1.5R \u00b7 2.0 pts given back from the peak \u00b7 S&P +5.0% over the same days",
      "Earnings Winners \u00b7 1 trade \u00b7 0% win \u00b7 -0.7R",
      "MU \u00b7 Win \u00b7 +10.0% \u00b7 +1.5R \u00b7 entry $100.00 \u00b7 exit $110.00 \u00b7 held 5d \u00b7 +$250.00 \u00b7 S&P +5.0% over the same days \u00b7 closed Dec 8 (stop) \u00b7 playbook Breakout",
    ]);
  });
});

describe("get_trades' playbook filter", () => {
  it("reads a playbook by its name or id, and none for a stock never filed under one or filed under none fits", () => {
    expect(playbookOf("base breakout")).toEqual({ id: "BASE_BREAKOUT" });
    expect(playbookOf("None")).toEqual({ id: "NONE" });
    expect(isPlaybook("base_breakout", "BASE_BREAKOUT")).toBe(true);
    expect(isPlaybook(null, "BASE_BREAKOUT")).toBe(false);
    expect([null, undefined, "NONE", "BASE_BREAKOUT"].map((id) => isPlaybook(id, "NONE"))).toEqual([true, true, true, false]);
  });

  it("names the playbooks, and none, when it knows none by that name", () => {
    expect((playbookOf("Moonshots") as { summary: string }).summary).toMatch(/^No playbook is named Moonshots\. The playbooks: Base breakout, .*; or none\.$/);
  });
});

describe("how a closed trade ended", () => {
  it("is named by reasonName, the name every reader of a closed trade gives it, never the raw code", () => {
    const invalidated = { ...results, recent: [{ ...mu, closeReason: "THESIS_INVALIDATED" }] };
    const [, , , trades] = resultItems(invalidated, "1 closed trade.") as Array<Extract<ReturnType<typeof resultItems>[number], { kind: "table" }>>;
    expect(text(trades.rows[0].cells[8])).toBe("Dec 8 (thesis invalidated)");
    expect(resultLines(invalidated, "1 closed trade.").slice(-1)[0]).toContain("· closed Dec 8 (thesis invalidated) ·");
  });
});
