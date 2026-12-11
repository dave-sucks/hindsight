import { groupsOf, sortStockRows, sortStockRowsBy, stockCell, stockLines, stockTableLines, stockTableNote, tableOf, HELD_COLUMNS, MARKET_COLUMNS, WATCH_COLUMNS, type StockTableRow } from "./stock-table";
import { minutesIntoSession, sessionProgress } from "@/lib/market-hours";
import { openPositionWords } from "./position-line";

const row = (over: Partial<StockTableRow>): StockTableRow => ({
  ticker: "AAA", status: "watch", analyst: null, situations: [], playbook: null, price: 10.5, dayPct: 0, volume: 1, move5dPct: null,
  vsSpy1M: null, vsSpy3M: null, vs50dPct: null, offHighPct: null, buy: null, sinceWatchPct: null, watchDays: null,
  sinceBuyPct: null, floor: null, outlook: null, conviction: null, nextReport: null, reportDays: null, waiting: null, ...over,
});

// MU on Dec 2: 31 shares at $688.79, the price $741.83, 21.4% of the account, bought Oct 15, its high since $990.43.
const MU_POSITION = openPositionWords(
  { quantity: 31, avgCost: 688.79, openedAt: new Date("2026-10-15T14:00:00Z"), peakPrice: 990.43 },
  { price: 741.83, equity: 107_461, now: new Date("2026-12-02T15:07:00Z") },
);

describe("the stock table", () => {
  it("says a holding's position in the one-stock read's words", () => {
    expect(MU_POSITION).toBe("31 sh at $688.79 → $741.83 (+7.7%), worth $22,997 (+$1,644), 21.4% of the account; bought Oct 15, 48 days ago; high since we bought $990.43, now 25.1% under it");
  });

  // The Nov 19 close on the live account: LUXE fell 10.1% on 2.4x volume and its line on the Nov 20 morning list showed only its price.
  const luxe = row({ ticker: "LUXE", price: 10.55, dayPct: -10.1, volume: 2.4, move5dPct: -0.5, outlook: "BULLISH", conviction: "MEDIUM", buy: "none" });
  const panw = row({ ticker: "PANW", status: "held", price: 361.73, dayPct: 6.4, volume: 2.8, sinceBuyPct: 1.2, conviction: "MEDIUM" });
  const iot = row({ ticker: "IOT", status: "held", price: 38.4, dayPct: -3.7, volume: 0.9, sinceBuyPct: -10.1, position: "300 sh at $42.71 → $38.40 (-10.1%), worth $11,520 (-$1,293)", outlook: "not rated", conviction: "LOW", waiting: "sell 300" });
  const srrk = row({ ticker: "SRRK", price: 50.37, dayPct: 4.9, volume: 1.5 });

  // ER-150, PR 4: what a tool's reply gives the stock it acted on, the row in the words of its cells.
  it("writes each stock as one line: its group, then each cell after its column's name, the empty ones left out", () => {
    const [line, more] = stockLines({ asOf: null, rows: [iot] });
    expect(more).toBeUndefined();
    expect(line.startsWith("IOT (held) · ")).toBe(true);
    // The same words as its cells in the table.
    expect(line).toContain("Price $38.40 · Day -3.7% · Volume 0.9x");
    expect(line).toContain("Position 300 sh at $42.71 → $38.40 (-10.1%), worth $11,520 (-$1,293)");
    expect(line).toContain("Waiting for you sell 300");
    // An empty cell is left out, never a dash.
    expect(line).not.toContain("—");
    expect(stockLines({ asOf: null, rows: [luxe, iot] }).map((l) => l.split(" · ")[0])).toEqual(["IOT (held)", "LUXE (watching)"]);
  });

  it("lists held stocks first, each group by the day's move, biggest rise first", () => {
    expect(sortStockRows([luxe, iot, srrk, panw]).map((r) => r.ticker)).toEqual(["PANW", "IOT", "SRRK", "LUXE"]);
  });

  // Dec 2 on the live account, the Secular Compounder's book: MU was 21.4% of the account with its price 7.7% under its $804 floor,
  // and NDAQ's only buy was 8.8% under the price. One header for every stock said neither (expert review 2.1 / 2.2).
  it("draws two groups, Held then Watching, the market columns then each group's own, and no Status column", () => {
    const mu = row({
      ticker: "MU", status: "held", playbook: "COMPOUNDER_ACCUMULATION", price: 741.83, dayPct: 1.4, volume: 2.5, vsSpy1M: -15.1, vsSpy3M: -20.3, vs50dPct: -15.3,
      position: MU_POSITION, sinceBuyPct: 7.7, floor: "$804.00 · price 7.7% under it", outlook: "NEUTRAL", conviction: "LOW",
      nextReport: "2026-12-17", reportDays: 15, waiting: "sell 31",
    });
    const ndaq = row({
      ticker: "NDAQ", playbook: "MA_PULLBACK", price: 112.79, dayPct: 0.8, volume: 1.1, move5dPct: 2.1, vsSpy1M: 7, vsSpy3M: 17.1, vs21dPct: 3.2, vs50dPct: 11.9, offHighPct: 0.9,
      buy: "$102.86 · -8.8%", sinceWatchPct: 24.6, watchDays: 65, outlook: "BULLISH", conviction: "HIGH",
    });
    const lines = stockTableLines({ asOf: "2026-12-02T15:07:00.000Z", rows: sortStockRows([ndaq, mu]) });
    expect(lines[1]).toBe("Held (1)");
    expect(lines[2]).toBe("Stock | Situation | Playbook | Industry | Price | Day | Volume | 5-day | vs S&P, 1-month | vs S&P, 3-month | vs 21-day | vs 50-day | Off 52w high | Mkt cap | Next report | Position | Floor | Outlook | Conviction | Waiting for you");
    expect(lines[3]).toBe(`MU | — | Compounder accumulation | not classified | $741.83 | +1.4% | 2.5x | — | -15.1% | -20.3% | — | -15.3% | — | — | Dec 17 · 15d | ${MU_POSITION} | $804.00 · price 7.7% under it | neutral | low | sell 31`);
    expect(lines[4]).toBe("Watching (1)");
    expect(lines[5]).toBe("Stock | Situation | Playbook | Industry | Price | Day | Volume | 5-day | vs S&P, 1-month | vs S&P, 3-month | vs 21-day | vs 50-day | Off 52w high | Mkt cap | Next report | Buy | Since watch | Outlook | Conviction | Waiting for you");
    expect(lines[6]).toBe("NDAQ | — | Pullback to a rising moving average | not classified | $112.79 | +0.8% | 1.1x | +2.1% | +7.0% | +17.1% | +3.2% | +11.9% | +0.9% | — | — | $102.86 · -8.8% | +24.6% · 65d | bullish | high | —");
    for (const g of groupsOf({ asOf: null, rows: [ndaq, mu] })) for (const r of g.rows) expect(g.columns.map((c) => stockCell(r, c))).toHaveLength(g.columns.length);

    // The run page draws the same group in its one table: the agent's labels and words, the stock first, the numbers before the names.
    const held = tableOf(groupsOf({ asOf: null, rows: [mu] })[0]);
    expect(held.columns).toEqual([
      "Price", "Day", "Volume", "5-day", "vs S&P, 1-month", "vs S&P, 3-month", "vs 21-day", "vs 50-day", "Off 52w high", "Mkt cap", "Next report",
      "Position", "Floor", "Outlook", "Conviction", "Waiting for you", "Situation", "Playbook", "Industry",
    ]);
    expect(held.rows[0].ticker).toBe("MU");
    const agent = lines[3].split(" | ").slice(1); // Situation, Playbook, Industry, then the numbers
    expect(held.rows[0].cells.map((c) => (typeof c === "string" ? c : c.text))).toEqual([...agent.slice(3), ...agent.slice(0, 3)]);
    // A move is coloured by its sign.
    const cell = (label: string) => held.rows[0].cells[held.columns.indexOf(label)];
    expect(cell("Day")).toEqual({ text: "+1.4%", tone: "pos" });
    expect(cell("vs 50-day")).toEqual({ text: "-15.3%", tone: "neg" });
    // A holding's position is one cell, in the words the one-stock read says it.
    expect(cell("Position")).toBe(MU_POSITION);
    expect(cell("Floor")).toBe("$804.00 · price 7.7% under it");
    expect(cell("Playbook")).toBe("Compounder accumulation");
    expect(held.align).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("puts a promoted stock in Watching, says a missing playbook as none, and leaves out a group with no stock", () => {
    const groups = groupsOf({ asOf: null, rows: [row({ status: "promoted" })] });
    expect(groups.map((g) => g.label)).toEqual(["Watching"]);
    expect(stockCell(groups[0].rows[0], groups[0].columns.find((c) => c.key === "playbook")!)).toBe("none");
  });

  it("names the analyst only on a read of more than one analyst's stocks, and a situation by its name", () => {
    const table = { asOf: null, rows: [row({ analyst: "PEAD Specialist", situations: ["a report", "a filing"] })] };
    // Every column but Since close, which is there only while the market is shut (ER-138).
    expect(groupsOf(table)[0].columns).toEqual(WATCH_COLUMNS.filter((c) => c.key !== "sinceClosePct"));
    expect(stockTableLines(table)[3]).toContain("AAA | PEAD Specialist | a report, a filing | none | not classified | $10.50");
    expect(groupsOf({ asOf: null, rows: [luxe] })[0].columns.some((c) => c.key === "analyst")).toBe(false);
    // Held and watching share the market columns (ER-150): a holding has the 5-day, the 20-day and the 52-week high too.
    for (const c of MARKET_COLUMNS) {
      expect(HELD_COLUMNS).toContain(c);
      expect(WATCH_COLUMNS).toContain(c);
    }
  });

  it("says a number it doesn't have as a dash, never a zero", () => {
    const day = WATCH_COLUMNS.find((c) => c.key === "dayPct")!;
    expect(stockCell(row({ dayPct: null }), day)).toBe("—");
    expect(stockCell(row({ dayPct: 0 }), day)).toBe("+0.0%");
    const report = WATCH_COLUMNS.find((c) => c.key === "nextReport")!;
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
    expect(stockTableLines({ asOf: at10, rows: prax(0.08) })[3]).toContain("| +3.0% | 0.1x |");
  });

  // Dec 7 on the live account: MU fell 5.9% before the open on a broker's downgrade, on 1.5M shares, and its line said nothing (gap g-reviewer-premarket).
  // The move since the close is the table's, for every reader, while the market is shut (Hindsight Issues ER-138).
  it("has a Since close column only while the market is shut, the move and the shares since, said once in the note", () => {
    const mu = row({ ticker: "MU", status: "held", price: 741.83, dayPct: 1.4, sinceClosePct: -5.9, sinceCloseShares: 1_520_000 });
    const ndaq = row({ ticker: "NDAQ", price: 112.79, dayPct: 0.8, sinceClosePct: 0.02, sinceCloseShares: 850 });
    const asOf = "2026-12-04T21:00:00.000Z";
    const lines = stockTableLines({ asOf, rows: [mu, ndaq] });
    expect(lines.find((l) => l.startsWith("Stock |"))).toContain("| Day | Since close | Volume |");
    expect(lines.find((l) => l.startsWith("MU |"))).toContain("| +1.4% | -5.9% · 1.5M shares |");
    expect(lines.find((l) => l.startsWith("NDAQ |"))).toContain("| 0.0% · 850 shares |");
    expect(lines[0]).toContain("Since close: how the stock has traded since that close");
    const open = stockTableLines({ asOf, rows: [row({ ticker: "MU", status: "held" })] });
    expect(open.join("\n")).not.toContain("Since close");
  });

  it("draws a table of stocks as one group: the stock, our status, the market columns, then the columns it was screened on", () => {
    const acme = row({ ticker: "ACME", status: "", price: 41.2, dayPct: 3.1, volume: 2.2, move5dPct: 6.4, vsSpy1M: 9.5, vsSpy3M: 21, vs21dPct: 7.7, vs50dPct: 14.2, offHighPct: -2.4, marketCap: 8.4e9, nextReport: "2026-12-17", reportDays: 7, extra: ["92"] });
    const beta = row({ ticker: "BETA", status: "watching", price: 12, dayPct: -0.4, volume: null, marketCap: 950e6, extra: ["88"] });
    const lines = stockTableLines({ of: "stocks", asOf: null, closeOf: "2026-12-09", extraColumns: [{ key: "strength_rank", label: "Strength rank" }], rows: [acme, beta] });
    expect(lines[0]).toBe("Prices as of the Dec 9 close; Day and Volume are that session's, Volume against its 20-day normal.");
    expect(lines[1]).toBe("Stocks (2)");
    expect(lines[2]).toBe("Stock | Ours | Industry | Price | Day | Volume | 5-day | vs S&P, 1-month | vs S&P, 3-month | vs 21-day | vs 50-day | Off 52w high | Mkt cap | Next report | strength_rank");
    expect(lines[3]).toBe("ACME | — | not classified | $41.20 | +3.1% | 2.2x | +6.4% | +9.5% | +21.0% | +7.7% | +14.2% | -2.4% | $8.4B | Dec 17 · 7d | 92");
    expect(lines[4]).toBe("BETA | watching | not classified | $12.00 | -0.4% | — | — | — | — | — | — | — | $950M | — | 88");
    expect(stockTableNote({ of: "stocks", asOf: "2026-12-10T16:02:00.000Z", closeOf: "2026-12-09", rows: [] })).toBe("Prices as of Thu, Dec 10, 11:02 AM ET, 92 minutes into the 390-minute session; Day and Volume are so far today, Volume against the normal volume by this time of day.");
  });
});

describe("sortStockRowsBy", () => {
  it("orders each group by the move asked for, Held before Watching, a stock without it last", () => {
    const rows = [
      row({ ticker: "AAA", status: "watching", dayPct: 1, sinceWatchPct: 30 }),
      row({ ticker: "BBB", status: "watching", dayPct: 4, sinceWatchPct: -5 }),
      row({ ticker: "CCC", status: "watching", dayPct: -2 }),
      row({ ticker: "MU", status: "held", dayPct: -1, sinceBuyPct: 7.7 }),
    ];
    expect(sortStockRowsBy(rows, "since_watch", "desc").map((r) => r.ticker)).toEqual(["MU", "AAA", "BBB", "CCC"]);
    expect(sortStockRowsBy(rows, "day", "asc").map((r) => r.ticker)).toEqual(["MU", "CCC", "AAA", "BBB"]);
    expect(sortStockRowsBy(rows, "day", "desc").map((r) => r.ticker)).toEqual(["MU", "BBB", "AAA", "CCC"]);
  });
});
