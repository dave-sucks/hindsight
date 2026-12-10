import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { answerRead, frozenState, passedAsOf, readsIn, rowsSentIn, type AsOf, type ModelHook, type RecordedRead } from "./frozen-reads";
import { sentFactToday } from "./todays-words";
import type { DayBar } from "@/lib/discovery/pick-grades";

const bar = (date: string, close: number): DayBar => ({ date, open: close, close });

/** A database as of a moment, from fixed rows. */
function fakeAsOf(o: { prices?: Record<string, number>; bars?: Record<string, DayBar[]>; changes?: Awaited<ReturnType<AsOf["statusChanges"]>> }): AsOf & { asked: string[][] } {
  const asked: string[][] = [];
  return {
    asked,
    proposedPrices: async (ids) => new Map(ids.flatMap((id) => (o.prices?.[id] != null ? [[id, o.prices[id]] as [string, number]] : []))),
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
    const out = await answerRead("get_theses", { status: ["PASSED"] }, frozenState({ at, reads: [], asOf }), undefined, "c1");
    expect((out?.value as { data: { passed: unknown[] } }).data.passed).toEqual([
      { ticker: "AXGN", thesis_id: "t1", status: "PASSED", on: "2026-12-01", why: "Too extended.", closeThen: 20, priceNow: 25, moveSince: 25, spSince: 2 },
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

describe("list_proposals, gained from the database as of the moment", () => {
  const at = new Date("2026-12-09T21:00:00Z");
  const all: RecordedRead = {
    toolName: "list_proposals",
    input: { status: "all", environment: "LIVE", limit: 100 },
    output: {
      ok: true,
      data: {
        proposals: [
          { orderId: "o1", symbol: "MU", intent: "EXIT", status: "EXPIRED", environment: "LIVE", proposedAt: "2026-12-04T15:00:00.000Z", position: { analystId: "a1", avgCost: 600, currentPrice: 690, priceIsLive: true, unrealizedPnl: 900, unrealizedPnlPct: 15 }, wouldRealizePnl: 900 },
          { orderId: "o2", symbol: "NVDA", intent: "EXIT", status: "AWAITING_APPROVAL", environment: "LIVE", proposedAt: "2026-12-07T15:00:00.000Z", position: { analystId: "a2" } },
          { orderId: "o3", symbol: "CSCO", intent: "ENTER", status: "AWAITING_APPROVAL", environment: "LIVE", proposedAt: "2026-12-10T15:00:00.000Z", position: { analystId: "a1" } },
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
  const proposals = async (input: Record<string, unknown>) => ((await answerRead("list_proposals", input, frozenState({ at, reads: [all], asOf }), undefined, "c1"))?.value as { data: { proposals: Array<Record<string, unknown>> } }).data.proposals;

  it("filters the run's read of every proposal by the call's filters, and drops one after the moment", async () => {
    expect((await proposals({ status: "all" })).map((p) => p.symbol)).toEqual(["MU", "NVDA"]);
    expect((await proposals({ status: "EXPIRED", ticker: "mu" })).map((p) => p.symbol)).toEqual(["MU"]);
    expect((await proposals({ status: "all", analyst_id: "a2" })).map((p) => p.symbol)).toEqual(["NVDA"]);
    expect((await proposals({ status: "all", since: "2026-12-05" })).map((p) => p.symbol)).toEqual(["NVDA"]);
  });

  it("gives each its price then, the last close at the moment, the move since and the S&P since", async () => {
    const [mu, nvda] = await proposals({ status: "all" });
    expect(mu).toMatchObject({ priceThen: 700, priceThenIs: "the proposal price", priceNow: 770, priceNowOn: "2026-12-09", moveSince: 10 });
    // SPY from the Dec 3 close (the last before the proposal, 10:00 ET Dec 4) to the Dec 9 close.
    expect(mu.spSince).toBe(1);
    expect(nvda).toMatchObject({ priceThen: 130, priceThenIs: "the last close before it; the proposal price wasn't saved", priceNow: 117, moveSince: -10 });
  });

  it("drops what the recording said as of its own time, beside the price now", async () => {
    const [mu] = await proposals({ status: "all" });
    expect(mu.position).toEqual({ analystId: "a1", avgCost: 600 });
    expect(mu).not.toHaveProperty("wouldRealizePnl");
  });

  it("says when the run's read stopped at its limit, so there may be more", async () => {
    const capped: RecordedRead = { ...all, input: { status: "all", limit: 3 } };
    const out = await answerRead("list_proposals", { status: "all", limit: 1 }, frozenState({ at, reads: [capped], asOf }), undefined, "c1");
    expect((out?.value as { summary: string }).summary).toBe("1 proposal (all); 1 or more more.");
  });

  it("reads a date bound as New York's day, in summer time too", async () => {
    const july: RecordedRead = { toolName: "list_proposals", input: { status: "all" }, output: { data: { proposals: [
      { orderId: "j1", symbol: "MU", status: "FILLED", proposedAt: "2026-07-01T03:30:00.000Z" }, // 11:30 PM ET Jun 30
      { orderId: "j2", symbol: "MU", status: "FILLED", proposedAt: "2026-07-01T04:30:00.000Z" }, // 12:30 AM ET Jul 1
    ] } } };
    const out = await answerRead("list_proposals", { status: "all", since: "2026-07-01" }, frozenState({ at, reads: [july], asOf }), undefined, "c1");
    expect((out?.value as { data: { proposals: Array<{ orderId: string }> } }).data.proposals.map((p) => p.orderId)).toEqual(["j2"]);
  });
});

describe("read_trade_results, the S&P over each trade", () => {
  it("adds the S&P over each trade's days to the run's reply, its trades filtered by the call's", async () => {
    const read: RecordedRead = {
      toolName: "read_trade_results",
      input: { limit: 25 },
      output: { ok: true, summary: "2 trades", data: { results: { recent: [
        { symbol: "MU", analyst: "Tech Leaders", closedAt: "2026-12-08T21:30:00.000Z", daysHeld: 5 },
        { symbol: "IOT", analyst: "Growth", closedAt: "2026-12-02T20:00:00.000Z", daysHeld: 3 },
      ] }, items: [{ kind: "ticker", ticker: "MU" }, { kind: "ticker", ticker: "IOT" }] } },
    };
    const asOf = fakeAsOf({ bars: { SPY: [bar("2026-12-02", 600), bar("2026-12-03", 600), bar("2026-12-08", 630)] } });
    const out = await answerRead("read_trade_results", { analyst: "tech leaders" }, frozenState({ at: new Date("2026-12-09T21:00:00Z"), reads: [read], asOf }), undefined, "c1");
    const data = (out?.value as { data: { results: { recent: Array<Record<string, unknown>> }; items: unknown[] } }).data;
    // SPY from the Dec 3 close (it was bought after the bell) to the Dec 8 close.
    expect(data.results.recent).toEqual([{ symbol: "MU", analyst: "Tech Leaders", closedAt: "2026-12-08T21:30:00.000Z", daysHeld: 5, spOver: 5 }]);
    expect(data.items).toEqual([{ kind: "ticker", ticker: "MU" }]);
    // The run's totals were of both trades: they go, and the summary says what is listed.
    expect(data.results).toEqual({ recent: data.results.recent });
    expect((out?.value as { summary: string }).summary).toBe("1 closed trade by tech leaders, from the run's read of 2.");
  });
});
