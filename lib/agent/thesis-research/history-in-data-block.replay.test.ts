/**
 * The Writer sees our history with the stock (2026-11-13). Its pull runs
 * get_stock_data with the analyst set, which reads our trades on the stock
 * and the last thesis (getTickerHistory) and writes them as `priorCoverage`;
 * the pull then dropped it. PRAX's two Writer runs on Nov 13 never saw our
 * trade (bought Jul 20, stopped out Aug 31 at a gain) or the thesis dropped
 * at LOW conviction in October, except as the chat retold them in its reason.
 *
 * PRAX's production rows: the Catalyst Event PM's closed position, its
 * October thesis and the Activity line that dropped it on Oct 26, with PRAX's
 * and SPY's stored closes. The prices, dates, exit, reason and thesis are the
 * real ones; the share count and the dollars are the replay's, not the
 * account's. The price now is Dec 9's close.
 */
import { replayRead, thesisRow, positionRow, thesisUpdateRow, agentConfigRow, REPLAY_ANALYST_ID, REPLAY_ACCOUNT_ID } from "@/lib/replay";

const DROPPED_WHY =
  "Praxis closed at $252.96 on Oct. 23, and the underlying regulatory picture remains constructive: the relutrigine extension was tied to a major amendment rather than a new clinical problem, the ulixacaltamide review is still on track for Jan. 29, and the company has reported clean FDA inspection feedback. The problem is still the tape. PRAX remains below the 20-day, 50-day, 150-day and 200-day averages with no base and no defined entry that fits a long-only pre-catalyst trade, so I am dropping the watch rather than carrying stale research with no way back into the stock. We do not own shares.";
const DROPPED_AT = new Date("2026-10-26T16:04:07.186Z");

/** PRAX's and SPY's stored closes (DailyPrice) the week of the drop, and SPY's Dec 9. */
const closes: Array<[string, string, number, number]> = [
  ["PRAX", "2026-10-19", 245.42, 260.17],
  ["PRAX", "2026-10-20", 259.4, 264.49],
  ["PRAX", "2026-10-21", 266.03, 256.47],
  ["PRAX", "2026-10-22", 253.05, 258.92],
  ["PRAX", "2026-10-23", 256.89, 252.96],
  ["PRAX", "2026-10-26", 256.36, 267.39],
  ["SPY", "2026-10-19", 767.23, 766.48],
  ["SPY", "2026-10-20", 765.86, 769.05],
  ["SPY", "2026-10-21", 771.17, 773.09],
  ["SPY", "2026-10-22", 766.37, 763.96],
  ["SPY", "2026-10-23", 759.896, 759.97],
  ["SPY", "2026-10-26", 762.25, 765.37],
  ["SPY", "2026-12-09", 722.22, 724.75],
];
import type { ThesisPullResult } from "@/lib/agent/thesis-research/pull-data";

const seed = {
  agentConfig: [agentConfigRow({ name: "Catalyst Event PM" })],
  position: [
    positionRow({
      id: "cmrt6c7fm000d04l4d9an32up",
      symbol: "PRAX",
      status: "CLOSED",
      environment: "LIVE",
      quantity: 10,
      avgCost: 318.805,
      closePrice: 339.69,
      realizedPnl: 208.85,
      outcome: "WIN",
      closeReason: "STOP",
      openedAt: new Date("2026-07-20T13:38:02.607Z"),
      closedAt: new Date("2026-08-31T13:50:35.744Z"),
    }),
  ],
  thesis: [
    thesisRow({
      id: "cmrof7ayc000s04juomotwdmh",
      ticker: "PRAX",
      status: "RETIRED",
      retiredReason: "DROPPED",
      direction: "LONG",
      conviction: "LOW",
      catalystDate: new Date("2026-12-27T00:00:00Z"),
      researchUpdatedAt: new Date("2026-10-07T12:03:29.059Z"),
      createdAt: new Date("2026-07-17T04:10:56.436Z"),
      closedAt: new Date("2026-10-26T16:04:07.167Z"),
      updatedAt: new Date("2026-10-26T16:04:07.168Z"),
      coreBelief:
        "Relutrigine (PDUFA Dec 27, 2026) and ulixacaltamide (PDUFA Jan 29, 2027) both receive FDA approval by Q1 2027, with the current tape dislocation — triggered by the September 27→December 27 PDUFA extension — creating a mis-priced entry window into a de-risked dual-binary regulatory path.",
    }),
  ],
  thesisUpdate: [
    thesisUpdateRow({
      id: "prax_dropped",
      thesisId: "cmrof7ayc000s04juomotwdmh",
      rationale: DROPPED_WHY,
      fieldChanges: { status: { to: "RETIRED", from: "WATCHING" }, retiredReason: { to: "DROPPED", from: null } },
      timestamp: DROPPED_AT,
    }),
  ],
  dailyPrice: closes.map(([ticker, date, open, close]) => ({ id: `${ticker}_${date}`, ticker, date, open, close })),
};

/** get_stock_data as the Writer's pull calls it (buildWriterToolCtx: runMode THESIS_WRITER, the analyst set). */
const pullStockData = (runMode: string) =>
  replayRead("get-stock-data", "readStockData", (read, ctx) => read(["PRAX"] as never, { ctx } as never), {
    seed,
    ctx: { runMode, analystId: REPLAY_ANALYST_ID, accountId: REPLAY_ACCOUNT_ID },
    quotes: { PRAX: 373.58, SPY: 724.75 },
  });

type Reply = Awaited<ReturnType<typeof pullStockData>>["result"];
const historyOf = (r: Reply) => String((r as { data: { stocks: Array<{ priorCoverage?: string }> } }).data.stocks[0].priorCoverage);

/** The Writer's pull with the filings tool, its five loaders and three lookups answering nothing; get_stock_data's own reply. */
async function pullWith(stockReply: unknown): Promise<ThesisPullResult> {
  let pull!: ThesisPullResult;
  const none = { execute: async () => ({ ok: false, error: "replay: no vendor" }) };
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    jest.doMock("@/lib/agent/tools/get-stock-data", () => ({ readStockData: async () => (stockReply as { data: unknown }).data }));
    const fails = async () => {
      throw new Error("replay: no vendor");
    };
    jest.doMock("@/lib/agent/thesis-research/data/financials-deep", () => ({ loadFinancials: fails }));
    jest.doMock("@/lib/agent/thesis-research/data/analyst-coverage", () => ({ loadAnalystCoverage: fails }));
    jest.doMock("@/lib/agent/thesis-research/data/insider-activity", () => ({ loadInsiderActivity: fails }));
    jest.doMock("@/lib/agent/thesis-research/data/earnings-history", () => ({ loadEarningsHistory: fails }));
    jest.doMock("@/lib/agent/thesis-research/data/peers-with-metrics", () => ({ loadPeers: fails }));
    jest.doMock("@/lib/agent/tools/get-sec-filings", () => ({ getSecFilings: () => none }));
    jest.doMock("@/lib/market-data/insider-cluster", () => ({ ...jest.requireActual("@/lib/market-data/insider-cluster"), fetchOpenMarketBuys: async () => null }));
    jest.doMock("@/lib/market-data/earnings-calendar", () => ({ fetchCalendarRows: async () => [], latestReport: async () => null }));
    jest.doMock("@/lib/market-data/catalyst-calendar", () => ({ searchCatalystEvents: async () => ({ events: [], error: null }) }));
    const { pullThesisData } = await import("@/lib/agent/thesis-research/pull-data");
    pull = await pullThesisData("PRAX", {} as never);
  });
  return pull;
}

// Every replay here reads the same rows: getTickerHistory loads the database with a dynamic import, which
// jest's module isolation does not reset, so a second replay in this file would read the first one's rows.
describe("PRAX: our history with the stock reaches the Writer's data block", () => {
  // The replay's quote is stamped with the clock, and the line says "now" in the session and the day's close after the bell:
  // the clock is Dec 9 at 16:30 ET, after its bell, so the price now is Dec 9's close. Only the date is pinned; timers run.
  beforeAll(() => {
    jest.useFakeTimers({ now: new Date("2026-12-09T21:30:00Z"), doNotFake: ["nextTick", "setImmediate", "clearImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance"] });
  });
  afterAll(() => jest.useRealTimers());

  it("get_stock_data, as the Writer's pull calls it, reads our trade and the October thesis", async () => {
    const { result, crashed } = await pullStockData("THESIS_WRITER");
    expect(crashed).toBe(false);
    const history = historyOf(result);
    // The closed position in the position writer's words (soldPositionRow, lib/agent/position-line.ts): this year's dates name no year.
    expect(history).toContain("We traded it before, 1 closed position: 10 sh, bought Jul 20 at $318.81, sold Aug 31 at $339.69, made +$209 (+6.6%), held 42 days, its floor sold it.");
    // The ended thesis is its line, written by the one function get_theses writes it with (passedLine, TOOLS.md §2):
    // the day it was dropped, why, the last close it knew, the move since and the S&P since. No tool to call.
    expect(history).toContain('Our last thesis on it: PRAX · dropped Oct 26 at $252.96, Oct 23\'s close · Replay Analyst · "Praxis closed at $252.96 on Oct. 23, and the underlying regulatory picture remains constructive: the relutrigine extension was tied to a major amendment rather than a new clinical problem, the ulixacaltamide review is still on track for Jan. 29, and the company has reported clean FDA inspection feedback." · $373.58 at Dec 9\'s close, +47.7% since; S&P −4.6% · id cmrof7ayc000s04juomotwdmh.');
    expect(history).not.toContain("get_theses");
    // The record only (expert review 2.4): no belief and no orders.
    expect(history).not.toContain("What we believed");
    // One text for every agent: no branch on the run's mode (TOOLS.md PR 3).
    expect(historyOf((await pullStockData("PRINCIPAL_CHAT")).result)).toBe(history);
  });

  it("the pull prints it first, under its own heading, before the chart's levels", async () => {
    const { result } = await pullStockData("THESIS_WRITER");
    const block = (await pullWith(result)).rawDataBlock;
    const section = `## Our history with $PRAX\n\n${historyOf(result)}`;
    expect(block).toContain(section);
    expect(block.indexOf(section)).toBeLessThan(block.indexOf("## Price structure"));
  });

  it("a stock with no history (the reader sends none) gets no section, never a claim of no history", async () => {
    expect((await pullWith({ ok: true, summary: "", data: { stocks: [], more: null, sources: [] } })).rawDataBlock).not.toContain("## Our history");
  });
});
