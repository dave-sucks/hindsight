/**
 * format-data-block.test.ts — the writer must be given the chart, in dollars.
 *
 * The bug this pins (2026-09-02): `sma20` and `sma50` were pulled into the
 * data block and never printed — only the PERCENT distance to them was. A
 * writer asked to name an entry, a target and a stop, and to "cite the
 * level," had one dollar figure: today's price. It used it, every time. TOST
 * entry $35.15 against a $35.16 tape; ISRG $401.23 against $401.29.
 *
 * DAV-243 widened the fix from two averages to the whole chart: every level
 * a setup anchors to (200-day, ATR, swing low, base pivot, gap-day low,
 * relative strength) is printed with its dollar value.
 */

// The reports' line comes from their loader's module, which reads the database.
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { formatStockData, insiderDays } from "./format-data-block";
import { computePriceStructure, type DailyBar } from "@/lib/market-data/price-structure";

const DAY0 = Date.UTC(2025, 0, 1);
const dateAt = (i: number) => new Date(DAY0 + i * 86400_000).toISOString().slice(0, 10);

function barsFrom(closes: number[]): DailyBar[] {
  return closes.map((c, i) => ({
    date: dateAt(i),
    open: i === 0 ? c : closes[i - 1],
    high: c * 1.01,
    low: c * 0.99,
    close: c,
    volume: 1_000_000,
  }));
}

// A year of advance, then a 30-session sideways base, then a gap up.
const climb = Array.from({ length: 220 }, (_, i) => 20 * Math.pow(1.004, i));
const top = climb[climb.length - 1];
const base = Array.from({ length: 30 }, (_, i) => top * (i % 2 === 0 ? 1.03 : 0.97));
const bars = barsFrom([...climb, ...base]);
const last = bars.length - 1;
bars[last] = { ...bars[last], open: bars[last - 1].close * 1.05, high: bars[last - 1].close * 1.07, volume: 3_000_000 };
const spy = barsFrom(Array(bars.length).fill(400));
const chart = computePriceStructure({ bars, spyBars: spy, sectorBars: spy, sectorEtf: "XLK" })!;

function inputs(technicals: unknown) {
  return {
    ticker: "tost",
    pulledAt: new Date("2026-09-02T13:00:00.000Z"),
    stockData: {
      companyName: "Toast, Inc.",
      quote: { current: 35.16, changePercent: 0.4, week52Low: 24.5, week52High: 44.0 },
      technicals,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    financials: null,
    analystCoverage: null,
    insider: null,
    reports: null,
    returns: null,
    insiderCluster: null,
    catalystOnFile: undefined,
  };
}

describe("formatStockData — the chart, in dollars", () => {
  const out = formatStockData(inputs({ ...chart, volumeFeed: "sip" }));

  it("leaves the averages, RSI, the ATR, the ranges and the price to the stock's row and chart line (ER-150 item 3)", () => {
    expect(out).not.toContain("Moving averages");
    expect(out).not.toContain(`$${chart.sma.d200!.value.toFixed(2)}`);
    expect(out).not.toContain("ATR(14)");
    expect(out).not.toContain("RSI(14)");
    expect(out).not.toContain("Range —");
    expect(out).not.toContain("Current: ");
    expect(out).not.toContain("Market cap: ");
  });

  it("prints the swing points and the base pivot in dollars; the usual daily range is the stock's row's", () => {
    expect(out).not.toContain("average daily range");
    expect(out).toContain(`last swing low $${chart.swings.lastLow!.price.toFixed(2)}`);
    expect(out).toContain(`pivot $${chart.base!.pivot.toFixed(2)}`);
  });

  it("prints the gap with its gap-day low", () => {
    const g = chart.gaps[0];
    expect(out).toContain(`gap-day low $${g.low.toFixed(2)}`);
    expect(out).toMatch(/UP \+5\.0%/);
  });

  it("prints relative strength against the sector ETF; against the S&P is the stock's row's and chart line's", () => {
    expect(out).not.toMatch(/vs SPY: 1M/);
    expect(out).toMatch(/vs XLK: 1M/);
  });

  it("has no Fibonacci levels or 10- and 21-day EMAs (expert review 4.4)", () => {
    expect(out).not.toContain("Retracements");
    expect(out).not.toMatch(/EMA/);
  });

  it("says which feed the volume came from", () => {
    expect(out).toContain("consolidated volume");
    expect(formatStockData(inputs({ ...chart, volumeFeed: "iex" }))).toContain("IEX-only volume");
  });

  it("tells the writer the chart numbers are where its playbook's prices come from", () => {
    expect(out).toContain("These levels, and the averages and ranges on the stock's Charts line, are where the prices in your playbook's triggers come from.)");
    expect(out).not.toContain("few cents");
    expect(out).not.toMatch(/Today's price is not an entry/i);
  });

  it("says the chart is unavailable when there are no bars", () => {
    const none = formatStockData(inputs(null));
    expect(none).toContain("## Price structure");
    expect(none).toContain("(chart unavailable — no daily bars)");
    // The price is the stock's row's, never this block's (ER-150 item 3).
    expect(none).not.toContain("Current: ");
  });
});

describe("formatStockData — one reports section, get_stock_data's (Dec 10)", () => {
  // The Writer's block had its own Earnings History read beside the reports get_stock_data now carries: one section,
  // from one source (./data/reports.ts), its last report and day count first (HPE 2026-09-15).
  const reports = {
    nextReport: null,
    latest: null,
    reports: [{ reported: "2026-09-02 after the close", tradedOn: "2026-09-03", quarter: "quarter ended Jul 2026", eps: { actual: 0.62, estimate: 0.58, surprisePct: 6.9 }, revenue: null, outcome: "BEAT" as const, move: null }],
    quarterlyEps: [0.62],
    averageMovePct: null,
    lastLine: "Last report: 2026-09-02, 13 days ago.",
    nextLine: "The next report date isn't announced.",
    countLine: "Last 1 report: 1 beat, 0 in line, 0 misses.",
    moveLine: null,
    notes: [],
  };
  const out = formatStockData({ ...inputs(null), reports });
  it("prints the reports once, under Earnings History, the last report's day count first", () => {
    expect(out.match(/## Earnings History/g)).toHaveLength(1);
    expect(out).not.toContain("## Reports");
    expect(out).toContain("## Earnings History\n\nLast report: 2026-09-02, 13 days ago.\nThe next report date isn't announced.\nLast 1 report: 1 beat");
    expect(out).toContain("EPS $0.62 vs $0.58 est (+6.9%), a beat");
  });
  it("says the reports couldn't be read when they couldn't", () => {
    expect(formatStockData(inputs(null))).toContain("## Earnings History\n\n(reports unavailable)");
  });
});

describe("formatStockData — the valuation at today's price (blind test 2026-11-24)", () => {
  // The block carried two unlabeled P/Es at Finnhub's price (CEG 43.1 and 22.9)
  // and no forward one; the Writer divided for itself (ACN 16.7×, really 17.0×).
  const out = formatStockData({
    ...inputs(null),
    stockData: { ticker: "ACN", quote: { current: 247.7, changePercent: -1.1, marketCap: 247.7 * 590.74e6 } } as never,
    reports: { quarterlyEps: [3.29, 3.8, 2.93, 3.94], nextReport: { epsEstimate: 3.9 } as never, latest: null, reports: [], averageMovePct: null, lastLine: "", nextLine: "", countLine: null, moveLine: null, notes: [] },
    analystCoverage: { consensus: null, priceTargets: null, epsEstimate: { ticker: "ACN", asOf: "2026-12-21", currency: "USD", quarterEnd: "2026-11-30", quarterEps: 3.9, quarterEpsMonthAgo: 3.85, yearEnd: "2027-08-31", yearEps: 14.68, yearEpsMonthAgo: 14.68 } },
  });
  it("prints each multiple with what it divides by", () => {
    expect(out).toContain("## Valuation at $247.70\n\nEarnings: 17.7× the last four quarters' EPS ($13.96) · 16.9× this fiscal year's EPS estimate ($14.68) · 15.9× next quarter's EPS estimate × 4 ($15.60)");
  });
  it("works out no multiple on a year's estimate pulled before the last report", () => {
    const estimate = { ticker: "ACN", asOf: "2026-09-20", currency: "USD", quarterEnd: "2026-08-31", quarterEps: 3.9, quarterEpsMonthAgo: null, yearEnd: "2026-08-31", yearEps: 13.96, yearEpsMonthAgo: null };
    const after = formatStockData({
      ...inputs(null),
      stockData: { ticker: "ACN", quote: { current: 247.7, changePercent: -1.1, marketCap: null } } as never,
      reports: { quarterlyEps: [3.29, 3.8, 2.93, 3.94], nextReport: null, latest: { reportDate: "2026-09-24" } as never, reports: [], averageMovePct: null, lastLine: "", nextLine: "", countLine: null, moveLine: null, notes: [] },
      analystCoverage: { consensus: null, priceTargets: null, epsEstimate: estimate },
    });
    expect(after).not.toContain("this fiscal year's EPS estimate (");
    expect(after).toContain("year to Aug 2026 $13.96 (as of 09-20;");
  });
  it("gives the EPS estimates with how each moved, and says when none are stored", () => {
    expect(out).toContain("## Analyst Coverage\n\nEPS estimates: quarter to Nov 2026 $3.90, from $3.85 30 days ago; year to Aug 2027 $14.68, unchanged in 30 days (as of 12-21;");
    expect(formatStockData({ ...inputs(null), analystCoverage: { consensus: null, priceTargets: null } })).toContain("## Analyst Coverage\n\nEPS estimates: none on file");
  });
  it("prints no P/E of Finnhub's in the snapshot", () => {
    expect(out).not.toMatch(/P\/E/);
  });
});

describe("formatStockData — what reads wrong left out (expert review F2-5)", () => {
  it("leaves out the event section when the filings never speak of the FDA, says none dated when they do, and keeps a failed lookup", () => {
    expect(formatStockData({ ...inputs(chart), catalystOnFile: undefined })).not.toMatch(/Event date on file|FDA/);
    expect(formatStockData({ ...inputs(chart), catalystOnFile: null })).toContain("## Event date on file\n\nNone dated: the company's filings of the last ~13 months speak of the FDA, and none gives a dated decision.");
    expect(formatStockData({ ...inputs(chart), catalystOnFile: { failed: true } })).toContain("## Event date on file\n\nUnavailable");
  });

  it("reads one person's fills on one day as one line: Nvidia, Dec 4, one officer's sale was ten lines", () => {
    const fill = (shares: number, price: number) => ({ date: "2026-12-04", insider: "Jane Roe", role: "CFO", side: "SELL" as const, shares, avgPrice: price, value: shares * price });
    const days = insiderDays([...Array.from({ length: 10 }, (_, i) => fill(1_000, 180 + i)), { ...fill(500, 170), date: "2026-12-03" }]);
    expect(days).toHaveLength(2);
    expect(days[0]).toMatchObject({ shares: 10_000, count: 10, value: 1_845_000 });
    expect(days[0].avgPrice).toBeCloseTo(184.5);
    const block = formatStockData({
      ...inputs(chart),
      insider: { windowDays: 90, netDirection: "SELLING", netValue: -1_930_000, totalTxns: 11, topInsiders: [], recentTxns: [...Array.from({ length: 10 }, (_, i) => fill(1_000, 180 + i)), { ...fill(500, 170), date: "2026-12-03" }] },
    });
    expect(block).toContain("2026-12-04 — Jane Roe (CFO): SELL 10,000 shares in 10 trades @ $184.50 average = $1.8M");
    expect(block.match(/Jane Roe \(CFO\): SELL/g)).toHaveLength(2);
  });

  it("says a sale under a trading plan set in advance on its line, apart from one chosen that day (g-insider-planned-sale)", () => {
    const fill = (shares: number, planned?: true) => ({ date: "2026-10-19", insider: "Flower Johanna", role: "Director", side: "SELL" as const, shares, avgPrice: 230, value: shares * 230, ...(planned ? { planned } : {}) });
    const block = formatStockData({
      ...inputs(chart),
      insider: { windowDays: 90, netDirection: "SELLING", netValue: -460_000, totalTxns: 3, topInsiders: [], recentTxns: [fill(500, true), fill(500, true), fill(1_000)] },
    });
    expect(block).toContain("2026-10-19 — Flower Johanna (Director): SELL 1,000 shares in 2 trades @ $230.00 average = $230K, on a plan set in advance");
    expect(block).toMatch(/Flower Johanna \(Director\): SELL 1,000 shares @ \$230\.00 = \$230K$/m);
  });

  it("says on the net line how much of it was on plans set in advance (g-insider-planned-sale)", () => {
    const fill = { date: "2026-10-19", insider: "Flower Johanna", role: "Director", side: "SELL" as const, shares: 2_000, avgPrice: 230, value: 460_000 };
    const insider = { windowDays: 90, netDirection: "SELLING" as const, netValue: -460_000, totalTxns: 1, topInsiders: [], recentTxns: [fill] };
    expect(formatStockData({ ...inputs(chart), insider: { ...insider, plannedValue: -230_000 } })).toContain("Net direction: SELLING (-$460K across 1 transaction(s), 90d; sales on plans set in advance: -$230K)");
    expect(formatStockData({ ...inputs(chart), insider: { ...insider, netValue: 1_000_000, netDirection: "BUYING" as const, plannedValue: -3_000_000 } })).toContain("(+$1.00M across 1 transaction(s), 90d; sales on plans set in advance: -$3.00M)");
    expect(formatStockData({ ...inputs(chart), insider: { ...insider, plannedValue: -300 } })).toContain("Net direction: SELLING (-$460K across 1 transaction(s), 90d)\n");
    expect(formatStockData({ ...inputs(chart), insider })).toContain("Net direction: SELLING (-$460K across 1 transaction(s), 90d)");
  });

  it("keeps one person's buy and sale on the same day as two lines", () => {
    const fill = (side: "BUY" | "SELL", shares: number, price: number) => ({ date: "2026-12-04", insider: "Jane Roe", role: "CFO", side, shares, avgPrice: price, value: shares * price });
    const days = insiderDays([fill("SELL", 1_000, 180), fill("BUY", 200, 178), fill("SELL", 1_000, 182)]);
    expect(days.map((d) => [d.side, d.shares, d.count])).toEqual([["SELL", 2_000, 2], ["BUY", 200, 1]]);
  });
});
