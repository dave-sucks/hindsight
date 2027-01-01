import { groupsOf, sinceCell, sortStockRowsBy, stockCell, stockLines, stockTableLines, stockTableNote, tableOf, MARKET_COLUMNS, THESIS_COLUMNS, type StockTableRow } from "./stock-table";
import { minutesIntoSession, sessionProgress } from "@/lib/market-hours";
import { openPositionCells, openPositionWords } from "./position-line";

const row = (over: Partial<StockTableRow>): StockTableRow => ({
  ticker: "AAA", status: "watch", analyst: null, situations: [], playbook: null, price: 10.5, dayPct: 0, volume: 1, move5dPct: null,
  vsSpy1M: null, vsSpy3M: null, vs50dPct: null, offHighPct: null, outlook: null, conviction: null, nextReport: null, reportDays: null, waiting: null, ...over,
});

// MU on Dec 2 at its price and weight then, with made-up share and account figures (the repo is public).
const MU_HELD = { quantity: 16, avgCost: 688.79, openedAt: new Date("2026-10-15T14:00:00Z"), peakPrice: 990.43 };
const MU_AT = { price: 741.83, equity: 55_500, now: new Date("2026-12-02T15:07:00Z") };
const MU_POSITION = openPositionWords(MU_HELD, MU_AT);
const MU_CELLS = openPositionCells(MU_HELD, MU_AT);

/** A line's cell under a column's name. */
const cellOf = (lines: string[], ticker: string, label: string) => {
  const head = lines.find((l) => l.startsWith("Stock |"))!.split(" | ");
  return lines.find((l) => l.startsWith(`${ticker} |`))!.split(" | ")[head.indexOf(label)];
};

describe("the stock table", () => {
  it("says a holding's position in the one-stock read's words, and as the table's cells one fact each", () => {
    expect(MU_POSITION).toBe("16 sh at $688.79 → $741.83 (+7.7%), worth $11,869 (+$849), 21.4% of the account; bought Oct 15, 48 days ago; high since we bought $990.43, now 25.1% under it");
    // The shares, the cost and the gain are their own cells; the day we bought is the table's Since.
    expect(MU_CELLS).toEqual({ shares: "16", cost: 688.79, gainPct: expect.closeTo(7.7, 1), position: "worth $11,869 (+$849), 21.4% of the account; high since we bought $990.43, now 25.1% under it" });
    expect(openPositionCells({ ...MU_HELD, direction: "SHORT" }, MU_AT).shares).toBe("16 short");
  });

  // The Nov 19 close on the live account: LUXE fell 10.1% on 2.4x volume and its line on the Nov 20 morning list showed only its price.
  const luxe = row({ ticker: "LUXE", price: 10.55, dayPct: -10.1, volume: 2.4, move5dPct: -0.5, outlook: "BULLISH", conviction: "MEDIUM" });
  const panw = row({ ticker: "PANW", status: "held", price: 361.73, dayPct: 6.4, volume: 2.8, conviction: "MEDIUM" });
  const iot = row({ ticker: "IOT", status: "held", price: 38.4, dayPct: -3.7, volume: 0.9, position: "300 sh at $42.71 → $38.40 (-10.1%), worth $11,520 (-$1,293)", outlook: "not rated", conviction: "LOW", waiting: "sell 300" });
  const srrk = row({ ticker: "SRRK", price: 50.37, dayPct: 4.9, volume: 1.5 });

  // ER-150, PR 4: what a tool's reply gives the stock it acted on, the row in the words of its cells.
  it("writes each stock as one line: the stock, then each cell after its column's name, its status first, the empty ones left out", () => {
    const [line, more] = stockLines({ asOf: null, rows: [iot] });
    expect(more).toBeUndefined();
    expect(line.startsWith("IOT · Status held · ")).toBe(true);
    // The same words as its cells in the table.
    expect(line).toContain("Price $38.40 · Day -3.7% · Waiting for you sell 300 · Volume 0.9x");
    expect(line).toContain("Position 300 sh at $42.71 → $38.40 (-10.1%), worth $11,520 (-$1,293)");
    expect(line).toContain("Waiting for you sell 300");
    // An empty cell is left out, never a dash.
    expect(line).not.toContain("—");
    // In the order given (sortStockRowsBy orders them), each with its status.
    expect(stockLines({ asOf: null, rows: [luxe, iot] }).map((l) => l.split(" · ").slice(0, 2).join(" · "))).toEqual(["LUXE · Status watch", "IOT · Status held"]);
  });

  it("lists held stocks first, then the rest, each by the day's move, biggest rise first", () => {
    expect(sortStockRowsBy([luxe, iot, srrk, panw], "day", "desc").map((r) => r.ticker)).toEqual(["PANW", "IOT", "SRRK", "LUXE"]);
  });

  // Dec 2 on the live account, the Secular Compounder's book: MU was 21.4% of the account with its price 7.7% under its $804 floor,
  // and NDAQ's only buy was 8.8% under the price. One row per thesis, the same columns whatever its status (positions design, PR 7):
  // Status a column, one fact per column, in a set order: the price and the day, Since (its day, the move since and the S&P), the
  // position's shares, cost and gain, Triggers, Situation and Waiting for you, then the market columns, the rest of the position and the names.
  it("draws one row per thesis with Status a column, holdings first, the columns in a set order", () => {
    const mu = row({
      ticker: "MU", status: "held", playbook: "COMPOUNDER_ACCUMULATION", price: 741.83, dayPct: 1.4, volume: 2.5, vsSpy1M: -15.1, vsSpy3M: -20.3, vs50dPct: -15.3,
      ...MU_CELLS, since: { from: "bought", on: "2026-10-15T14:00:00.000Z", price: 688.79, pct: 7.7, days: 48, spPct: 1.9 },
      triggers: ["Sell if below $804 on the close (met now, the price 7.7% under it)"], outlook: "NEUTRAL", conviction: "LOW",
      nextReport: "2026-12-17", reportDays: 15, waiting: "sell 16",
    });
    const ndaq = row({
      ticker: "NDAQ", playbook: "MA_PULLBACK", price: 112.79, dayPct: 0.8, volume: 1.1, move5dPct: 2.1, vsSpy1M: 7, vsSpy3M: 17.1, vs21dPct: 3.2, vs50dPct: 11.9, vs200dPct: 8, offHighPct: 0.9,
      lastLegPct: 28.9, offHigh20Pct: -2, high20Sessions: 15, dailyRangePct: 1.9, base: { pivot: 117.92, lengthBars: 37, depthPct: 13, lastContractionPct: 6.4 },
      since: { from: "watch", on: "2026-09-28T14:00:00.000Z", price: 90.52, pct: 24.6, days: 65, spPct: 3.1 }, triggers: ["Buy if below $102.86 (8.8% under the price)"],
      outlook: "BULLISH", opinionWritten: "2026-11-25", opinionDays: 7, conviction: "HIGH",
    });
    const lines = stockTableLines({ asOf: "2026-12-02T15:07:00.000Z", rows: sortStockRowsBy([ndaq, mu], "day", "desc") });
    expect(lines[1]).toBe("Theses (2)");
    expect(lines[2]).toBe("Stock | Status | Price | Day | Since | Move since | S&P same days | Shares | Cost | Gain | Triggers | Situation | Waiting for you | Volume | 5-day | vs S&P, 1-month | vs S&P, 3-month | vs 21-day | vs 50-day | vs 200-day | Off 52w high | Last leg, 3-month | Off 20-day high | Daily range | Base | Mkt cap | Next report | Position | Playbook | Industry | Outlook | Opinion written | Conviction");
    expect(lines[3]).toBe(`MU | held | $741.83 | +1.4% | Oct 15 | +7.7% | +1.9% | 16 | $688.79 | +7.7% | Sell if below $804 on the close (met now, the price 7.7% under it) | — | sell 16 | 2.5x | — | -15.1% | -20.3% | — | -15.3% | — | — | — | — | — | — | — | Dec 17 · 15d | ${MU_CELLS.position} | Compounder accumulation | not classified | neutral | — | low`);
    expect(lines[4]).toBe("NDAQ | watch | $112.79 | +0.8% | Sep 28 | +24.6% | +3.1% | — | — | — | Buy if below $102.86 (8.8% under the price) | — | — | 1.1x | +2.1% | +7.0% | +17.1% | +3.2% | +11.9% | +8.0% | +0.9% | +28.9% | -2.0% · 15 sessions ago | 1.9% | 37 sessions, 13.0% deep, last 10 6.4%, high $117.92 | — | — | — | Pullback to a rising moving average | not classified | bullish | Nov 25 · 7d ago | high");
    expect(lines).toHaveLength(5);
    for (const g of groupsOf({ asOf: null, rows: [ndaq, mu] })) for (const r of g.rows) expect(g.columns.map((c) => stockCell(r, c))).toHaveLength(g.columns.length);

    // The run page draws the same rows in its one table: the agent's labels and words, the stock first, the numbers before the names.
    const held = tableOf(groupsOf({ asOf: null, rows: [mu] })[0]);
    expect(held.columns).toEqual([
      "Status", "Price", "Day", "Since", "Move since", "S&P same days", "Shares", "Cost", "Gain", "Triggers", "Situation", "Waiting for you",
      "Volume", "5-day", "vs S&P, 1-month", "vs S&P, 3-month", "vs 21-day", "vs 50-day", "vs 200-day", "Off 52w high", "Last leg, 3-month", "Off 20-day high", "Daily range", "Base", "Mkt cap", "Next report", "Position", "Outlook", "Opinion written", "Conviction", "Playbook", "Industry",
    ]);
    expect(held.rows[0].ticker).toBe("MU");
    const agent = lines[3].split(" | ").slice(1); // the agent's order, Playbook and Industry before Outlook and Conviction
    expect(held.rows[0].cells.map((c) => (typeof c === "string" ? c : c.text))).toEqual([...agent.slice(0, 27), ...agent.slice(29), ...agent.slice(27, 29)]);
    // A move is coloured by its sign.
    const cell = (label: string) => held.rows[0].cells[held.columns.indexOf(label)];
    expect(cell("Day")).toEqual({ text: "+1.4%", tone: "pos" });
    expect(cell("vs 50-day")).toEqual({ text: "-15.3%", tone: "neg" });
    // A holding's shares, cost and gain are a cell each; the rest of its position is one cell; the floor is one of its triggers.
    expect(cell("Shares")).toBe("16");
    expect(cell("Cost")).toBe("$688.79");
    expect(cell("Gain")).toEqual({ text: "+7.7%", tone: "pos" });
    expect(cell("Position")).toBe(MU_CELLS.position);
    expect(cell("Triggers")).toBe("Sell if below $804 on the close (met now, the price 7.7% under it)");
    expect(cell("Playbook")).toBe("Compounder accumulation");
    expect(held.align).toEqual([1, 2, 4, 5, 6, 7, 8, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24]);
  });

  it("says the move since the status began against the S&P, and nothing when its start isn't known", () => {
    expect(sinceCell({ from: "bought", on: "2026-10-24T14:00:00.000Z", price: 640, pct: 15.9, days: 48, spPct: 2.1 })).toBe("+15.9% since first bought Oct 24 at $640.00, 48d (S&P +2.1%)");
    expect(sinceCell({ from: "watch", on: "2026-11-12T15:00:00.000Z", price: 190, pct: -4.2, days: 29, spPct: null })).toBe("-4.2% since the watch began Nov 12 at $190.00, 29d (S&P not priced)");
    expect(sinceCell(null)).toBeNull();
    expect(stockCell(row({}), THESIS_COLUMNS.find((c) => c.key === "since")!)).toBe("—");
    expect(stockCell(row({ triggers: [] }), THESIS_COLUMNS.find((c) => c.key === "triggers")!)).toBe("—");
  });

  it("says the day a status began in New York: a watch begun at 11:30 PM on Oct 24 began Oct 24, not the next day in UTC", () => {
    expect(sinceCell({ from: "watch", on: new Date("2026-10-24T23:30:00-04:00").toISOString(), price: 190, pct: null, days: 0, spPct: null })).toBe("since the watch began Oct 24 at $190.00, 0d (S&P not priced)");
  });

  it("writes each trigger in the Triggers cell as its own sentence: inside one, its lines are joined by semicolons", () => {
    const cell = stockCell(row({ triggers: ["Buy if above $120 (0.9% above the price)", "Review every 30 days", "Stop watching if below $100 (16.0% under the price)"] }), THESIS_COLUMNS.find((c) => c.key === "triggers")!);
    expect(cell).toBe("Buy if above $120 (0.9% above the price). Review every 30 days. Stop watching if below $100 (16.0% under the price)");
  });

  it("says a promoted stock's status and a missing playbook as none, and has no group with no stock", () => {
    const groups = groupsOf({ asOf: null, rows: [row({ status: "promoted" })] });
    expect(groups.map((g) => g.label)).toEqual(["Theses"]);
    expect(stockCell(groups[0].rows[0], groups[0].columns.find((c) => c.key === "status")!)).toBe("promoted");
    expect(stockCell(groups[0].rows[0], groups[0].columns.find((c) => c.key === "playbook")!)).toBe("none");
    expect(groupsOf({ asOf: null, rows: [] })).toEqual([]);
  });

  it("names the analyst only on a read of more than one analyst's stocks, and a situation by its name", () => {
    const table = { asOf: null, rows: [row({ analyst: "PEAD Specialist", situations: ["a report", "a filing"] })] };
    // Every column but Since close, which is there only while the market is shut (ER-138).
    expect(groupsOf(table)[0].columns).toEqual(THESIS_COLUMNS.filter((c) => c.key !== "sinceClosePct"));
    const lines = stockTableLines(table);
    expect(cellOf(lines, "AAA", "Analyst")).toBe("PEAD Specialist");
    expect(cellOf(lines, "AAA", "Situation")).toBe("a report, a filing");
    expect(lines[3]).toMatch(/^AAA \| watch \| \$10\.50 \| /);
    expect(groupsOf({ asOf: null, rows: [luxe] })[0].columns.some((c) => c.key === "analyst")).toBe(false);
    // Every thesis has the market columns (ER-150): a holding has the 5-day, the 20-day and the 52-week high too.
    for (const c of MARKET_COLUMNS) expect(THESIS_COLUMNS).toContain(c);
  });

  it("says a stock with no base as none, and one whose chart wasn't read as a dash", () => {
    const base = THESIS_COLUMNS.find((c) => c.key === "base")!;
    expect(stockCell(row({ base: null }), base)).toBe("none");
    expect(stockCell(row({}), base)).toBe("—");
    expect(stockCell(row({ offHigh20Pct: 0.4, high20Sessions: 1 }), THESIS_COLUMNS.find((c) => c.key === "offHigh20Pct")!)).toBe("+0.4% · 1 session ago");
  });

  it("says a number it doesn't have as a dash, never a zero", () => {
    const day = THESIS_COLUMNS.find((c) => c.key === "dayPct")!;
    expect(stockCell(row({ dayPct: null }), day)).toBe("—");
    expect(stockCell(row({ dayPct: 0 }), day)).toBe("+0.0%");
    const report = THESIS_COLUMNS.find((c) => c.key === "nextReport")!;
    expect(stockCell(row({}), report)).toBe("—");
  });
  // Mon 2026-11-23 on the live account: PRAX had traded 0.08x a full day's average by 10:00 and 0.70x by 3:25 (0.88x at the bell).
  // The 10:00 table printed "0.1x" under a note that called it the session's volume against its normal.
  it("says how far into the session its volume is, in the words get_stock_data uses, and only while the session is open", () => {
    const prax = (volume: number) => [row({ ticker: "PRAX", status: "held", price: 309.57, dayPct: 3.0, volume })];
    const at10 = "2026-11-23T15:00:00.000Z";
    const note10 = stockTableNote({ asOf: at10, rows: prax(0.08) });
    expect(note10).toContain("Prices as of Mon, Nov 23, 10:00 AM ET, 30 minutes into the 390-minute session; Day and Volume are so far today, Volume against the normal volume by this time of day.");
    expect(note10).toContain(minutesIntoSession(sessionProgress(new Date(at10))!));
    expect(stockTableNote({ asOf: "2026-11-23T20:25:00.000Z", rows: prax(0.7) })).toContain("355 minutes into the 390-minute session");
    expect(stockTableNote({ asOf: "2026-11-23T21:00:00.000Z", rows: prax(0.88) })).toContain("Prices as of Mon, Nov 23, 4:00 PM ET; Day and Volume are that session's, Volume against its 20-day normal.");
    const at10Lines = stockTableLines({ asOf: at10, rows: prax(0.08) });
    expect(cellOf(at10Lines, "PRAX", "Day")).toBe("+3.0%");
    expect(cellOf(at10Lines, "PRAX", "Volume")).toBe("0.1x");
  });

  // Dec 7 on the live account: MU fell 5.9% before the open on a broker's downgrade, on 1.5M shares, and its line said nothing (gap g-reviewer-premarket).
  // The move since the close is the table's, for every reader, while the market is shut (Hindsight Issues ER-138).
  it("has a Since close column only while the market is shut, the move and the shares since, said once in the note", () => {
    const mu = row({ ticker: "MU", status: "held", price: 741.83, dayPct: 1.4, sinceClosePct: -5.9, sinceCloseShares: 1_520_000 });
    const ndaq = row({ ticker: "NDAQ", price: 112.79, dayPct: 0.8, sinceClosePct: 0.02, sinceCloseShares: 850 });
    const asOf = "2026-12-04T21:00:00.000Z";
    const lines = stockTableLines({ asOf, rows: [mu, ndaq] });
    expect(lines.find((l) => l.startsWith("Stock |"))).toContain("| Waiting for you | Since close | Volume |");
    expect(cellOf(lines, "MU", "Since close")).toBe("-5.9% · 1.5M shares");
    expect(cellOf(lines, "NDAQ", "Since close")).toBe("0.0% · 850 shares");
    expect(lines[0]).toContain("Since close: how the stock has traded since that close");
    const open = stockTableLines({ asOf, rows: [row({ ticker: "MU", status: "held" })] });
    expect(open.join("\n")).not.toContain("Since close");
  });

  it("draws a table of stocks as one group: the stock, our status, the market columns, then the columns it was screened on", () => {
    const acme = row({ ticker: "ACME", status: "", price: 41.2, dayPct: 3.1, volume: 2.2, move5dPct: 6.4, vsSpy1M: 9.5, vsSpy3M: 21, vs21dPct: 7.7, vs50dPct: 14.2, offHighPct: -2.4, marketCap: 8.4e9, nextReport: "2026-12-17", reportDays: 7, extra: ["92"] });
    const beta = row({ ticker: "BETA", status: "watching", price: 12, dayPct: -0.4, volume: null, marketCap: 950e6, extra: ["88"] });
    const lines = stockTableLines({ of: "stocks", asOf: null, closeOf: "2026-12-09", extraColumns: [{ key: "strength_rank", label: "Strength rank" }], rows: [acme, beta] });
    expect(lines[0]).toBe("Prices as of the Dec 9 close; Day and Volume are that session's, Volume against its 20-day normal. Last leg: the price over its lowest low of the last 3 months. Base: a sideways stretch of 20 or more sessions inside a 15% range, how tight its last 10 sessions are, and its high.");
    expect(lines[1]).toBe("Stocks (2)");
    expect(lines[2]).toBe("Stock | Ours | Industry | Price | Day | Volume | 5-day | vs S&P, 1-month | vs S&P, 3-month | vs 21-day | vs 50-day | vs 200-day | Off 52w high | Last leg, 3-month | Off 20-day high | Daily range | Base | Mkt cap | Next report | strength_rank");
    expect(lines[3]).toBe("ACME | — | not classified | $41.20 | +3.1% | 2.2x | +6.4% | +9.5% | +21.0% | +7.7% | +14.2% | — | -2.4% | — | — | — | — | $8.4B | Dec 17 · 7d | 92");
    expect(lines[4]).toBe("BETA | watching | not classified | $12.00 | -0.4% | — | — | — | — | — | — | — | — | — | — | — | — | $950M | — | 88");
    expect(stockTableNote({ of: "stocks", asOf: "2026-12-10T16:02:00.000Z", closeOf: "2026-12-09", rows: [] })).toBe("Prices as of Thu, Dec 10, 11:02 AM ET, 92 minutes into the 390-minute session; Day and Volume are so far today, Volume against the normal volume by this time of day. Last leg: the price over its lowest low of the last 3 months. Base: a sideways stretch of 20 or more sessions inside a 15% range, how tight its last 10 sessions are, and its high.");
  });
});

describe("sortStockRowsBy", () => {
  it("orders the stocks we hold, then the rest, by the move asked for, a stock without it last", () => {
    const since = (from: "bought" | "watch", pct: number) => ({ from, on: "2026-11-02T15:00:00.000Z", price: 10, pct, days: 30, spPct: 1 });
    const rows = [
      row({ ticker: "AAA", status: "watch", dayPct: 1, since: since("watch", 30) }),
      row({ ticker: "BBB", status: "watch", dayPct: 4, since: since("watch", -5) }),
      row({ ticker: "CCC", status: "watch", dayPct: -2 }),
      row({ ticker: "MU", status: "held", dayPct: -1, since: since("bought", 7.7) }),
      row({ ticker: "NVDA", status: "held", dayPct: 2, since: since("bought", 20) }),
    ];
    expect(sortStockRowsBy(rows, "since", "desc").map((r) => r.ticker)).toEqual(["NVDA", "MU", "AAA", "BBB", "CCC"]);
    expect(sortStockRowsBy(rows, "since", "asc").map((r) => r.ticker)).toEqual(["MU", "NVDA", "BBB", "AAA", "CCC"]);
    expect(sortStockRowsBy(rows, "day", "asc").map((r) => r.ticker)).toEqual(["MU", "NVDA", "CCC", "AAA", "BBB"]);
    expect(sortStockRowsBy(rows, "day", "desc").map((r) => r.ticker)).toEqual(["NVDA", "MU", "BBB", "AAA", "CCC"]);
  });

  // ER-266: the Portfolio Manager compares the best-rated stocks, so they come side by side.
  it("orders by outlook, held and watched together, the newest opinion first within a step, not rated after them and the ended ones last", () => {
    const rows = [
      row({ ticker: "DROP", status: "dropped", outlook: "VERY_BULLISH", opinionWritten: "2026-12-23" }),
      row({ ticker: "NONE", status: "held", outlook: "not rated" }),
      row({ ticker: "BEAR", status: "held", outlook: "BEARISH", opinionWritten: "2026-12-23" }),
      row({ ticker: "OLD", status: "held", outlook: "BULLISH", opinionWritten: "2026-11-25" }),
      row({ ticker: "NEW", status: "watch", outlook: "BULLISH", opinionWritten: "2026-12-22" }),
      row({ ticker: "TOP", status: "watch", outlook: "VERY_BULLISH", opinionWritten: "2026-12-01" }),
    ];
    expect(sortStockRowsBy(rows, "outlook", "desc").map((r) => r.ticker)).toEqual(["TOP", "NEW", "OLD", "BEAR", "NONE", "DROP"]);
    expect(sortStockRowsBy(rows, "outlook", "asc").map((r) => r.ticker)).toEqual(["BEAR", "NEW", "OLD", "TOP", "NONE", "DROP"]);
  });

  it("says the order it was asked for in the note, and the day's move when none was", () => {
    const note = (sorted?: { by: "day" | "since" | "outlook"; order: "asc" | "desc" }) => stockTableNote({ asOf: null, rows: [], ...(sorted ? { sorted } : {}) });
    expect(note()).toContain("each sorted by the day's move, biggest rise first.");
    expect(note({ by: "day", order: "desc" })).toBe(note());
    expect(note({ by: "since", order: "asc" })).toContain("each sorted by the move since its status began, biggest fall first.");
    expect(note({ by: "outlook", order: "desc" })).toContain("by outlook, very bullish first, the ones we hold and the ones we watch (promoted: just moved from paper to live) together, the newest opinion first within a step");
  });
});
