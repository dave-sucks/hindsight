/**
 * get-theses.detail-split.test.ts — the 2026-08-13 morning-cost fix.
 *
 * The trigger-gated daily-run design says only fired/due theses get
 * reviewed — but get_theses shipped the FULL book (~4k tokens/thesis) on
 * the morning run's opening read, and that payload rode in the model's
 * context for every subsequent step (measured: 21 theses → ~91k tokens →
 * ~820k of a 1.03M-token run). These tests pin the fix: on an unfiltered
 * MORNING_PLAN read, quiet rows (needsAction=null, non-PROMOTED) collapse
 * to one-line index entries in `quiet_theses`; work-list rows stay full.
 * Explicit filters and every other run mode keep the full-book behavior.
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

import { getTheses } from "./get-theses";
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
 * `needsAction` stays null and the row collapses to an index entry. Several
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
    // no review is due → needsAction stays null → a quiet line at a
    // row's depth.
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

/** A read of the list with no depth named reads it as the book does (lib/agent/context/the-book.ts): the work list as rows. */
const asBook = (args: Record<string, unknown>): Record<string, unknown> => ((args.tickers as unknown[] | undefined)?.length || (args.ids as unknown[] | undefined)?.length || args.detail ? args : { ...args, detail: "row" });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function run(ctx: ToolContext, args: Record<string, unknown> = {}): Promise<any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tool = getTheses(ctx) as unknown as { execute: (a: any) => Promise<any> };
  return tool.execute(asBook(args));
}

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

describe("get_theses detail split — MORNING_PLAN unfiltered read", () => {
  it("quiet rows collapse to index entries; PROMOTED stays full", async () => {
    mockThesisFindMany.mockResolvedValue([
      thesisRow({ id: "t_quiet", ticker: "QUIET" }),
      thesisRow({
        id: "t_promoted",
        ticker: "PROMO",
        status: "PROMOTED",
        promotedAt: daysAgo(3),
      }),
    ]);

    const res = await run(makeCtx("MORNING_PLAN"));

    // Full list: only the PROMOTED (must-resolve) row.
    expect(res.data.theses).toHaveLength(1);
    expect(res.data.theses[0].ticker).toBe("PROMO");
    // Full rows keep the narrative payload.
    expect(res.data.theses[0].bullCase).toBeDefined();

    // Quiet list: the index entry, WITHOUT narrative payload.
    expect(res.data.quiet_theses).toHaveLength(1);
    const quiet = res.data.quiet_theses[0];
    expect(quiet.ticker).toBe("QUIET");
    expect(quiet.coreBelief).toBe("Belief sentence.");
    expect(quiet.needsAction).toBeNull();
    expect(quiet.bullCase).toBeUndefined();
    expect(quiet.bearCase).toBeUndefined();
    expect(quiet.keyAssumptions).toBeUndefined();

    // Cards (UI carousel) only cover full rows — the quiet duplicate was
    // pure token tax on the model.
    expect(res.data.cards).toHaveLength(1);
    // Counts span the whole book.
    expect(res.data.count).toBe(2);
    // Every stock is a line of the stock table, the quiet one too.
    expect((res.data.stocks as { rows: Array<{ ticker: string }> }).rows).toHaveLength(2);
  });

  it("still holds a year from now — the fixture is not a time bomb", async () => {
    // The guard for the bug this file already had once. Every fixture date is
    // relative, so moving the wall clock forward moves the rows with it and
    // the quiet row stays quiet. Re-hardcode a date and this fails the moment
    // it crosses a threshold, here rather than on some random morning.
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    try {
      jest.setSystemTime(new Date(Date.now() + 365 * 86_400_000));
      mockThesisFindMany.mockResolvedValue([
        thesisRow({ id: "t_quiet", ticker: "QUIET" }),
      ]);
      const res = await run(makeCtx("MORNING_PLAN"));
      expect(res.data.theses).toHaveLength(0);
      expect(res.data.quiet_theses).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("an explicit ticker filter is a drill-down — always full detail", async () => {
    mockThesisFindMany.mockResolvedValue([thesisRow({ id: "t_quiet", ticker: "QUIET" })]);

    const res = await run(makeCtx("MORNING_PLAN"), { tickers: ["QUIET"] });

    expect(res.data.theses).toHaveLength(1);
    expect(res.data.theses[0].bullCase).toBeDefined();
    expect(res.data.quiet_theses).toHaveLength(0);
  });

  it("a list in full still sends a quiet stock as its line: the rows are the work list's, at the depth asked", async () => {
    mockThesisFindMany.mockResolvedValue([thesisRow({ id: "t_quiet", ticker: "QUIET" })]);

    const res = await run(makeCtx("MORNING_PLAN"), { detail: "full" });

    expect(res.data.theses).toHaveLength(0);
    expect(res.data.quiet_theses).toHaveLength(1);
  });

  it("a ticker drill-down beats an explicit detail:\"actionable\" (review finding #4)", async () => {
    mockThesisFindMany.mockResolvedValue([thesisRow({ id: "t_quiet", ticker: "QUIET" })]);

    const res = await run(makeCtx("MORNING_PLAN"), {
      tickers: ["QUIET"],
      detail: "row",
    });

    expect(res.data.theses).toHaveLength(1);
    expect(res.data.theses[0].bullCase).toBeDefined();
    expect(res.data.quiet_theses).toHaveLength(0);
  });

  it("a 40-day-old buy level on the live price is not work by itself: one quiet line", async () => {
    // It was listed for a stale buy level until plan checks were deleted
    // (2026-11-13); its buy trigger and review clock bring it back.
    mockGetLatestPrices.mockResolvedValue({ BUYNOW: 100 });
    mockThesisFindMany.mockResolvedValue([
      thesisRow({ id: "t_buynow", ticker: "BUYNOW", entryPrice: 100 }),
    ]);

    const res = await run(makeCtx("MORNING_PLAN"));

    expect(res.data.theses).toHaveLength(0);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((res.data.quiet_theses as any[]).map((t) => t.ticker)).toEqual(["BUYNOW"]);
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

    const res = await run(makeCtx("MORNING_PLAN"));

    expect(res.data.quiet_theses).toHaveLength(0);
    expect(res.data.theses).toHaveLength(1);
    const row = res.data.theses[0];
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
        // An overdue review is what keeps this row FULL. Since DAV-195 L7
        // that means "last looked at longer ago than the cadence", not a
        // date column.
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

    const res = await run(makeCtx("MORNING_PLAN"));

    expect(res.data.theses).toHaveLength(1);
    expect(res.data.theses[0].heldThroughFloor).toBeNull();
    // unapprovedExitCount is all-time and price-independent — still counted.
    expect(res.data.theses[0].unapprovedExitCount).toBe(1);
  });

  it("a live-quote outage fails OPEN to the full book (review finding #3)", async () => {
    // When prices are down, the price-dependent needsAction kinds all
    // degrade to null — the split must not hide the winner book on
    // exactly the mornings data is flaky.
    mockGetLatestPrices.mockRejectedValue(new Error("quotes down"));
    mockThesisFindMany.mockResolvedValue([
      thesisRow({ id: "t_quiet", ticker: "QUIET" }),
    ]);

    const res = await run(makeCtx("MORNING_PLAN"));

    expect(res.data.theses).toHaveLength(1);
    expect(res.data.theses[0].bullCase).toBeDefined();
    expect(res.data.quiet_theses).toHaveLength(0);
  });
});

describe("get_theses detail split — the same default at every door (step 8)", () => {
  it.each(["INTRADAY_TACTICAL", "DISCOVERY", "PRINCIPAL_CHAT", undefined])(
    "runMode=%s splits the book like the morning run: a quiet stock is one line",
    async (mode) => {
      mockThesisFindMany.mockResolvedValue([
        thesisRow({ id: "t_quiet", ticker: "QUIET" }),
      ]);

      const res = await run(makeCtx(mode as string | undefined));

      expect(res.data.theses).toHaveLength(0);
      expect(res.data.quiet_theses).toHaveLength(1);
    },
  );

  it("a list of lines sends no row, whoever reads; a stock by name is a row", async () => {
    mockThesisFindMany.mockResolvedValue([
      thesisRow({ id: "t_quiet", ticker: "QUIET" }),
    ]);

    const lines = await run(makeCtx("PRINCIPAL_CHAT"), { detail: "line" });
    expect(lines.data.theses).toHaveLength(0);
    expect(lines.data.stocks.rows).toHaveLength(1);
    const named = await run(makeCtx("PRINCIPAL_CHAT"), { tickers: ["QUIET"] });
    expect(named.data.theses).toHaveLength(1);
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
    const res = await run(makeCtx("MORNING_PLAN"));
    expect(res.data.theses).toHaveLength(0);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const quiet = res.data.quiet_theses as any[];
    expect(quiet.map((t) => t.ticker).sort()).toEqual(["FIVE", "IOT", "MU", "NVDA"]);
    for (const t of quiet) expect(t).not.toHaveProperty("nameTheSetup");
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
    const res = await run(ctx);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = (res.data.theses as any[]).find((t) => t.ticker === "ETN");
    expect(row).toBeDefined();
    expect(row.buyBlockedByFull).toMatch(/this analyst is full \(4 of 4: \$ABT, \$ASML, \$CEG, \$WST\)/);
    // What to do about it is the buy tool's refusal (place_trade): name the holding it would replace.
    expect(row.situations).toContain("BUY_FIRED");
    // A watched stock whose buy never fired is not the question.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((res.data.quiet_theses as any[]).map((t) => t.ticker)).toContain("EME");
  });
});

