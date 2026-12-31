/**
 * work-inputs.replay.test.ts — one feed: get_stocks and the runner's
 * work-list check read the same seed through the same loader, so the check owes exactly the
 * stocks the read listed: an inherited clock and an unprotected gain too.
 *
 * Four stocks, one analyst whose rule is a 7-day review:
 *   AAA — held, its floor fired this morning and nothing answered it.
 *   BBB — watched, its own 7-day clock 10 days past.
 *   CCC — held, no clock of its own: only the analyst's is due (a watched
 *         stock never inherits a clock). A floor under the price, so the
 *         clock is its lead.
 *   DDD — held, up 40% with no floor under it: no working floor leads, the
 *         unprotected gain behind it (expert review 3.5-1).
 */
import { tool } from "ai";
import { z } from "zod";
import { replayWorkList } from "@/lib/replay/replay";
import { replayTool, thesisRow, positionRow, openingOrderRow, thesisUpdateRow, agentConfigRow, REPLAY_ANALYST_ID, REPLAY_RUN_ID } from "@/lib/replay";
// The work list's read, at a row's depth, as the morning run's up-front call asks it (BOOK_READ).
import { BOOK_READ, MORNING_RUN } from "@/lib/agent/engine/agents/morning-run";
import { morningMessage, morningRunRequest } from "@/lib/agent/system-prompt";
import { thesesIn } from "@/lib/agent/stock-table";

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const FLOOR_ID = "floor-aaa";
const rung = (id: string, action: string, predicate: unknown, cooldownDays = 1) => ({ id, action, predicate, rationale: "r", cooldownDays, source: "AGENT" });
const clock = (id: string) => rung(id, "REVIEW", { watch: "repeat", value: 7 }, 7);

const seed = () => ({
  researchRun: [{ id: REPLAY_RUN_ID, status: "RUNNING", mode: "MORNING_PLAN", agentConfigId: REPLAY_ANALYST_ID, parameters: {}, startedAt: ago(0.1), completedAt: null }],
  runEvent: [{ id: "ev", runId: REPLAY_RUN_ID, type: "run_summary", title: "Run summary", message: "Reviewed the book.", payload: {}, createdAt: new Date() }],
  agentConfig: [agentConfigRow({ triggers: [clock("analyst-clock")] })],
  thesis: [
    thesisRow({ id: "t_aaa", ticker: "AAA", status: "HOLDING", lastReviewedAt: ago(1), researchUpdatedAt: ago(1), triggers: [rung(FLOOR_ID, "EXIT", { watch: "price", is: "below", value: 95 })] }),
    thesisRow({ id: "t_bbb", ticker: "BBB", status: "WATCHING", lastReviewedAt: ago(10), researchUpdatedAt: ago(1), triggers: [clock("own-clock")] }),
    thesisRow({ id: "t_ccc", ticker: "CCC", status: "HOLDING", lastReviewedAt: ago(10), researchUpdatedAt: ago(1), triggers: [rung("floor-ccc", "EXIT", { watch: "price", is: "below", value: 19 })] }),
    thesisRow({ id: "t_ddd", ticker: "DDD", status: "HOLDING", lastReviewedAt: ago(1), researchUpdatedAt: ago(1), triggers: [] }),
  ],
  position: [
    positionRow({ id: "pos_aaa", symbol: "AAA", avgCost: 100, quantity: 10, openedAt: ago(20) }),
    positionRow({ id: "pos_ccc", symbol: "CCC", avgCost: 20, quantity: 10, openedAt: ago(20) }),
    positionRow({ id: "pos_ddd", symbol: "DDD", avgCost: 50, quantity: 10, openedAt: ago(20) }),
  ],
  // Its opening order names its thesis, as every position's does (the one link, lib/trading/position-thesis.ts).
  order: [
    openingOrderRow(positionRow({ id: "pos_aaa", symbol: "AAA", avgCost: 100, quantity: 10, openedAt: ago(20) }), "t_aaa"),
    openingOrderRow(positionRow({ id: "pos_ccc", symbol: "CCC", avgCost: 20, quantity: 10, openedAt: ago(20) }), "t_ccc"),
    openingOrderRow(positionRow({ id: "pos_ddd", symbol: "DDD", avgCost: 50, quantity: 10, openedAt: ago(20) }), "t_ddd"),
  ],
  thesisUpdate: [thesisUpdateRow({ id: "fire", thesisId: "t_aaa", type: "TRIGGER_FIRED", triggerId: FLOOR_ID, runId: null, timestamp: ago(0.05) })],
});
const QUOTES = { AAA: 91, BBB: 40, CCC: 20, DDD: 70 };

describe("one feed: the read and the work-list check", () => {
  it("get_stocks leads each stock with its flag", async () => {
    const { result, crashed } = await replayTool("get-stocks", "getStocks", { seed: seed(), args: BOOK_READ, quotes: QUOTES });
    expect(crashed).toBe(false);
    const rows = thesesIn(result.data) as unknown as Array<{ ticker: string; needsAction?: { kind: string } | null }>;
    const lead = Object.fromEntries(rows.map((r) => [r.ticker, r.needsAction?.kind ?? null]));
    expect(lead).toEqual({ AAA: "TRIGGER_FIRED", BBB: "REVIEW_DUE", CCC: "REVIEW_DUE", DDD: "FLOOR_TOO_FAR" });
  });

  it("the work-list check owes every stock the read listed: the fire, both clocks and the gain", async () => {
    const read = await replayTool("get-stocks", "getStocks", { seed: seed(), args: BOOK_READ, quotes: QUOTES });
    const listed = (thesesIn(read.result.data) as unknown as Array<{ ticker: string }>).map((r) => r.ticker).sort();
    const check = await replayWorkList({ seed: seed(), quotes: QUOTES });
    expect(check.failed).toBeNull();
    const owed = [...check.owed].sort();
    const { db } = check;
    expect(owed).toEqual(listed);
    expect(owed).toEqual(["AAA", "BBB", "CCC", "DDD"]);
    expect(db.store.researchRun[0].status).toBe("RUNNING");
  });

  // The Secular Compounder on 2026-12-21: GEV and ICE were on its work list, its message named only EME (at its 50-day
  // average), and it stopped without answering either.
  it("the run's first message names every stock the read listed, each with why, and the buy price reached beside them", async () => {
    const book = (await replayTool("get-stocks", "getStocks", { seed: seed(), args: BOOK_READ, quotes: QUOTES })).result;
    const listed = (thesesIn(book.data) as unknown as Array<{ ticker: string }>).map((r) => r.ticker);
    const message = async (work: unknown) => {
      const read = (tool: string, input: unknown) => (tool === "get_stocks" && (input as { situation?: unknown }).situation ? work : { ok: true, summary: "Read." });
      const toolset = Object.fromEntries((MORNING_RUN.calls ?? []).map((c) => [c.tool, tool({ inputSchema: z.object({}).passthrough(), execute: async (input) => read(c.tool, input) })]));
      const subject = { kind: "analyst", userId: "u", accountId: "a", environment: "LIVE", analystId: REPLAY_ANALYST_ID } as const;
      return (await morningRunRequest({ subject, now: new Date(), toolset: toolset as never }, { triggersMatchingNow: [{ ticker: "EME", action: "ENTER" }] } as never)).message;
    };
    const said = await message(book);
    const line = said.match(/^Your work list this morning: (.+)\.$/m)?.[1].split("; ") ?? [];
    expect(line.map((s) => s.split(" ")[0])).toEqual(listed);
    expect(line).toEqual(expect.arrayContaining(["AAA (possible sell)", "BBB (review)", "DDD (floor to fix)"]));
    expect(said).toContain("Watched stocks at their buy price this morning: EME.");
    // A read that failed, or found none, puts no list in the message: it is never said to be empty.
    for (const none of [{ ok: false, error: "timeout" }, { ok: true, summary: "No theses match those filters.", data: { count: 0 } }]) expect(await message(none)).not.toContain("work list");
  });

  // Dec 23 to 30, 2026: 9 morning runs were given a list, and 1 of their 79 other watches got an answer.
  it("the message names every other stock it watches, from its book's lines: none it holds, none on the work list, none passed on", async () => {
    const quietWatch = (ticker: string, more: Record<string, unknown> = {}) =>
      thesisRow({ id: `t_${ticker}`, ticker, status: "WATCHING", lastReviewedAt: ago(1), researchUpdatedAt: ago(1), triggers: [rung(`buy-${ticker}`, "ENTER", { watch: "price", is: "below", value: 5 })], ...more });
    const book = { ...seed(), thesis: [...seed().thesis, quietWatch("QQZ"), quietWatch("EEE"), quietWatch("PPP", { status: "PASSED" })] };
    const quotes = { ...QUOTES, QQZ: 10, EEE: 10, PPP: 10 };
    const read = async (args: Record<string, unknown>) => (await replayTool("get-stocks", "getStocks", { seed: book, args, quotes })).result;
    const [lines, work] = [await read({ detail: "line" }), await read(BOOK_READ)];
    const message = (given: { lines: unknown; work: unknown }) =>
      morningMessage({ triggersMatchingNow: [] } as never, [
        { tool: "get_stocks", input: { detail: "line" }, output: given.lines },
        { tool: "get_stocks", input: BOOK_READ, output: given.work },
      ] as never);
    expect(message({ lines, work })).toMatch(/^Your other watches: EEE, QQZ\.$/m);
    // A book that couldn't be read names none, rather than saying there are none.
    expect(message({ lines: { ok: false, error: "timeout" }, work })).not.toContain("other watches");
  });

  it("every read of our stocks is this analyst's; a page that takes only the instructions gives no calls, and none is made", async () => {
    const made: Array<[string, Record<string, unknown>]> = [];
    const toolset = Object.fromEntries((MORNING_RUN.calls ?? []).map((c) => [c.tool, tool({ inputSchema: z.object({}).passthrough(), execute: async (input) => (made.push([c.tool, input]), { ok: true, summary: "Read." }) })]));
    const subject = { kind: "analyst", userId: "u", accountId: "a", environment: "LIVE", analystId: REPLAY_ANALYST_ID } as const;
    const request = (given: { calls?: [] }) => morningRunRequest({ subject, now: new Date(), toolset: toolset as never, ...given }, { triggersMatchingNow: [] } as never);
    const page = await request({ calls: [] });
    expect(made).toEqual([]);
    const run = await request({});
    expect(page.instructions).toBe(run.instructions);
    const ofStocks = made.filter(([name]) => name === "get_stocks").map(([, input]) => input.analyst);
    expect(ofStocks).toEqual([REPLAY_ANALYST_ID, REPLAY_ANALYST_ID, REPLAY_ANALYST_ID]);
  });
});

/** One instant for the whole file, so its date is the same in the feed and in the check. */
const OLD_STORY = ago(6.5);

/** Alpaca's stories on a stock: one an hour ago, one six and a half days ago, and one from before the week. */
const storiesOn = (t: string) =>
  ([[`${t} wins a contract`, ago(1 / 24)], [`${t} is upgraded`, OLD_STORY], [`${t} opens a plant`, ago(8)]] as const).map(([headline, at]) => ({ headline, summary: "", source: "Wire", url: "", created_at: at.toISOString(), symbols: [t] }));

describe("the morning run's headlines, read before it starts", () => {
  const asked: string[] = [];
  // A quiet stock beside the four: watched, looked at yesterday, its buy far below the price.
  const quiet = thesisRow({ id: "t_qqz", ticker: "QQZ", status: "WATCHING", lastReviewedAt: ago(1), researchUpdatedAt: ago(1), triggers: [clock("qqz-clock"), rung("buy-qqz", "ENTER", { watch: "price", is: "below", value: 5 })] });
  const book = () => ({ seed: { ...seed(), thesis: [...seed().thesis, quiet] }, quotes: { ...QUOTES, QQZ: 10 } });
  const news = (args: Record<string, unknown>) =>
    replayTool("get-news", "getNews", {
      ...book(),
      args,
      stories: (symbols, start) => {
        asked.push(...symbols);
        return symbols.flatMap(storiesOn).filter((x) => new Date(x.created_at) > start);
      },
    });
  const call = (MORNING_RUN.calls ?? []).find((c) => c.tool === "get_news")!.input as Record<string, unknown>;

  it("the week's headlines on exactly the stocks its read listed, an old one with its date", async () => {
    const read = (await replayTool("get-stocks", "getStocks", { ...book(), args: BOOK_READ })).result;
    const listed = (thesesIn(read.data) as unknown as Array<{ ticker: string }>).map((r) => r.ticker);
    expect([...listed].sort()).toEqual(["AAA", "BBB", "CCC", "DDD"]);
    asked.length = 0;
    const { modelSaw, crashed } = await news(call);
    expect(crashed).toBe(false);
    expect([...asked].sort()).toEqual([...listed].sort());
    const text = String(modelSaw);
    const month = OLD_STORY.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
    for (const t of listed) {
      const line = text.split("\n").find((l) => l.startsWith(`- ${t}: `))!;
      expect(line).toContain(`${t} wins a contract (Wire, `);
      // Over six days old, its weekday could be read as this week's.
      expect(line).toMatch(new RegExp(`${t} is upgraded \\(Wire, \\w{3} ${month} `));
      expect(line).not.toContain("opens a plant");
    }
  });

  it("a name that is no situation is refused with the names there are, and a time that is none with the three ways to give one", async () => {
    expect(String((await news({ situation: ["on fire"] })).modelSaw)).toMatch(/^No situation is named on fire\. The situations: .*review/);
    expect(String((await news({ tickers: ["AAA"], since: "last week" })).modelSaw)).toContain("or days back, like 7d");
  });
});

/**
 * The day's move. A trigger on it reads the quote's own change on the day;
 * the read used to pass 0, so it was never true now on any surface that
 * shares the loader. MU 10-07: "Review if up 4% from yesterday's close".
 */
describe("a trigger on the day's move reads the day's change", () => {
  const dayMoveSeed = () => ({
    ...seed(),
    thesis: [thesisRow({ id: "t_eee", ticker: "EEE", status: "HOLDING", lastReviewedAt: ago(1), researchUpdatedAt: ago(1), triggers: [rung("day-up", "REVIEW", { watch: "move", is: "above", value: 4, variable: "prev_close" }), rung("floor-eee", "EXIT", { watch: "price", is: "below", value: 95 })] })],
    position: [positionRow({ id: "pos_eee", symbol: "EEE", avgCost: 100, quantity: 10, openedAt: ago(20) })],
    thesisUpdate: [],
  });
  /** The live quote, up `dp` percent on the day from a $100 close. */
  const upOnTheDay = (dp: number) => ({
    "@/lib/market-data/live-quote": () => {
      const real = jest.requireActual("@/lib/market-data/live-quote") as typeof import("@/lib/market-data/live-quote");
      return {
        ...real,
        getLiveQuotes: async (tickers: string[]) =>
          Object.fromEntries(tickers.map((t) => [t, { quote: { c: 100 + dp, t: Math.floor(Date.now() / 1000), pc: 100, d: dp, dp, o: 100, h: 100 + dp, l: 100, source: "alpaca" as const } }])),
      };
    },
  });
  const leadOn = async (dp: number) => {
    const { result, crashed } = await replayTool("get-stocks", "getStocks", { seed: dayMoveSeed(), args: BOOK_READ, quotes: { EEE: 100 + dp }, mocks: upOnTheDay(dp) });
    expect(crashed).toBe(false);
    const row = (thesesIn(result.data) as unknown as Array<{ ticker: string; needsAction?: { kind: string; triggerId?: string } | null }>).find((r) => r.ticker === "EEE");
    return row?.needsAction ?? null;
  };

  it("up 5% on the day: the trigger is true now in the read", async () => {
    expect(await leadOn(5)).toMatchObject({ kind: "TRIGGER_MATCHING_NOW", triggerId: "day-up" });
  });

  it("up 1%: nothing is true", async () => {
    expect(await leadOn(1)).toBeNull();
  });

  it("the work-list check owes it, as the stock's own trigger", async () => {
    const { owed, failed } = await replayWorkList({ seed: dayMoveSeed(), quotes: { EEE: 105 }, mocks: upOnTheDay(5) });
    expect(failed).toBeNull();
    expect(owed).toEqual(["EEE"]);
  });
});
