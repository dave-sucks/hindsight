import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { answerRead, frozenState, passedAsOf, readsIn, rowsSentIn, type AsOf, type ModelHook, type OrderAsOf, type RecordedRead } from "./frozen-reads";
import { sentFactToday } from "./todays-words";
import type { DayBar } from "@/lib/discovery/pick-grades";
import { getTrades } from "@/lib/agent/tools/get-trades";
import { getPositions } from "@/lib/agent/tools/get-positions";
import { thesesForModel } from "@/lib/agent/tools/get-theses";

jest.mock("@/lib/prisma", () => ({ prisma: {} }));

/** A tool's context, enough to build its hook. */
const ctx = { runId: "r", userId: "u", accountId: "a", runMode: "PORTFOLIO_MANAGER", runEnvironment: "LIVE", groupId: (p: string) => p } as never;

const bar = (date: string, close: number): DayBar => ({ date, open: close, close });

/** A database as of a moment, from fixed rows. */
function fakeAsOf(o: { prices?: Record<string, number>; orders?: Record<string, OrderAsOf>; bars?: Record<string, DayBar[]>; changes?: Awaited<ReturnType<AsOf["statusChanges"]>> }): AsOf & { asked: string[][] } {
  const asked: string[][] = [];
  return {
    asked,
    orders: async (ids) => new Map(ids.flatMap((id) => (o.orders?.[id] ? [[id, o.orders[id]] as [string, OrderAsOf]] : o.prices?.[id] != null ? [[id, { proposedPrice: o.prices[id], filledPrice: null, filledAt: null }] as [string, OrderAsOf]] : []))),
    bars: async (tickers, from) => {
      asked.push(tickers);
      return new Map(tickers.map((t) => [t, (o.bars?.[t] ?? []).filter((b) => b.date >= from)]));
    },
    statusChanges: async () => o.changes ?? [],
  };
}

/** A hook like a tool's: it says what input it was given, so a call's own input is seen to reach it. */
const echoHook: ModelHook = ({ input, output }) => ({ type: "json", value: { input, output } });

describe("readsIn", () => {
  it("pairs each read's call with its result, and leaves writes out", () => {
    const reads = readsIn([
      { role: "assistant", content: [{ type: "tool-call", toolCallId: "a", toolName: "get_stock_data", input: { ticker: "MU" } }, { type: "tool-call", toolCallId: "b", toolName: "write_note", input: { ticker: "MU" } }] },
      { role: "tool", content: [{ type: "tool-result", toolCallId: "a", toolName: "get_stock_data", output: { type: "json", value: { ok: true, summary: "MU" } } }, { type: "tool-result", toolCallId: "b", toolName: "write_note", output: { type: "json", value: { ok: true } } }] },
    ]);
    expect(reads).toEqual([{ toolName: "get_stock_data", input: { ticker: "MU" }, output: { ok: true, summary: "MU" } }]);
  });
});

describe("get_theses, cut from the frozen rows", () => {
  const read: RecordedRead = { toolName: "get_theses", input: { tickers: ["ANET"] }, output: { ok: true, data: { count: 1, theses: [{ id: "t-anet", ticker: "ANET", status: "WATCHING" }] } } };
  const sent = `## Your book, as of Dec 9\nTwo stocks.\n\n${JSON.stringify({ theses: [{ id: "t-mu", stock: "$MU Micron", status: "HOLDING", said: ["the owner declined"] }] })}`;

  it("answers a stock the run read with its recorded row, through the hook with the call's input", async () => {
    const state = frozenState({ at: new Date("2026-12-09T15:00:00Z"), reads: [read] });
    const out = await answerRead("get_theses", { tickers: ["anet"], detail: "row" }, state, echoHook, "c1");
    expect(out?.value).toMatchObject({ input: { tickers: ["anet"], detail: "row" }, output: { data: { theses: [{ id: "t-anet" }] } } });
  });

  it("answers a stock the run was sent as a row with that row, as it was sent, at any depth", async () => {
    const state = frozenState({ at: new Date("2026-12-09T15:00:00Z"), reads: [read], sent: [sent] });
    const out = await answerRead("get_theses", { tickers: ["MU"], detail: "full" }, state, undefined, "c1");
    expect((out?.value as { data: { theses: unknown[] } }).data.theses).toEqual([{ id: "t-mu", stock: "$MU Micron", status: "HOLDING", said: ["the owner declined"] }]);
  });

  it("says which stocks it has no row of", async () => {
    const state = frozenState({ at: new Date("2026-12-09T15:00:00Z"), reads: [read] });
    const out = await answerRead("get_theses", { tickers: ["ANET", "ZZZ"] }, state, undefined, "c1");
    expect(out?.value).toMatchObject({ summary: expect.stringContaining("ZZZ: no row of it was recorded"), data: { notRecorded: ["ZZZ"] } });
  });

  it("finds each stock's row in get_theses' text, as the first message sends it (ER-150 item 7)", () => {
    const text = "## $MU, the stock and its thesis\nMU | held | $650.00\n\n### MU · held · long\nid: t-mu\nposition: 30 sh at $600.00\n\n### NOW · watch · long\nid: t-now";
    expect(rowsSentIn(text)).toEqual([
      { stock: "MU · held · long", id: "t-mu", text: "### MU · held · long\nid: t-mu\nposition: 30 sh at $600.00" },
      { stock: "NOW · watch · long", id: "t-now", text: "### NOW · watch · long\nid: t-now" },
    ]);
  });

  it("finds a stock in one row sent alone (the trigger run's stock)", () => {
    expect(rowsSentIn(`## $MU, its row (get_theses)\n${JSON.stringify({ id: "t-mu", stock: "$MU Micron" })}`)).toEqual([{ id: "t-mu", stock: "$MU Micron" }]);
  });

  // The MU case holds the live account, so it is local only (scripts/hero-cases/README.md): checked where it was cut.
  const muCase = join(__dirname, "../../../scripts/hero-cases/local-mu-tech-leaders-dec9.json");
  (existsSync(muCase) ? it : it.skip)("answers the MU case's full read with the row its run was sent", async () => {
    const c = JSON.parse(readFileSync(muCase, "utf8"));
    const book = sentFactToday(c.sentFacts.the_book);
    const state = frozenState({ at: new Date("2026-12-09T15:00:00Z"), reads: [...readsIn(c.messages), ...c.dayReads.replies], sent: [book] });
    const out = await answerRead("get_theses", { tickers: ["MU"], detail: "full" }, state, undefined, "c1");
    const mu = rowsSentIn(book).find((r) => String(r.stock).split(" ")[0] === "MU");
    expect(mu).toBeDefined();
    expect((out?.value as { data: { theses: unknown[] } }).data.theses).toEqual([mu]);
  });
});

describe("passed stocks, gained from the database as of the moment", () => {
  const at = new Date("2026-12-09T21:00:00Z");
  const changes = [
    { thesisId: "t1", ticker: "AXGN", at: new Date("2026-12-01T15:00:00Z"), to: "PASSED", why: "Too extended. Waiting for a base." },
    { thesisId: "t2", ticker: "SMCI", at: new Date("2026-11-20T15:00:00Z"), to: "RETIRED", why: null },
    { thesisId: "t2", ticker: "SMCI", at: new Date("2026-12-02T15:00:00Z"), to: "WATCHING", why: "Back on watch." },
    { thesisId: "t3", ticker: "ZS", at: new Date("2026-12-10T15:00:00Z"), to: "PASSED", why: "After the moment." },
  ];

  it("keeps a stock whose last change by the moment passed on or dropped it", () => {
    expect(passedAsOf(changes, at).map((p) => p.ticker)).toEqual(["AXGN"]);
  });

  it("gives its day, why, the last close before it and the moves since", async () => {
    // Passed at 10:00 ET Dec 1: that day's close came after it, so the price then is Nov 30's.
    const asOf = fakeAsOf({ changes, bars: { AXGN: [bar("2026-11-30", 20), bar("2026-12-01", 22), bar("2026-12-09", 25)], SPY: [bar("2026-11-30", 600), bar("2026-12-01", 600), bar("2026-12-09", 612)] } });
    // Through the tool's own hook: the line the live tool writes (lib/agent/passed-line.ts).
    const hook: ModelHook = ({ input, output }) => ({ type: "json", value: { ...(output as object), data: thesesForModel((output as { data: Record<string, unknown> }).data, input as never) } });
    const out = await answerRead("get_theses", { status: ["PASSED"] }, frozenState({ at, reads: [], asOf }), hook, "c1");
    expect((out?.value as { data: { passed: unknown[] } }).data.passed).toEqual([
      "1 stock passed on or dropped, newest first: the day and why, that day's close, the move since and the S&P since.",
      'AXGN · passed Dec 1 at $20.00, Nov 30\'s close · "Too extended." · $25.00 at Dec 9\'s close, +25.0% since; S&P +2.0% · id t1',
    ]);
  });
});

describe("get_stock_data and web_search, cut from the run's replies", () => {
  const reads: RecordedRead[] = [
    { toolName: "get_stock_data", input: { ticker: "MU" }, output: "MU data" },
    { toolName: "get_stock_data", input: { ticker: "NVDA" }, output: "NVDA data" },
    { toolName: "web_search", input: { query: "Micron news today" }, output: "MU news" },
  ];
  const textHook: ModelHook = ({ output }) => ({ type: "text", value: output });
  const state = frozenState({ at: new Date(), reads });

  it("joins each ticker's own reply, and says which it has none of", async () => {
    expect(await answerRead("get_stock_data", { tickers: ["MU", "NVDA", "CSCO"] }, state, textHook, "c1")).toEqual({ type: "text", value: "MU data\n\nNVDA data\n\nCSCO: no data on it was recorded in this case." });
  });

  it("answers one ticker as the run read it", async () => {
    expect(await answerRead("get_stock_data", { ticker: "nvda" }, state, textHook, "c1")).toEqual({ type: "text", value: "NVDA data" });
  });

  it("answers the same search, whatever its spacing or case", async () => {
    expect(await answerRead("web_search", { query: "micron  NEWS today" }, state, textHook, "c1")).toEqual({ type: "text", value: "MU news" });
    expect(await answerRead("web_search", { query: "something else" }, state, textHook, "c1")).toBeNull();
  });

  it("never answers a write", async () => {
    expect(await answerRead("write_note", { ticker: "MU" }, state, textHook, "c1")).toBeNull();
  });
});

describe("get_trades' proposals, recorded as list_proposals, gained from the database as of the moment", () => {
  const at = new Date("2026-12-09T21:00:00Z");
  // As the tool recorded them before Dec 10: no price then, its price now the live price at its read.
  const all: RecordedRead = {
    toolName: "list_proposals",
    input: { status: "all", environment: "LIVE", limit: 100 },
    output: {
      ok: true,
      data: {
        proposals: [
          { orderId: "o1", symbol: "MU", side: "SELL", intent: "CLOSE", quantity: 10, status: "EXPIRED", environment: "LIVE", proposedAt: "2026-12-04T15:00:00.000Z", position: { analystId: "a1", analystName: "Tech Leaders", direction: "LONG", avgCost: 600, currentPrice: 690, priceIsLive: true }, wouldRealizePnl: 900 },
          { orderId: "o2", symbol: "NVDA", side: "SELL", intent: "CLOSE", quantity: 5, status: "REJECTED", rejectionMessage: "Hold it.", environment: "LIVE", proposedAt: "2026-12-07T15:00:00.000Z", position: { analystId: "a2", analystName: "Growth", direction: "LONG", avgCost: 90 } },
          { orderId: "o3", symbol: "CSCO", side: "BUY", intent: "OPEN", quantity: 20, status: "AWAITING_APPROVAL", environment: "LIVE", proposedAt: "2026-12-10T15:00:00.000Z", position: { analystId: "a1" } },
        ],
      },
    },
  };
  const asOf = fakeAsOf({
    prices: { o1: 700 },
    bars: {
      MU: [bar("2026-12-04", 690), bar("2026-12-09", 770)],
      // NVDA's Dec 7 close came after its proposal (10:00 ET): its price then is Dec 4's.
      NVDA: [bar("2026-12-04", 130), bar("2026-12-07", 125), bar("2026-12-09", 117)],
      SPY: [bar("2026-12-03", 600), bar("2026-12-04", 603), bar("2026-12-07", 597), bar("2026-12-09", 606)],
    },
  });
  /** The tool's own hook, as the replay hands it. */
  const hook: ModelHook = getTrades(ctx).toModelOutput as ModelHook;
  const text = async (input: Record<string, unknown>, reads: RecordedRead[] = [all]) => String((await answerRead("get_trades", input, frozenState({ at, reads, asOf }), hook, "c1"))?.value);

  it("filters the run's read of every proposal by the call's filters, and drops one after the moment", async () => {
    expect(await text({ status: "all" })).toMatch(/^NVDA .*\nMU [^\n]*$/);
    expect((await text({ status: "EXPIRED", ticker: "mu" })).split("\n").map((l) => l.split(" ")[0])).toEqual(["MU"]);
    expect((await text({ status: "all", analyst_id: "a2" })).split("\n").map((l) => l.split(" ")[0])).toEqual(["NVDA"]);
    expect((await text({ status: "all", since: "2026-12-05" })).split("\n").map((l) => l.split(" ")[0])).toEqual(["NVDA"]);
  });

  it("writes the tool's line: the price then, the answer, the last close at the moment, the move since and the S&P since", async () => {
    const [nvda, mu] = (await text({ status: "all" })).split("\n");
    // SPY from the Dec 3 close (the last before the proposal, 10:00 ET Dec 4) to the Dec 9 close: +1.0%.
    expect(mu).toBe("MU · Sell 10 sh · Tech Leaders · proposed Dec 4 at $700.00 · expired unanswered · $770.00 at Dec 9's close, +10.0% since; S&P +1.0% · letting it run out made $700.00 · id o1");
    // NVDA's sale reads against its price then, never against what was paid.
    expect(nvda).toBe("NVDA · Sell 5 sh · Growth · proposed Dec 7 at $130.00, Dec 4's close; the proposal price wasn't saved · declined · $117.00 at Dec 9's close, −10.0% since; S&P +0.5% · declining it lost $65.00 · id o2");
  });

  it("adds from the database when it was proposed and answered, and a fill, never one after the moment", async () => {
    const reads: RecordedRead[] = [{ toolName: "list_proposals", input: { status: "all" }, output: { data: { proposals: [
      { orderId: "f1", symbol: "MU", side: "BUY", intent: "OPEN", quantity: 10, status: "FILLED", proposedAt: "2026-12-04T15:00:00.000Z", position: { analystName: "Tech Leaders" } },
      { orderId: "f2", symbol: "NVDA", side: "SELL", intent: "CLOSE", quantity: 5, status: "REJECTED", proposedAt: "2026-12-04T15:00:00.000Z", position: { analystName: "Growth" } },
      { orderId: "f3", symbol: "NVDA", side: "SELL", intent: "CANCEL", quantity: 5, status: "FILLED", proposedAt: "2026-12-04T15:00:00.000Z" },
    ] } } }];
    const db = fakeAsOf({
      orders: {
        f1: { proposedPrice: 700, proposedAt: "2026-12-04T15:00:00.000Z", answeredAt: "2026-12-04T16:00:00.000Z", filledPrice: 704, filledAt: "2026-12-04T16:00:01.000Z" },
        // Answered after the moment in the database: not read.
        f2: { proposedPrice: 130, proposedAt: "2026-12-04T15:00:00.000Z", answeredAt: "2026-12-10T15:00:00.000Z", filledPrice: null, filledAt: null },
      },
      bars: { MU: [bar("2026-12-03", 690), bar("2026-12-04", 700), bar("2026-12-09", 770)], NVDA: [bar("2026-12-03", 131), bar("2026-12-09", 117)], SPY: [bar("2026-12-03", 600), bar("2026-12-04", 603), bar("2026-12-09", 606)] },
    });
    const out = String((await answerRead("get_trades", { stage: "all" }, frozenState({ at, reads, asOf: db }), hook, "c1"))?.value);
    // The cancel order is no proposal: two lines.
    const [mu, nvda, more] = out.split("\n");
    expect(more).toBeUndefined();
    // SPY from the Dec 3 close (the last before the 11:00 ET fill) to Dec 9's: +1.0%.
    expect(mu).toBe("MU · Buy 10 sh · Tech Leaders · proposed Dec 4 at $700.00 · approved Dec 4, filled at $704.00 · $770.00 at Dec 9's close, +9.4% since the fill; S&P +1.0% · approving it made $660.00 · id f1");
    expect(nvda).toContain("· declined · ");
  });

  it("at full, adds how it ended", async () => {
    expect(await text({ status: "REJECTED", detail: "full" })).toContain('declined: "Hold it."');
  });

  it("says how many more its limit left out", async () => {
    expect((await text({ status: "all", limit: 1 })).split("\n").slice(1)).toEqual(["1 more: narrow with since, until or ticker."]);
  });

  it("reads a date bound as New York's day, in summer time too", async () => {
    const july: RecordedRead = { toolName: "list_proposals", input: { status: "all" }, output: { data: { proposals: [
      { orderId: "j1", symbol: "MU", status: "FILLED", proposedAt: "2026-07-01T03:30:00.000Z" }, // 11:30 PM ET Jun 30
      { orderId: "j2", symbol: "MU", status: "FILLED", proposedAt: "2026-07-01T04:30:00.000Z" }, // 12:30 AM ET Jul 1
    ] } } };
    expect((await text({ status: "all", since: "2026-07-01" }, [july])).split("\n").map((l) => l.split(" · ").at(-1))).toEqual(["id j2"]);
  });
});

describe("get_positions' sold ones, recorded as read_trade_results, the S&P over each", () => {
  it("answers from the run's read of the closed trades, filtered by the call's, with the S&P over each one's days, in get_positions' lines", async () => {
    const trade = { analyst: "Tech Leaders", setup: "Breakout", direction: "LONG", entry: 100, close: 110, gainPct: 10, r: null, realizedPnl: null, closeReason: "STOP" };
    const read: RecordedRead = {
      toolName: "read_trade_results",
      input: { limit: 25 },
      output: { ok: true, summary: "2 trades", data: { results: { recent: [
        { ...trade, symbol: "MU", closedAt: "2026-12-08T21:30:00.000Z", daysHeld: 5 },
        { ...trade, symbol: "IOT", analyst: "Growth", closedAt: "2026-12-02T20:00:00.000Z", daysHeld: 3 },
      ] }, items: [{ kind: "ticker", ticker: "MU" }, { kind: "ticker", ticker: "IOT" }] } },
    };
    const asOf = fakeAsOf({ bars: { SPY: [bar("2026-12-02", 600), bar("2026-12-03", 600), bar("2026-12-08", 630)] } });
    const out = await answerRead("get_positions", { status: "sold", analyst: "tech leaders" }, frozenState({ at: new Date("2026-12-09T21:00:00Z"), reads: [read], asOf }), getPositions(ctx).toModelOutput as ModelHook, "c1");
    // The run's totals were of both trades: they go, and the first line says what is listed. SPY from the Dec 3 close (it was bought after the bell) to the Dec 8 close.
    // The old read kept no shares and no dollars, so the row has none.
    expect(out?.value).toBe(
      "1 position sold by tech leaders, from the run's read of 2.\nMU · sold · bought Dec 3 at $100.00, sold Dec 8 at $110.00, what it made isn't on record, held 5 days · S&P +5.0% over the same days · why it closed: stop · analyst Tech Leaders · playbook Breakout",
    );
  });
});

describe("get_stock_data for several stocks, from today's text and an old reports read (TOOLS.md PR 3)", () => {
  const textHook: ModelHook = ({ output }) => ({ type: "text", value: output });
  it("cuts each stock's part from a read of several, and adds a stock's recorded reports read after its data", async () => {
    const reads: RecordedRead[] = [
      { toolName: "get_stock_data", input: { tickers: ["MU", "NVDA"] }, output: "# $MU (Micron)\nMU text\n\n# $NVDA (NVIDIA)\nNVDA text" },
      { toolName: "get_earnings_data", input: { ticker: "NVDA" }, output: "NVDA reports" },
    ];
    const state = frozenState({ at: new Date(), reads });
    expect(await answerRead("get_stock_data", { tickers: ["NVDA"] }, state, textHook, "c1")).toEqual({ type: "text", value: "# $NVDA (NVIDIA)\nNVDA text\n\nNVDA reports" });
    expect(await answerRead("get_stock_data", { tickers: ["MU"] }, state, textHook, "c1")).toEqual({ type: "text", value: "# $MU (Micron)\nMU text" });
  });
});
