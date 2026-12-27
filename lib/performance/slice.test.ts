import type { DayBar } from "@/lib/discovery/pick-grades";
import type { FireFact, RunFact, TradeFact } from "./facts";
import { AFTER_DAYS, ENOUGH, OTHER, averageAfter, bandOf, bucketOf, bucketsBetween, daysBefore, filterMenus, filterRows, groupBy, overTime, percentile, resultsAfter, runStats, tally, topKeys, tradeStats } from "./slice";

const fire = (id: string, over: Partial<FireFact> = {}): FireFact => ({
  id, date: "2026-12-01", thesisId: "t1", ticker: "CEG", analystId: "a1", analyst: "Compounder", sentence: "Sell if below $300", action: "Sell", measure: "Price vs a set price", ...over,
});

describe("groups", () => {
  it("counts a row with several keys under each, the biggest group first, and one with none in no group", () => {
    const rows = [{ of: ["report", "floor"] }, { of: ["report"] }, { of: [] }];
    expect(groupBy(rows, (r) => r.of).map((g) => [g.key, g.rows.length])).toEqual([["report", 2], ["floor", 1]]);
    expect(tally(rows, (r) => r.of)).toEqual({ report: 2, floor: 1 });
  });
});

describe("filters", () => {
  const defs = [
    { id: "action", label: "Action", of: (f: FireFact) => f.action, order: ["Buy", "Sell"] },
    { id: "analyst", label: "Analyst", of: (f: FireFact) => f.analyst },
  ];
  const fires = [fire("a", { action: "Sell" }), fire("b", { action: "Buy", analyst: "Value" }), fire("c", { action: "Sell", analyst: "Value" }), fire("d", { action: "Trim" })];

  it("keeps every row while nothing is picked", () => {
    expect(filterRows(fires, defs, {})).toHaveLength(4);
    expect(filterRows(fires, defs, { action: [] })).toHaveLength(4);
  });

  it("keeps a row when it has any picked key in each filter that has a pick", () => {
    expect(filterRows(fires, defs, { action: ["Sell", "Buy"] }).map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(filterRows(fires, defs, { action: ["Sell"], analyst: ["Value"] }).map((f) => f.id)).toEqual(["c"]);
  });

  it("lists a filter's choices in its order, then the biggest group, and keeps one already picked", () => {
    expect(filterMenus(fires, defs, {})[0].options).toEqual(["Buy", "Sell", "Trim"]);
    expect(filterMenus(fires, defs, {})[1].options).toEqual(["Compounder", "Value"]);
    expect(filterMenus(fires, defs, { analyst: ["Gone"] })[1].options).toEqual(["Compounder", "Value", "Gone"]);
  });
});

describe("time", () => {
  it("puts a day in the week that starts on its Monday", () => {
    expect(bucketOf("2026-12-04", "day")).toBe("2026-12-04");
    expect(bucketOf("2026-12-04", "week")).toBe("2026-11-30"); // a Friday
    expect(bucketOf("2026-11-30", "week")).toBe("2026-11-30"); // the Monday itself
    expect(bucketOf("2026-12-06", "week")).toBe("2026-11-30"); // the Sunday after
  });

  it("lists every weekday, or every week, so a quiet one is an empty bar", () => {
    expect(bucketsBetween("2026-11-27", "2026-12-02", "day")).toEqual(["2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(bucketsBetween("2026-11-20", "2026-12-02", "week")).toEqual(["2026-11-16", "2026-11-23", "2026-11-30"]);
  });

  it("makes a chart's rows: one per day, one figure per group, the small groups folded into Other", () => {
    const fires = [
      fire("f1", { action: "Review" }), fire("f2", { action: "Review" }), fire("f3", { action: "Sell" }),
      fire("f4", { action: "Buy", date: "2026-12-03" }), fire("f5", { action: "Add", date: "2026-12-03" }),
    ];
    const s = overTime(fires, (f) => f.action, { by: "day", since: "2026-12-01", until: "2026-12-03", top: 2 });
    expect(s.keys).toEqual(["Review", "Add", OTHER]);
    expect(s.data).toEqual([
      { bucket: "2026-12-01", Review: 2, Add: 0, [OTHER]: 1 },
      { bucket: "2026-12-02", Review: 0, Add: 0, [OTHER]: 0 },
      { bucket: "2026-12-03", Review: 0, Add: 1, [OTHER]: 1 },
    ]);
  });

  it("keeps the named groups it is given, in their order, so a filter does not rename or recolour them", () => {
    const all = [fire("f1", { action: "Review" }), fire("f2", { action: "Review" }), fire("f3", { action: "Sell" }), fire("f4", { action: "Buy", thesisId: "t2" }), fire("f5", { action: "Add", thesisId: "t2" })];
    const keep = topKeys(all, (f) => f.action, 3);
    expect(keep).toEqual(["Review", "Add", "Buy"]);
    // Rows already grouped as Other stay in the rest: they are never a named group.
    expect(topKeys(all, (f) => (f.action === "Review" ? OTHER : f.action), 3)).toEqual(["Add", "Buy", "Sell"]);
    const one = overTime(all.filter((f) => f.thesisId === "t2"), (f) => f.action, { by: "day", since: "2026-12-01", until: "2026-12-01", keep });
    expect(one).toEqual({ keys: ["Add", "Buy"], data: [{ bucket: "2026-12-01", Add: 1, Buy: 1 }] });
    const fixed = overTime(all, (f) => f.action, { by: "day", since: "2026-12-01", until: "2026-12-01", keep: ["Sell", "Review", "Trim"] });
    expect(fixed).toEqual({ keys: ["Sell", "Review", OTHER], data: [{ bucket: "2026-12-01", Sell: 1, Review: 2, [OTHER]: 2 }] });
  });

  it("takes another figure than the count, and keeps a weekend day that has rows", () => {
    const runs = [{ date: "2026-12-05", type: "Discovery", tokens: 40 }, { date: "2026-12-04", type: "Morning", tokens: 100 }, { date: "2026-12-04", type: "Morning", tokens: 50 }];
    const s = overTime(runs, (r) => r.type, { by: "day", since: "2026-12-04", until: "2026-12-06", measure: (rs) => rs.reduce((n, r) => n + r.tokens, 0) });
    expect(s.data).toEqual([{ bucket: "2026-12-04", Morning: 150, Discovery: 0 }, { bucket: "2026-12-05", Morning: 0, Discovery: 40 }]);
  });
});

describe("runs", () => {
  const run = (over: Partial<RunFact> = {}): RunFact => ({
    id: "r", date: "2026-12-01", type: "Morning", analystId: "a1", analyst: "Compounder", end: "Completed", failed: false, note: null, seconds: 60, tokens: 1000, ...over,
  });

  it("reads the value a share of the list is at or under", () => {
    expect(percentile([], 0.5)).toBeNull();
    expect(percentile([30, 10, 20, 40], 0.5)).toBe(20);
    expect(percentile([30, 10, 20, 40], 0.95)).toBe(40);
  });

  it("gives the share completed of the runs that ended, and leaves an open run out of it", () => {
    expect(runStats([
      run(), run({ seconds: 120 }), run({ seconds: 300 }), run({ end: "Hit its step limit", failed: true, seconds: 200 }), run({ end: "Running", seconds: null, tokens: null }), run({ seconds: 40 }),
    ])).toEqual({ runs: 6, failed: 1, completedPct: 80, typicalSeconds: 120, tokens: 5000, avgTokens: 1000 });
  });

  it("has no share or times for no runs", () => {
    expect(runStats([])).toEqual({ runs: 0, failed: 0, completedPct: null, typicalSeconds: null, tokens: 0, avgTokens: null });
  });
});

describe("against the S&P", () => {
  // Thirty weekdays from Mon Nov 2 2026: 30 days have passed, 35 have not.
  const dates: string[] = [];
  for (const d = new Date("2026-11-02T12:00:00Z"); dates.length < 30; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6) dates.push(d.toISOString().slice(0, 10));
  const bars = (close: number): DayBar[] => dates.map((date) => ({ date, open: 100, close }));
  const at = new Date("2026-11-02T14:00:00Z");
  const row = (close: number) => ({ after: resultsAfter(at, bars(close), bars(101)) });

  it("is the stock less the S&P at each length, empty until it is that old and with no price", () => {
    expect(row(110).after).toEqual(AFTER_DAYS.map((d) => (d <= 30 ? 0.09 : null)));
    expect(resultsAfter(at, [], bars(100)).every((x) => x === null)).toBe(true);
  });

  it("averages the group, and gives no average under the least it shows", () => {
    const rows = [...Array.from({ length: ENOUGH - 1 }, () => row(101)), row(201)];
    expect(averageAfter(rows, 20)).toBeCloseTo(0.1);
    expect(averageAfter(rows, 60)).toBeNull();
    expect(averageAfter(rows.slice(1), 20)).toBeNull();
  });
});

describe("closed trades", () => {
  const trade = (ticker: string, gainPct: number, over: Partial<TradeFact> = {}): TradeFact => ({
    id: ticker, date: "2026-10-20", ticker, thesisId: null, analystId: "a1", analyst: "Compounder", playbook: "Breakout", endedBy: "Stop", sector: "Utilities",
    gainPct, realizedPnl: gainPct * 10, outcome: gainPct > 0 ? "WIN" : "LOSS", ...over,
  });
  // NVDA is one the broker did not price.
  const trades = [trade("CEG", 20, { endedBy: "Target" }), trade("MU", -8, { date: "2026-10-21" }), trade("IOT", -2, { realizedPnl: -10, date: "2026-10-21" }), trade("NVDA", 8, { realizedPnl: null, date: "2026-10-22" })];

  it("splits wins from losses on the position's outcome", () => {
    expect(tradeStats(trades)).toEqual({ trades: 4, wins: 2, losses: 2, winRatePct: 50, avgWinPct: 14, avgLossPct: -5, realizedPnl: 110 });
    // A breakeven is neither; a trimmed position that closed below its cost and won is a win.
    expect(tradeStats([trade("FLAT", -0.5, { outcome: "BREAKEVEN" }), trade("TRIM", -5, { outcome: "WIN" })])).toMatchObject({ trades: 2, wins: 1, losses: 0, winRatePct: 50 });
    expect(tradeStats([])).toEqual({ trades: 0, wins: 0, losses: 0, winRatePct: 0, avgWinPct: null, avgLossPct: null, realizedPnl: 0 });
  });

  it("puts each result in its band, from the band's low end up to its high end", () => {
    expect([-15.1, -15, -8, -2, 0, 5, 19.9, 20, null].map(bandOf)).toEqual(["Below −15%", "−15 to −10%", "−10 to −5%", "−5 to 0%", "0 to 5%", "5 to 10%", "10 to 20%", "Above 20%", null]);
  });

  it("counts a date range back from the day the rows were loaded", () => {
    expect(daysBefore("2026-12-04", 30)).toBe("2026-11-04");
    expect(daysBefore("2026-03-10", 90)).toBe("2025-12-10");
  });

  it("groups the same trades by anything a row carries", () => {
    expect(groupBy(trades, (t) => t.endedBy).map((g) => [g.key, tradeStats(g.rows).trades])).toEqual([["Stop", 3], ["Target", 1]]);
  });
});
