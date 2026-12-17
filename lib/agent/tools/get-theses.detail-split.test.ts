/**
 * get-theses.detail-split.test.ts — one depth for every stock in a read.
 *
 * The reply is one list, `stocks`: every stock a row of the stock table, and
 * at detail row or full each row carries its thesis beside it. A list
 * defaults to lines; a read by ticker or id defaults to full. Whether a stock
 * is in a situation is its row's own `situations`, never which list it came
 * in: the depth applies to every stock alike (the 2026-08-13 morning-cost
 * fix is the line read the book opens with).
 */

const mockThesisFindMany = jest.fn();
const mockThesisUpdateFindMany = jest.fn().mockResolvedValue([]);
const mockPositionFindMany = jest.fn().mockResolvedValue([]);
const mockOrderFindMany = jest.fn().mockResolvedValue([]);

jest.mock("@/lib/prisma", () => ({
  prisma: {
    thesis: { findMany: mockThesisFindMany },
    thesisUpdate: { findMany: mockThesisUpdateFindMany },
    position: { findMany: mockPositionFindMany },
    order: { findMany: mockOrderFindMany },
    // The trigger cascade (lib/agent/triggers/load-levels) resolves the
    // ANALYST + ACCOUNT levels for every row. Empty ⇒ these theses
    // resolve to their own rungs, which is what the split tests care about.
    agentConfig: { findMany: jest.fn().mockResolvedValue([]) },
    account: { findMany: jest.fn().mockResolvedValue([]) },
    // The newest writer run on each stock (step 12, part 1): none here.
    researchRun: { findMany: jest.fn().mockResolvedValue([]) },
  },
}));
jest.mock("@/lib/alpaca", () => ({
  getLatestPrices: jest.fn().mockResolvedValue({}),
  // P1-39: daily bars for the HELD_THROUGH_FLOOR recent-low fetch.
  getBars: jest.fn().mockResolvedValue([]),
}));
// get_theses reads each price, with the time it printed, from
// lib/market-data/live-quote. The cases below set prices on
// `getLatestPrices`; this hands them over printed "now".
jest.mock("@/lib/market-data/live-quote", () => {
  const { getLatestPrices } = jest.requireMock("@/lib/alpaca");
  return {
    getLiveQuotes: jest.fn(async (symbols: string[]) => {
      const prices = (await getLatestPrices(symbols)) as Record<string, number>;
      const t = Math.floor(Date.now() / 1000);
      return Object.fromEntries(Object.entries(prices).map(([s, c]) => [s, { quote: { c, t, pc: null, d: null, dp: null, o: null, h: null, l: null, source: "alpaca" } }]));
    }),
  };
});

// The stocks' data at row or full is get_stocks' (readStockData): a line a stock in its place, no vendor called.
jest.mock("@/lib/agent/tools/get-stock-data", () => ({
  ...jest.requireActual("@/lib/agent/tools/get-stock-data"),
  readStockData: jest.fn(async (tickers: string[]) => ({ stocks: tickers.map((t) => ({ ticker: t, text: `# $${t}\n\nIts data.` })), more: null })),
}));

import { getTheses } from "./get-theses";
import { thesesIn } from "@/lib/agent/stock-table";
import { getBars, getLatestPrices } from "@/lib/alpaca";
import type { ToolContext } from "@/lib/agent/tool-context";

const mockGetLatestPrices = getLatestPrices as jest.Mock;
const mockGetBars = getBars as jest.Mock;

function makeCtx(runMode?: string): ToolContext {
  return {
    runId: "run_1",
    userId: "user_1",
    accountId: "account_1",
    analystId: "analyst_1",
    runMode,
    groupId: (p: string) => p,
  } as unknown as ToolContext;
}

/**
 * Fixture dates are RELATIVE, and must stay that way.
 *
 * These rows are meant to read as "quiet": nothing fired, nothing due, so
 * `needsAction` stays null and the stock is in no situation. Several
 * of the thresholds that decide that are measured against the real clock, so
 * a hardcoded date is a time bomb — it passes until the wall clock drifts
 * past the threshold, then fails for a reason that has nothing to do with
 * the code under test.
 *
 * That is exactly what happened: `researchUpdatedAt` was pinned to
 * 2026-08-10, the TARGET horizon calls research stale after 30 days, and on
 * 2026-09-09 the quiet row started reporting stale research (a flag deleted
 * on 2026-11-13) and stopped being quiet.
 *
 * If you add a threshold-sensitive field here, express it in days-ago.
 */
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

/** Comfortably inside every staleness threshold, including CATALYST's 7 days. */
const FRESH_RESEARCH = () => daysAgo(3);

function thesisRow(over: Record<string, unknown>) {
  return {
    id: "t1",
    ticker: "AAA",
    direction: "LONG",
    status: "WATCHING",
    horizon: "TARGET",
    coreBelief: "Belief sentence.",
    bullCase: { bullets: [{ text: "bull 1" }] },
    bearCase: { bullets: [{ text: "bear 1" }] },
    keyAssumptions: ["a1", "a2"],
    invalidationConds: ["i1", "i2"],
    entryPrice: 100,
    targetPrice: 130,
    stopLoss: 90,
    // A setup is named: a priced row with none is work now (DAV-292).
    setupId: "BASE_BREAKOUT",
    // A buy trigger and nothing else: no cadence rung, so nothing fires and
    // no review is due → needsAction stays null → in no situation.
    triggers: [
      {
        id: "trig-buy",
        action: "ENTER",
        predicate: { watch: "price", is: "above", value: 100 },
        rationale: "the plan's buy",
      },
    ],
    catalystDate: null,
    maxHoldDays: null,
    lastReviewedAt: null,
    sourceSignalIds: [],
    sourceKind: "WEB_SEARCH",
    scoring: {},
    conviction: "MEDIUM",
    convictionRationale: "fine",
    variantView: null,
    createdAt: daysAgo(40),
    updatedAt: FRESH_RESEARCH(),
    invalidatedAt: null,
    invalidReason: null,
    closedAt: null,
    closeReason: null,
    parentThesisId: null,
    promotedAt: null,
    paperTenureDays: null,
    paperRealizedPnl: null,
    paperReviewCount: null,
    researchUpdatedAt: FRESH_RESEARCH(),
    ...over,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function run(ctx: ToolContext, args: Record<string, unknown> = {}): Promise<any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tool = getTheses(ctx) as unknown as { execute: (a: any) => Promise<any> };
  return tool.execute(args);
}

/** A read's one list: each stock's table row, with its thesis at row or full. */
type Row = { ticker: string; situations: string[]; thesis?: Record<string, unknown> };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rowsOf = (res: any): Row[] => (res.data.stocks as { rows: Row[] } | undefined)?.rows ?? [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rowOf = (res: any, ticker: string): Row | undefined => rowsOf(res).find((r) => r.ticker === ticker);

beforeEach(() => {
  mockThesisFindMany.mockReset();
  mockThesisUpdateFindMany.mockResolvedValue([]);
  mockPositionFindMany.mockResolvedValue([]);
  mockOrderFindMany.mockResolvedValue([]);
  mockGetLatestPrices.mockReset();
  mockGetLatestPrices.mockResolvedValue({});
  mockGetBars.mockReset();
  mockGetBars.mockResolvedValue([]);
});

describe("get_theses — one depth for every stock (MORNING_PLAN)", () => {
  it("a list reads as lines by default, every stock a table row and no thesis; at row every stock carries its thesis", async () => {
    mockThesisFindMany.mockResolvedValue([
      thesisRow({ id: "t_quiet", ticker: "QUIET" }),
      thesisRow({
        id: "t_promoted",
        ticker: "PROMO",
        status: "PROMOTED",
        promotedAt: daysAgo(3),
      }),
    ]);

    // The default list: every stock a line of the table, no narrative payload on any.
    const lines = await run(makeCtx("MORNING_PLAN"));
    expect(lines.data.detail).toBe("line");
    expect(rowsOf(lines).map((r) => r.ticker).sort()).toEqual(["PROMO", "QUIET"]);
    expect(thesesIn(lines.data)).toHaveLength(0);
    expect(lines.data.count).toBe(2);
    // One list: the old split's lists are gone.
    expect(lines.data).not.toHaveProperty("theses");
    expect(lines.data).not.toHaveProperty("quiet_theses");
    expect(lines.data).not.toHaveProperty("cards");

    // At row, every stock is its table row with its thesis beside it, the one in no situation too.
    const rows = await run(makeCtx("MORNING_PLAN"), { detail: "row" });
    expect(rows.data.detail).toBe("row");
    expect(rowsOf(rows)).toHaveLength(2);
    for (const r of rowsOf(rows)) {
      expect(r.thesis).toBeDefined();
      expect(r.thesis!.ticker).toBe(r.ticker);
      // The raw row keeps the narrative payload; what the model reads of it is rowForModel's.
      expect(r.thesis!.bullCase).toBeDefined();
    }
    // Which one is in a situation is its row's own: the PROMOTED (must-resolve) stock, not the quiet one.
    expect(rowOf(rows, "PROMO")!.situations.length).toBeGreaterThan(0);
    expect(rowOf(rows, "QUIET")!.situations).toEqual([]);
    expect(rowOf(rows, "QUIET")!.thesis!.needsAction).toBeNull();
    // Counts span the whole book.
    expect(rows.data.count).toBe(2);
    expect(rows.data).not.toHaveProperty("quiet_theses");
  });

  it("still holds a year from now — the fixture is not a time bomb", async () => {
    // The guard for the bug this file already had once. Every fixture date is
    // relative, so moving the wall clock forward moves the rows with it and
    // the quiet row stays in no situation. Re-hardcode a date and this fails
    // the moment it crosses a threshold, here rather than on some random morning.
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    try {
      jest.setSystemTime(new Date(Date.now() + 365 * 86_400_000));
      mockThesisFindMany.mockResolvedValue([
        thesisRow({ id: "t_quiet", ticker: "QUIET" }),
      ]);
      const res = await run(makeCtx("MORNING_PLAN"), { detail: "row" });
      expect(rowsOf(res)).toHaveLength(1);
      expect(rowOf(res, "QUIET")!.situations).toEqual([]);
      expect(rowOf(res, "QUIET")!.thesis!.needsAction).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("a stock by ticker is a row by default, and in full when asked", async () => {
    mockThesisFindMany.mockResolvedValue([thesisRow({ id: "t_quiet", ticker: "QUIET" })]);

    const res = await run(makeCtx("MORNING_PLAN"), { tickers: ["QUIET"] });
    expect(res.data.detail).toBe("row");
    expect(thesesIn(res.data)).toHaveLength(1);

    const full = await run(makeCtx("MORNING_PLAN"), { tickers: ["QUIET"], detail: "full" });
    expect(full.data.detail).toBe("full");
    expect(thesesIn(full.data)).toHaveLength(1);
    expect(thesesIn(full.data)[0].bullCase).toBeDefined();
  });

  it("a list in full sends every stock in full, the quiet one too: the depth is every stock's", async () => {
    mockThesisFindMany.mockResolvedValue([thesisRow({ id: "t_quiet", ticker: "QUIET" })]);

    const res = await run(makeCtx("MORNING_PLAN"), { detail: "full" });

    expect(res.data.detail).toBe("full");
    expect(rowOf(res, "QUIET")!.situations).toEqual([]);
    expect(rowOf(res, "QUIET")!.thesis).toBeDefined();
    expect(rowOf(res, "QUIET")!.thesis!.bullCase).toBeDefined();
  });

  it("a ticker read at an explicit detail:\"row\" is read at row: the stock carries its thesis", async () => {
    mockThesisFindMany.mockResolvedValue([thesisRow({ id: "t_quiet", ticker: "QUIET" })]);

    const res = await run(makeCtx("MORNING_PLAN"), {
      tickers: ["QUIET"],
      detail: "row",
    });

    expect(res.data.detail).toBe("row");
    expect(thesesIn(res.data)).toHaveLength(1);
    expect(thesesIn(res.data)[0].bullCase).toBeDefined();
  });

  it("a 40-day-old buy level on the live price is not a situation by itself", async () => {
    // It was listed for a stale buy level until plan checks were deleted
    // (2026-11-13); its buy trigger and review clock bring it back.
    mockGetLatestPrices.mockResolvedValue({ BUYNOW: 100 });
    mockThesisFindMany.mockResolvedValue([
      thesisRow({ id: "t_buynow", ticker: "BUYNOW", entryPrice: 100 }),
    ]);

    const res = await run(makeCtx("MORNING_PLAN"), { detail: "row" });

    expect(rowsOf(res).map((r) => r.ticker)).toEqual(["BUYNOW"]);
    expect(rowOf(res, "BUYNOW")!.situations).toEqual([]);
  });

  it("held-through-floor CONTEXT rides on the full row; it never becomes a needsAction (P1-39 ruling)", async () => {
    // HOLDING with a protective floor at $90, price $85 (still breached), and
    // one genuine declined STOP proposal in the last 7 days. The row is full
    // because the floor rung is MATCHING (the standing order fires every day
    // its condition is true) — the held-through data rides along as context
    // for the proposal rationale, and never authorizes a level edit.
    mockGetLatestPrices.mockResolvedValue({ HELD: 85 });
    mockPositionFindMany.mockResolvedValue([
      {
        id: "pos_held",
        symbol: "HELD",
        openedAt: daysAgo(40),
        avgCost: 100,
        peakPrice: 110,
      },
    ]);
    mockOrderFindMany.mockResolvedValue([
      {
        positionId: "pos_held",
        thesisId: "t_held",
        rejectionMessage: "hold, re-propose if it drops more",
        closeReason: "STOP",
        status: "REJECTED",
        createdAt: new Date(Date.now() - 2 * 86_400_000),
      },
    ]);
    mockGetBars.mockResolvedValue([
      { close: 86, volume: 1000, low: 84.2, high: 88 },
      { close: 87, volume: 900, low: 85.1, high: 89 },
    ]);
    mockThesisFindMany.mockResolvedValue([
      thesisRow({
        id: "t_held",
        ticker: "HELD",
        status: "HOLDING",
        entryPrice: 100,
        stopLoss: 90,
        triggers: [
          {
            id: "trig-floor",
            action: "EXIT",
            predicate: { watch: "price", is: "below", value: 90 },
            rationale: "protective floor",
          },
        ],
      }),
    ]);

    const res = await run(makeCtx("MORNING_PLAN"), { detail: "row" });

    // In a situation: its table row says so, and carries its thesis.
    expect(rowOf(res, "HELD")!.situations.length).toBeGreaterThan(0);
    expect(thesesIn(res.data)).toHaveLength(1);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = thesesIn(res.data)[0] as any;
    expect(row.ticker).toBe("HELD");
    expect(row.bullCase).toBeDefined(); // full weight

    // The standing order still fires: the trigger evaluator is untouched and
    // the sale is still proposed every day the price is past the line.
    //
    // What the WORK LIST leads with changed in DAV-315. While the breach
    // lasts, TRIGGER_MATCHING_NOW on the floor is true every single day, so
    // it won this race and the run kept being told "the floor is breached"
    // and never "and you already said no to selling there." IOT ran that way
    // for nine days. SALE_DECLINED is the more specific statement of the same
    // situation, and it carries the principal's own note.
    expect(row.needsAction?.kind).toBe("SALE_DECLINED");
    expect(row.needsAction?.rejectMessage).toBe("hold, re-propose if it drops more");

    // The context rides alongside so the proposal can say "1st day under your
    // $90 floor, recent low $84.20" — informational only.
    expect(row.heldThroughFloor).toEqual({
      floorPrice: 90,
      declined: 1,
      lapsed: 0,
      rejectMessage: "hold, re-propose if it drops more",
      recentLow: 84.2,
    });
  });

  it("held-through context is dropped once price recovers above the floor (review finding #1)", async () => {
    // Same declined-STOP history, but price is back ABOVE the $90 floor. The
    // line held — asserting "Nth day under your floor" would be false, so the
    // context must not ride along.
    mockGetLatestPrices.mockResolvedValue({ HELD: 96 });
    mockPositionFindMany.mockResolvedValue([
      {
        id: "pos_held",
        symbol: "HELD",
        openedAt: daysAgo(40),
        avgCost: 100,
        peakPrice: 110,
      },
    ]);
    mockOrderFindMany.mockResolvedValue([
      {
        positionId: "pos_held",
        thesisId: "t_held",
        rejectionMessage: "hold, re-propose if it drops more",
        closeReason: "STOP",
        createdAt: new Date(Date.now() - 2 * 86_400_000),
      },
    ]);
    mockThesisFindMany.mockResolvedValue([
      thesisRow({
        id: "t_held",
        ticker: "HELD",
        status: "HOLDING",
        entryPrice: 100,
        stopLoss: 90,
        // An overdue review is what puts this stock in a situation. Since
        // DAV-195 L7 that means "last looked at longer ago than the cadence",
        // not a date column.
        lastReviewedAt: new Date(Date.now() - 30 * 86_400_000),
        triggers: [
          {
            id: "trig-floor",
            action: "EXIT",
            predicate: { watch: "price", is: "below", value: 90 },
            rationale: "protective floor",
          },
          {
            id: "trig-cadence",
            action: "REVIEW",
            predicate: { watch: "repeat", value: 7 },
            rationale: "weekly look",
          },
        ],
      }),
    ]);

    const res = await run(makeCtx("MORNING_PLAN"), { detail: "row" });

    expect(rowOf(res, "HELD")!.situations.length).toBeGreaterThan(0);
    const theses = thesesIn(res.data);
    expect(theses).toHaveLength(1);
    expect(theses[0].heldThroughFloor).toBeNull();
    // unapprovedExitCount is all-time and price-independent — still counted.
    expect(theses[0].unapprovedExitCount).toBe(1);
  });

  it("a live-quote outage still reads every stock at the depth asked (review finding #3)", async () => {
    // When prices are down, the price-dependent needsAction kinds all
    // degrade to null — a read at row must not hide a stock's thesis on
    // exactly the mornings data is flaky: the depth is every stock's.
    mockGetLatestPrices.mockRejectedValue(new Error("quotes down"));
    mockThesisFindMany.mockResolvedValue([
      thesisRow({ id: "t_quiet", ticker: "QUIET" }),
    ]);

    const res = await run(makeCtx("MORNING_PLAN"), { detail: "row" });

    expect(rowsOf(res)).toHaveLength(1);
    expect(rowOf(res, "QUIET")!.thesis).toBeDefined();
    expect(rowOf(res, "QUIET")!.thesis!.bullCase).toBeDefined();
  });
});

describe("get_theses — the same depth at every door (step 8)", () => {
  it.each(["INTRADAY_TACTICAL", "DISCOVERY", "PRINCIPAL_CHAT", undefined])(
    "runMode=%s reads a list like the morning run: a line each by default, a thesis each at row",
    async (mode) => {
      mockThesisFindMany.mockResolvedValue([
        thesisRow({ id: "t_quiet", ticker: "QUIET" }),
      ]);

      const lines = await run(makeCtx(mode as string | undefined));
      expect(lines.data.detail).toBe("line");
      expect(rowsOf(lines)).toHaveLength(1);
      expect(thesesIn(lines.data)).toHaveLength(0);

      const rows = await run(makeCtx(mode as string | undefined), { detail: "row" });
      expect(rows.data.detail).toBe("row");
      expect(thesesIn(rows.data)).toHaveLength(1);
    },
  );

  it("a list of lines sends no thesis, whoever reads; a stock by name is a row", async () => {
    mockThesisFindMany.mockResolvedValue([
      thesisRow({ id: "t_quiet", ticker: "QUIET" }),
    ]);

    const lines = await run(makeCtx("PRINCIPAL_CHAT"), { detail: "line" });
    expect(thesesIn(lines.data)).toHaveLength(0);
    expect(lines.data.stocks.rows).toHaveLength(1);
    const named = await run(makeCtx("PRINCIPAL_CHAT"), { tickers: ["QUIET"] });
    expect(named.data.detail).toBe("row");
    expect(thesesIn(named.data)).toHaveLength(1);
  });

  it("the chat, pinned or not, reads every analyst's stocks; an analyst's own run reads its own (positions design PR 6)", async () => {
    mockThesisFindMany.mockResolvedValue([thesisRow({ id: "t_quiet", ticker: "QUIET" })]);
    const whereOf = async (mode: string) => (mockThesisFindMany.mockClear(), await run(makeCtx(mode)), mockThesisFindMany.mock.calls[0][0].where);
    expect(await whereOf("PRINCIPAL_CHAT")).not.toHaveProperty("researchRun");
    expect((await whereOf("MORNING_PLAN")).researchRun).toEqual({ agentConfigId: "analyst_1" });
  });
});

// ── DAV-292 / DAV-286 — two inputs the run wasn't getting ──────────────────
describe("get_theses — a stock with no setup named, and a buy that fired into a full analyst", () => {
  it("PEAD 2026-09-18's held names with no setup named are quiet, with no ask (\"no setup named\" deleted 2026-11-13)", async () => {
    const held = (ticker: string, setupId: string | null) =>
      thesisRow({ id: `t_${ticker}`, ticker, status: "HOLDING", setupId, researchRun: { agentConfig: { setupIds: ["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"] } } });
    mockThesisFindMany.mockResolvedValue([held("MU", null), held("IOT", null), held("NVDA", null), held("FIVE", "PEAD")]);
    const res = await run(makeCtx("MORNING_PLAN"), { detail: "row" });
    expect(rowsOf(res).map((r) => r.ticker).sort()).toEqual(["FIVE", "IOT", "MU", "NVDA"]);
    // None is in a situation, and none carries an ask to name its setup.
    for (const r of rowsOf(res)) expect(r.situations).toEqual([]);
    for (const t of thesesIn(res.data)) expect(t).not.toHaveProperty("nameTheSetup");
  });

  it("Secular Compounder 2026-09-18: ETN's buy fired into 4 of 4 — the row carries the portfolio decision", async () => {
    const ctx = { ...makeCtx("MORNING_PLAN"), maxOpenPositions: 4 } as ToolContext;
    const holds = ["ABT", "ASML", "CEG", "WST"].map((ticker) =>
      thesisRow({ id: `t_${ticker}`, ticker, status: "HOLDING", setupId: "COMPOUNDER_ACCUMULATION" }),
    );
    const fired = new Date(Date.now() - 3 * 3_600_000).toISOString();
    const etn = thesisRow({
      id: "t_ETN",
      ticker: "ETN",
      entryPrice: 418,
      targetPrice: 480,
      stopLoss: 395,
      setupId: "COMPOUNDER_ACCUMULATION",
      triggers: [{ id: "enter", action: "ENTER", predicate: { watch: "price", is: "above", value: 418 }, rationale: "Buy above $418.", lastFiredAt: fired}],
    });
    const eme = thesisRow({ id: "t_EME", ticker: "EME", setupId: "COMPOUNDER_ACCUMULATION" });
    mockThesisFindMany.mockResolvedValue([...holds, etn, eme]);
    const res = await run(ctx, { detail: "row" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = thesesIn(res.data).find((t) => t.ticker === "ETN") as any;
    expect(row).toBeDefined();
    expect(row.buyBlockedByFull).toMatch(/this analyst is full \(4 of 4: \$ABT, \$ASML, \$CEG, \$WST\)/);
    // What to do about it is the buy tool's refusal (place_trade): name the holding it would replace.
    expect(row.situations).toContain("BUY_FIRED");
    // A watched stock whose buy never fired is not the question: its row is in no situation.
    expect(rowOf(res, "EME")!.situations).toEqual([]);
  });
});

