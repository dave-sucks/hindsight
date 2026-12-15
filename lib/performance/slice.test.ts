import type { FireFact, LookFact, ProposalFact, RunFact, TradeFact } from "./facts";
import { OTHER, bucketOf, bucketsBetween, byStock, byTrigger, filterMenus, filterRows, funnelOf, groupBy, legendOf, longestStreak, overTime, percentile, pnlCurve, resultBands, runStats, sameDayPairs, tally, topKeys, tradeStats, unanswered, daysBefore } from "./slice";

const fire = (id: string, over: Partial<FireFact> = {}): FireFact => ({
  id, date: "2026-12-01", thesisId: "t1", ticker: "CEG", analystId: "a1", analyst: "Compounder", trigger: "t1|s1", sentence: "Sell if below $300",
  action: "Sell", onFire: "Send to Agent", measure: "Price vs a set price", level: "Stock", looked: true, outcome: "note", orders: [], ...over,
});
const look = (runId: string, over: Partial<LookFact> = {}): LookFact => ({
  runId, date: "2026-12-01", thesisId: "t1", ticker: "CEG", analystId: "a1", analyst: "Compounder", by: "Morning run", kind: "Review",
  situations: ["review"], outcome: "note", runEnd: "Completed", orders: [], ...over,
});
const proposal = (id: string, end: string, over: Partial<ProposalFact> = {}): ProposalFact => ({
  id, date: "2026-12-01", thesisId: "t1", ticker: "CEG", analystId: "a1", analyst: "Compounder", kind: "Sell", end, proposed: true, from: "Trigger", ...over,
});
const mapOf = (ps: ProposalFact[]) => new Map(ps.map((p) => [p.id, p]));

describe("groups", () => {
  it("counts a row with several keys under each, the biggest group first", () => {
    const looks = [look("m1", { situations: ["review", "floor to fix"] }), look("m2", { situations: ["review"] }), look("m3", { situations: [] })];
    expect(groupBy(looks, (l) => l.situations).map((g) => [g.key, g.rows.length])).toEqual([["review", 2], ["floor to fix", 1]]);
    expect(tally(looks, (l) => l.situations)).toEqual({ review: 2, "floor to fix": 1 });
    expect(tally(looks, (l) => l.outcome)).toEqual({ note: 3 });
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

  it("totals a chart's groups for its legend, in the chart's order, the rest as Other", () => {
    const fires = [fire("f1", { action: "Review" }), fire("f2", { action: "Review" }), fire("f3", { action: "Sell" }), fire("f4", { action: "Buy", date: "2026-12-03" }), fire("f5", { action: "Add", date: "2026-12-03" })];
    const s = overTime(fires, (f) => f.action, { by: "day", since: "2026-12-01", until: "2026-12-03", top: 2 });
    expect(legendOf(fires, (f) => f.action, s.keys)).toEqual([{ key: "Review", total: 2 }, { key: "Add", total: 1 }, { key: OTHER, total: 2 }]);
    const runs = [{ date: "2026-12-04", type: "Morning", tokens: 100 }, { date: "2026-12-04", type: "Morning", tokens: 50 }, { date: "2026-12-05", type: "Discovery", tokens: 40 }];
    expect(legendOf(runs, (r) => r.type, ["Morning", "Discovery"], (rs) => rs.reduce((n, r) => n + r.tokens, 0))).toEqual([{ key: "Morning", total: 150 }, { key: "Discovery", total: 40 }]);
    // A row in two groups past the named ones is one row of Other, as in the chart.
    const looks = [{ date: "2026-12-04", in: ["a", "b", "c"] }, { date: "2026-12-04", in: ["a"] }];
    expect(legendOf(looks, (l) => l.in, ["a", OTHER])).toEqual([{ key: "a", total: 2 }, { key: OTHER, total: 1 }]);
  });

  it("counts a run of trading days across a weekend and a holiday", () => {
    expect(longestStreak(["2026-11-13", "2026-11-16", "2026-11-17"])).toBe(3);
    expect(longestStreak(["2026-11-25", "2026-11-27"])).toBe(2); // Thanksgiving between
    expect(longestStreak(["2026-11-10", "2026-11-12"])).toBe(1);
  });
});

describe("fires and what they led to", () => {
  const proposals = [proposal("o1", "Filled"), proposal("o2", "Expired"), proposal("o3", "Sent"), proposal("o4", "Declined"), proposal("o5", "Waiting"), proposal("o6", "Withdrawn")];
  const fires = [
    fire("f1", { orders: ["o1"] }), fire("f2", { orders: ["o1"], trigger: "t1|s2" }), // two triggers, one run, one proposal
    fire("f3", { orders: ["o2", "o3"] }), fire("f4", { orders: ["o4"] }), fire("f5", { orders: ["o5", "o6"] }),
    fire("f6", { looked: false, outcome: "nothing" }), fire("f7", { orders: ["gone"] }),
  ];

  it("counts a proposal two fires share once, and one the owner approved whether or not it has filled", () => {
    expect(funnelOf(fires, mapOf(proposals))).toEqual({ fires: 7, looked: 6, proposals: 6, approved: 2, filled: 1, expired: 1, declined: 1, withdrawn: 1, waiting: 1 });
    expect(funnelOf([], mapOf(proposals))).toEqual({ fires: 0, looked: 0, proposals: 0, approved: 0, filled: 0, expired: 0, declined: 0, withdrawn: 0, waiting: 0 });
  });

  it("gives each trigger its fires, its days, its run of days in a row and its proposals, most days first", () => {
    const again = [
      fire("a1", { date: "2026-11-30", orders: ["o2"] }), fire("a2", { date: "2026-12-01", onFire: "Flag for Review" }), fire("a3", { date: "2026-12-02", orders: ["o1"] }),
      fire("a4", { date: "2026-12-02" }), fire("b1", { trigger: "t2|s9", thesisId: "t2", ticker: "MU", sentence: "Review 60 days after the buy", action: "Review" }),
    ];
    const rows = byTrigger(again, mapOf(proposals));
    expect(rows.map((r) => [r.ticker, r.fires, r.days, r.streak, r.proposals, r.filled, r.expired, r.onFire])).toEqual([
      ["CEG", 4, 3, 3, 2, 1, 1, "Send to Agent"], ["MU", 1, 1, 1, 0, 0, 0, "Send to Agent"],
    ]);
  });

  it("gives each stock its fires, looks and proposals, the busiest first", () => {
    const mu = { thesisId: "t2", ticker: "MU" };
    const rows = byStock([fire("f1"), fire("f2", mu), fire("f3", mu)], [look("m1", mu), look("m2", mu)], [proposal("o1", "Filled", mu), proposal("o2", "Expired", mu), proposal("o3", "Waiting")]);
    expect(rows).toEqual([
      { thesisId: "t2", ticker: "MU", analyst: "Compounder", fires: 2, looks: 2, proposals: 2, filled: 1, expired: 1, waiting: 0 },
      { thesisId: "t1", ticker: "CEG", analyst: "Compounder", fires: 1, looks: 0, proposals: 1, filled: 0, expired: 0, waiting: 1 },
    ]);
  });

  it("pairs two different rules that fired on one stock the same day", () => {
    const review = { action: "Review", measure: "Move from yesterday's close", level: "Account", trigger: "t1|acct" };
    const rows = sameDayPairs([
      fire("f1"), fire("f2", review), fire("f3", { ...review, date: "2026-12-02" }), // alone on the 2nd: no pair
      fire("f4", { thesisId: "t2", ticker: "MU" }), fire("f5", { thesisId: "t2", ticker: "MU", ...review }),
      fire("f6", { thesisId: "t3", ticker: "IOT" }), fire("f7", { thesisId: "t3", ticker: "IOT", trigger: "t3|s2" }), // the same rule twice: no pair
    ]);
    expect(rows).toEqual([{ a: "Account: Review, move from yesterday's close", b: "Stock: Sell, price vs a set price", stockDays: 2, tickers: ["CEG", "MU"] }]);
  });

  it("lists the stocks a morning run listed and wrote nothing on, with how those runs ended", () => {
    const rows = unanswered([
      look("m1", { outcome: "nothing", runEnd: "Hit its step limit", date: "2026-12-01" }), look("m2", { outcome: "nothing", date: "2026-12-02", situations: ["review", "possible sell"] }),
      look("m3", { outcome: "note" }), look("r1", { by: "Trigger run", outcome: "nothing" }), look("m4", { outcome: "nothing", thesisId: "t2", ticker: "MU" }),
    ]);
    expect(rows).toEqual([
      { thesisId: "t1", ticker: "CEG", analyst: "Compounder", mornings: 2, last: "2026-12-02", situations: ["review", "possible sell"], ends: { "Hit its step limit": 1, Completed: 1 } },
      { thesisId: "t2", ticker: "MU", analyst: "Compounder", mornings: 1, last: "2026-12-01", situations: ["review"], ends: { Completed: 1 } },
    ]);
  });
});

describe("runs", () => {
  const run = (over: Partial<RunFact> = {}): RunFact => ({
    id: "r", date: "2026-12-01", type: "Morning", analystId: "a1", analyst: "Compounder", action: null, end: "Completed", failed: false, note: null,
    seconds: 60, steps: 10, stepLimit: 65, tokens: 1000, inputTokens: 900, cachedTokens: 450, outputTokens: 100, model: "gpt-5.4", stepTokens: [], ...over,
  });

  it("reads the value a share of the list is at or under", () => {
    expect(percentile([], 0.5)).toBeNull();
    expect(percentile([30, 10, 20, 40], 0.5)).toBe(20);
    expect(percentile([30, 10, 20, 40], 0.95)).toBe(40);
    expect(percentile([7], 0.95)).toBe(7);
  });

  it("gives the share completed of the runs that ended, and leaves an open run out of it", () => {
    const s = runStats([
      run(), run({ seconds: 120 }), run({ seconds: 300, steps: 65 }),
      run({ end: "Hit its step limit", failed: true, seconds: 200, steps: 15, stepLimit: 15, type: "Trigger" }),
      run({ end: "Running", seconds: null, steps: null, tokens: null, inputTokens: null, cachedTokens: null }),
      run({ type: "Market Reviewer", steps: 1, stepLimit: 1, seconds: 40, cachedTokens: 0 }), // one step by design: not "at its limit"
    ]);
    expect(s).toEqual({
      runs: 6, completed: 4, failed: 1, open: 1, completedPct: 80, typicalSeconds: 120, slowSeconds: 300, avgSteps: 20.2, atStepLimit: 2,
      tokens: 5000, avgTokens: 1000, cachedPct: 40,
    });
  });

  it("has no share or times for no runs", () => {
    expect(runStats([])).toMatchObject({ runs: 0, completedPct: null, typicalSeconds: null, avgSteps: null, avgTokens: null, cachedPct: null, tokens: 0 });
  });
});

describe("closed trades", () => {
  const trade = (symbol: string, gainPct: number, over: Partial<TradeFact> = {}): TradeFact => ({
    id: symbol, symbol, thesisId: null, analystId: "a1", analyst: "Compounder", playbook: "Breakout", closedOn: "2026-10-20", endedBy: "Stop", sector: "Utilities", industry: "Electric Utilities",
    gainPct, bestPct: null, giveBackPts: null, r: null, days: 19, realizedPnl: gainPct * 10, outcome: gainPct > 0 ? "WIN" : "LOSS", ...over,
  });
  // +20% (gave back 5 points), −8% after +10% (a round trip), −2% at −0.5R, and +8% the broker did not price.
  const trades = [
    trade("CEG", 20, { bestPct: 25, giveBackPts: 5, endedBy: "Target" }),
    trade("MU", -8, { bestPct: 10, giveBackPts: 18, closedOn: "2026-10-21" }),
    trade("IOT", -2, { bestPct: 2, giveBackPts: 4, r: -0.5, realizedPnl: -10, closedOn: "2026-10-21" }),
    trade("NVDA", 8, { realizedPnl: null, closedOn: "2026-10-22", days: 3 }),
  ];

  it("splits wins from losses on the position's outcome, and prices one trade in dollars and in R", () => {
    expect(tradeStats(trades)).toEqual({
      trades: 4, wins: 2, losses: 2, winRatePct: 50, avgWinPct: 14, avgLossPct: -5, avgGainPct: 4.5,
      // Three priced trades made 200 − 80 − 10; one has a floor to measure R against.
      expectancy: 36.67, avgR: -0.5, rTrades: 1, profitFactor: 2.22, realizedPnl: 110, pricedTrades: 3,
      avgHoldDays: 15, avgGiveBackPts: 9, roundTrips: 1,
    });
  });

  it("a breakeven is neither a win nor a loss; a trimmed position that closed below its cost and won is a win", () => {
    expect(tradeStats([trade("FLAT", -0.5, { outcome: "BREAKEVEN" }), trade("TRIM", -5, { outcome: "WIN" })])).toMatchObject({ trades: 2, wins: 1, losses: 0, winRatePct: 50 });
  });

  it("has no profit factor with no losing dollars, and no figures for no trades", () => {
    expect(tradeStats([trades[0]]).profitFactor).toBeNull();
    expect(tradeStats([])).toMatchObject({ trades: 0, winRatePct: 0, avgWinPct: null, expectancy: null, avgR: null, realizedPnl: 0, avgHoldDays: 0 });
  });

  it("adds realized dollars up by the day they closed, leaving out a trade the broker did not price", () => {
    expect(pnlCurve(trades)).toEqual([{ date: "2026-10-20", realized: 200, cumulative: 200 }, { date: "2026-10-21", realized: -90, cumulative: 110 }]);
  });

  it("puts each result in its band, from the band's low end up to its high end", () => {
    const bands = resultBands([...trades, trade("FLAT", 0)]);
    expect(bands.filter((b) => b.n).map((b) => [b.label, b.n, b.winning])).toEqual([
      ["−10 to −5%", 1, false], ["−5 to 0%", 1, false], ["0 to 5%", 1, true], ["5 to 10%", 1, true], ["Above 20%", 1, true],
    ]);
    expect(bands.reduce((n, b) => n + b.n, 0)).toBe(5);
  });

  it("counts a date range back from the day the rows were loaded", () => {
    expect(daysBefore("2026-12-04", 30)).toBe("2026-11-04");
    expect(daysBefore("2026-03-10", 90)).toBe("2025-12-10");
    const since = daysBefore("2026-10-22", 1);
    expect(trades.filter((t) => t.closedOn >= since).map((t) => t.symbol)).toEqual(["MU", "IOT", "NVDA"]);
  });

  it("groups the same trades by anything a row carries", () => {
    expect(groupBy(trades, (t) => t.endedBy).map((g) => [g.key, tradeStats(g.rows).trades, tradeStats(g.rows).winRatePct])).toEqual([["Stop", 3, 33], ["Target", 1, 100]]);
    expect(groupBy(trades, (t) => t.closedOn.slice(0, 7)).map((g) => g.key)).toEqual(["2026-10"]);
  });
});
