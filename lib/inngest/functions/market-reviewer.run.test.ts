/**
 * The Market Reviewer V1 is one model call with web search, a run Dave can
 * open: given its instructions, the book and its last digest, its reply is
 * the digest and its notes on the book's stocks, and the job saves both.
 * Through the job's own handler on the agent runner, with the doubled
 * database; OpenAI's Responses endpoint is stood in. The notes it saves are then read by the
 * real readers: get_theses (a run's list and what it reads) and the Activity
 * tab's loader. Made-up book, stand-in amounts.
 */
import { prismaDouble, replayTool, thesisRow, REPLAY_USER_ID, type PrismaDouble } from "@/lib/replay";

let db: PrismaDouble;
jest.mock("@/lib/prisma", () => ({
  get prisma() {
    return db;
  },
}));
const mockJob: { handler?: (ctx: unknown) => Promise<unknown>; sent: Array<{ name: string; data: Record<string, unknown> }> } = { sent: [] };
jest.mock("@/lib/inngest/client", () => ({
  inngest: {
    createFunction: (_c: unknown, _t: unknown, fn: (ctx: unknown) => Promise<unknown>) => ((mockJob.handler = fn), {}),
    send: async (e: { name: string; data: Record<string, unknown> }) => void mockJob.sent.push(e),
  },
}));
// The owner's account, for the Alpaca keys its get_theses reads with (ER-138).
jest.mock("@/lib/auth/account", () => ({ getOwnerUserId: async () => "user_owner", getAccountId: async () => "account_live" }));
// The one portfolio snapshot, stood in: made-up numbers, one holding.
jest.mock("@/lib/portfolio/load-snapshot", () => {
  const { buildSnapshot } = jest.requireActual("@/lib/portfolio/snapshot");
  const snapshot = buildSnapshot({
    day: "2026-11-10",
    live: false,
    at: "2026-11-11T01:00:00.000Z",
    cash: 40_000,
    contributed: 100_000,
    holdings: [{ ticker: "MU", shares: 10, avgCost: 600, price: 650, prevClose: 640, analyst: "Secular Compounder" }],
    trades: [],
    waiting: [],
  });
  return { loadPortfolioSnapshot: async () => snapshot };
});
// The market's vendors, stood in: stand-in closes for the index and sector funds and the book's two stocks, and a calendar with MU reporting.
jest.mock("@/lib/market-data/live-quote", () => {
  const { standinMarketQuotes } = jest.requireActual("@/lib/agent/__fixtures__/market-numbers-standin");
  const funds = standinMarketQuotes("2026-11-10T21:00:00Z");
  const close = (c: number) => ({ quote: { ...funds.SPY.quote, c, pc: c, d: 0, dp: 0, o: c, h: c, l: c } });
  const quotes = { ...funds, MU: close(650), ASML: close(1000) };
  return { getLiveQuotes: async (symbols: string[]) => Object.fromEntries(symbols.map((s) => [s, quotes[s] ?? { quote: null, error: "not stood in" }])) };
});
jest.mock("@/lib/agent/research-helpers", () => ({
  ...jest.requireActual("@/lib/agent/research-helpers"),
  finnhub: async (path: string) =>
    path.startsWith("/calendar/earnings")
      ? { data: jest.requireActual("@/lib/agent/__fixtures__/market-numbers-standin").STANDIN_CALENDAR }
      : path.startsWith("/company-news?symbol=MU")
        ? { data: [{ headline: "Micron (MU) raises its quarter's outlook", source: "Wire", datetime: Date.parse("2026-11-11T11:05:00Z") / 1000 }] }
        : path.startsWith("/company-news")
          ? { data: [] }
          : { data: null, error: "not stood in" },
}));
// EDGAR, stood in: no filing on the book this week.
// The funds board: a stand-in (expert review 1.14-10).
jest.mock("@/lib/market-data/funds-board", () => ({
  ...jest.requireActual("@/lib/market-data/funds-board"),
  loadFundsBoard: async () => jest.requireActual("@/lib/market-data/__fixtures__/funds-board-standin").STANDIN_FUNDS_BOARD,
}));
jest.mock("@/lib/market-data/sec-filings", () => ({ ...jest.requireActual("@/lib/market-data/sec-filings"), fetchBookFilings: async () => ({ byTicker: new Map() }) }));
/** OpenAI's Responses endpoint, stood in: the bodies it was sent, and its one reply (or a failure the API reports). */
const mockOpenAI = { bodies: [] as unknown[], reply: null as unknown, fails: null as string | null };
const realFetch = globalThis.fetch;
beforeAll(() => {
  process.env.OPENAI_API_KEY = "sk-test";
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    mockOpenAI.bodies.push(JSON.parse(String(init?.body)));
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    return mockOpenAI.fails ? json({ error: { message: mockOpenAI.fails, type: "invalid_request_error" } }, 400) : json(mockOpenAI.reply);
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

import "./market-reviewer";
import { writeMarketReview } from "@/lib/agent/market-reviewer/run";
import { viewOfRecord, type RequestRecord } from "@/lib/agent/run-requests";
import { loadActivityFeed } from "@/lib/thesis/activity-feed.server";
import { serializeFeedItem } from "@/lib/thesis/activity-feed";
import { titleSegments, toRow, type TimelineUpdate } from "@/components/agent/sheets/thesis-timeline-utils";
import { loadPortfolioSnapshot } from "@/lib/portfolio/load-snapshot";
import { snapshotText, type PortfolioSnapshot } from "@/lib/portfolio/snapshot";
import { STANDIN_SPY_ROW } from "@/lib/agent/__fixtures__/market-numbers-standin";

const ACCOUNT = "account_live";
/** Wed Nov 11, 7:30 AM ET. */
const AT = new Date("2026-11-11T12:30:00Z");
const DIGEST = [
  "### Market overview",
  "Stocks rebounded, led by technology ([Reuters](https://www.reuters.com/markets/us/example-rebound/)). My interpretation is relief on AI demand.",
  "### Upcoming events",
  "The producer price index is due Friday at 8:30 AM ET ([BLS](https://www.bls.gov/schedule/)).",
].join("\n\n");
/** Its notes: a high one on two stocks, a low one on one. */
const NOTES = [
  {
    tickers: ["MU", "ASML"],
    text: "New export rules cover memory tools sold to China ([Reuters](https://www.reuters.com/technology/example-export-rules/)). That cuts into the demand both stories rest on.",
    impact: "high",
    effect: "weaker",
  },
  { tickers: ["MU"], text: "A peer said memory prices held through October ([Bloomberg](https://www.bloomberg.com/news/example-memory-prices/)).", impact: "low", effect: "neutral" },
];
const REPLY = JSON.stringify({ digest: DIGEST, notes: NOTES });
/** A finished reply: two searches, then the reply's text (the digest and its notes as one JSON object). */
const reply = (over: Record<string, unknown> = {}, text = REPLY) => ({
  id: "resp_1",
  object: "response",
  created_at: 1_762_864_200,
  model: "gpt-5.4",
  status: "completed",
  incomplete_details: null,
  output: [
    { type: "web_search_call", id: "ws_1", status: "completed", action: { type: "search", query: "why stocks rose Nov 11 2026" } },
    { type: "web_search_call", id: "ws_2", status: "completed", action: { type: "search", query: "economic calendar November 2026 CPI PPI" } },
    { type: "message", id: "m_1", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] },
  ],
  usage: { input_tokens: 41_230, input_tokens_details: { cached_tokens: 0 }, output_tokens: 3_118, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 44_348 },
  ...over,
});
const inBook = (over: Record<string, unknown>) =>
  thesisRow({ userId: "user_owner", ...over, researchRun: { agentConfigId: "analyst_1", agentConfig: { name: "Secular Compounder", setupIds: [], accountId: ACCOUNT, tradingEnvironment: "LIVE" } } });

async function runTheJob(at = AT) {
  jest.setSystemTime(at);
  await mockJob.handler!({ step: { run: async (_name: string, fn: () => unknown) => fn() } });
  const rows = (db.store.runMessage ?? []) as Array<{ role: string; content: string }>;
  const requestRow = rows.find((r) => r.role === "request");
  const record = requestRow ? (JSON.parse(requestRow.content) as RequestRecord) : null;
  const threadRow = rows.find((r) => r.role === "thread");
  return {
    record,
    thread: threadRow ? String(threadRow.content) : "",
    runs: (db.store.researchRun ?? []) as Array<Record<string, unknown>>,
    // The write-ups (lib/agent/writeups.ts): the digests.
    digests: ((db.store.runEvent ?? []) as Array<Record<string, unknown>>).filter((e) => e.type === "writeup"),
    notes: (db.store.sharedNote ?? []) as Array<Record<string, unknown>>,
  };
}

beforeEach(() => {
  mockJob.sent = [];
  jest.useFakeTimers({ now: AT, doNotFake: ["setTimeout", "clearTimeout", "setImmediate", "nextTick", "queueMicrotask"] });
  mockOpenAI.bodies.length = 0;
  mockOpenAI.reply = reply();
  mockOpenAI.fails = null;
  db = prismaDouble({
    agentConfig: [{ id: "analyst_1", accountId: ACCOUNT, tradingEnvironment: "LIVE", enabled: true }],
    thesis: [
      inBook({ id: "t_mu", ticker: "MU", status: "HOLDING", coreBelief: "Micron compounds for years as high-bandwidth memory stays scarce. It keeps its price." }),
      inBook({ id: "t_asml", ticker: "ASML", status: "WATCHING", coreBelief: "ASML compounds as High-NA EUV ramps." }),
    ],
    tickerIndicators: [STANDIN_SPY_ROW],
    // Tuesday's digest, its write-up on Tuesday's run.
    runEvent: [{ id: "md_tue", runId: "run_tue", type: "writeup", title: "Market Reviewer write-up", message: "### Market overview\n\nStocks slipped on Tuesday.", createdAt: new Date("2026-11-10T12:40:00Z"), run: { accountId: ACCOUNT, environment: "LIVE", mode: "MARKET_REVIEWER" } }],
  });
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("the 7:30 Market Reviewer", () => {
  it("sends one request (its instructions, the book and its last digest, web search) and saves the reply as today's digest", async () => {
    const { record, thread, runs, digests, notes } = await runTheJob();

    // One call, nothing else.
    expect(mockOpenAI.bodies).toHaveLength(1);
    const body = mockOpenAI.bodies[0] as {
      model: string;
      input: [{ role: string; content: string }, { role: string; content: Array<{ type: string; text: string }> }];
      tools: unknown[];
      text: { format: { type: string; strict: boolean; schema: { properties: { notes: { items: { properties: { tickers: { items: { enum: string[] } } } } } } } } };
    };
    expect(body.model).toBe("gpt-5.4");
    // ER-138: its web search, and get_theses to open a stock a headline touches.
    expect(body.tools).toEqual([{ type: "web_search" }, expect.objectContaining({ type: "function", name: "get_theses" })]);
    // Its reply is one JSON object, and a note may name only the stocks in its first message.
    expect(body.text.format).toMatchObject({ type: "json_schema", name: "market_review", strict: true });
    expect([...body.text.format.schema.properties.notes.items.properties.tickers.items.enum].sort()).toEqual(["ASML", "MU"]);
    expect(body.input[0].content).toContain("## Notes\nYour reply's \"notes\" are saved on the stocks they name");
    // The AI SDK's roles, and its first message as a text part.
    // Its two calls come before its message: each a call and its reply.
    const message = body.input[body.input.length - 1] as { content: Array<{ type: string; text: string }> };
    expect(body.input.map((m) => m.role)).toEqual(["developer", undefined, undefined, undefined, undefined, "user"]);
    expect(message.content.map((p) => p.type)).toEqual(["input_text"]);
    const firstMessage = message.content[0].text;
    // It opens with its job, has no frame and no trade tool to be told not to use (expert review F1-37).
    expect(body.input[0].content).toMatch(/^Your digest is the desk's morning read of the whole market: what a trader needs to know before the open\./);
    expect(body.input[0].content).not.toMatch(/Market Intelligence Analyst|Do not make trades|My interpretation is/);
    expect(body.input[0].content).toContain("## How you write");
    expect(body.input[0].content).toContain("The market's numbers, read for you before your first message, have the index, sector and industry numbers to use, and the stock table each stock's next report: search the web for what moved them, not for the numbers.");
    expect(body.input[0].content).toContain("Carry over the dates in your last digest that are still ahead, and search the economic calendar only for the days after its last one.");
    // Read before its message: the market's numbers with the industry funds (get_market_context, in full), then its last digest whole, links and all (get_writeups).
    const callOutputs = (body.input as unknown as Array<{ type?: string; output?: string }>).filter((m) => m.type === "function_call_output").map((m) => m.output);
    expect(callOutputs).toEqual([
      [
        // The same numbers every agent's reads print: the stand-in closes and the regime from SPY's snapshot row; MU's coming report is on its line in the table (ER-150).
        "### Market numbers (as of Wed, Nov 11, 7:30 AM ET)",
        "- S&P 500 (SPY) $600.00 −0.50% · Nasdaq 100 (QQQ) $500.00 −0.99%, at Tuesday's close, Nov 10.",
        "- Market risk-on: SPY $603.00 is 2.2% over its 50-day ($590.00) and 7.7% over its 200-day ($560.00), as of Tuesday's close, Nov 10. That word says where the S&P sits against its 50-day and 200-day averages, and it changes weeks after the market turns: whether the market has turned is in the lines below.",
        "- How the S&P has traded since its low couldn't be read: the morning chart snapshot has no dated closes for SPY yet.",
        "- Sectors on the day, best to worst: XLU Utilities +1.20%, XLE Energy +0.80%, XLV Health Care +0.50%, XLP Consumer Staples +0.30%, XLRE Real Estate +0.10%, XLB Materials −0.10%, XLI Industrials −0.30%, XLF Financials −0.40%, XLC Communication Services −0.60%, XLY Consumer Discretionary −0.90%, XLK Information Technology −1.40%.",
        "- The sector funds against their 50-day average couldn't be read: none is in the morning chart snapshot.",
        "- The sector funds over 3 months couldn't be read: none is in the morning chart snapshot.",
        "- VIXY, a fund of VIX futures (not the VIX itself): +3.09% on the day.",
        "",
        // Expert review 1.14-10: the funds board (a stand-in), the industry funds under the market's heading (ER-150).
        "### Industries against the S&P",
        "Each industry fund, by its 3-month return minus the S&P's, in points, best to worst, as of the close on Tue Nov 10.",
        "- Semiconductors & Semiconductor Equipment (SMH, industry) +12.4",
        "- Biotechnology (XBI, industry) −3.2",
      ].join("\n"),
      ["## Market Reviewer's write-up", "Written Tue, Nov 10:", "", "### Market overview", "", "Stocks slipped on Tuesday."].join("\n"),
    ]);
    // Its first message: the date line, the portfolio snapshot's own text (as every agent's Market and portfolio
    // reads print it), the stock table (a line a stock, ER-138), the book's headlines since the last close
    // (no report or filing this week, so no week), then its notes (none yet). Nothing else.
    const snapshot = (await loadPortfolioSnapshot({ accountId: ACCOUNT, environment: "LIVE" })) as PortfolioSnapshot;
    expect(firstMessage).toBe(
      [
        "Wed, Nov 11, 2026, 7:30 AM ET, the LIVE account.",
        "",
        "## Market and portfolio",
        "",
        "### Portfolio snapshot",
        snapshotText(snapshot),
        "",
        // ER-138: the stock table, a line a stock, where the cases were; the Reviewer opens a stock's belief and KPIs with get_theses.
        "## The stock table",
        "Each thesis a line, the same columns whatever its status: the ones we hold first, then the ones we watch (promoted: just moved from paper to live), then any passed on or retired, each sorted by the day's move, biggest rise first. Prices as of Tue, Nov 10, 4:00 PM ET; Day and Volume are that session's, Volume against its 20-day normal. Situation: why the stock is in front of its analyst now; — is a quiet stock. Shares, Cost, Gain: the shares we hold, what we paid a share and the gain from it. Position: what it is worth, the gain and the day's move in dollars, its share of the account and the high since we bought; on a stock we don't hold, its last sale and what it made. Since: the day we first bought it, the watch began or it ended; Move since: the price's move from that day's price; S&P same days: the S&P over those days. Triggers: the stock's own, each with where its line is today and how far the price has to move to reach it; \"met now\": the whole trigger is true at today's price; \"reached\": the price is there, and the rest isn't true or couldn't be read.",
        "Theses (2)",
        "Stock | Status | Price | Day | Since | Move since | S&P same days | Shares | Cost | Gain | Triggers | Situation | Waiting for you | Volume | 5-day | vs S&P, 1-month | vs S&P, 3-month | vs 21-day | vs 50-day | Off 52w high | Mkt cap | Next report | Position | Analyst | Playbook | Industry | Outlook | Conviction",
        "MU | held | $650.00 | +0.0% | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | Nov 17 · 6d | — | Secular Compounder | Base breakout | not classified | bullish | medium",
        "ASML | watch | $1,000.00 | +0.0% | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — | Nov 16 · 5d | — | Secular Compounder | Base breakout | not classified | bullish | medium",
        "",
        // Expert review 5.8-2: each stock's headlines since the prior close that name it, the stocks with none counted in one line.
        "## Headlines on our stocks since the last close",
        "News since the close on Tue Nov 10 (4:00 PM ET) whose title names the company, up to 3 a stock, newest first.",
        "- MU: Micron (MU) raises its quarter's outlook (Wire, Wed 6:05 AM)",
        "1 stock more had none.",
        "",
        "## Your notes in the last 5 days",
        "- none",
      ].join("\n"),
    );

    // A read-only run for the account, closed COMPLETE, its request kept exactly as sent.
    expect(runs).toEqual([expect.objectContaining({ mode: "MARKET_REVIEWER", accountId: ACCOUNT, environment: "LIVE", userId: "user_owner", status: "COMPLETE" })]);
    expect(runs[0].parameters).toEqual({ date: "2026-11-11", model: "gpt-5.4", tokenUsage: expect.objectContaining({ input: 41_230, output: 3_118, requests: 1, model: "gpt-5.4" }) });
    expect(record!.requests).toEqual([mockOpenAI.bodies[0]]);
    expect(record!.error).toBeUndefined();

    // Context shows each part the agent engine built, by name and in the Framework page's color, then its one tool; the parts add up to what was sent.
    const view = viewOfRecord(record!);
    expect(view.categories.map((c) => [c.group, c.name, c.part])).toEqual([
      ["Instructions", "Its instructions (market-reviewer.md)", "job"],
      // Its calls, read before the model started: the market, then its last digest.
      ["Message", "Read before it started", "read"],
      ["Message", "Read before it started", "read"],
      ["Context", "The date and account", "read"],
      ["Context", "The portfolio", "portfolio"],
      ["Context", "Our stocks", "read"],
      ["Context", "Headlines on our stocks", "read"],
      ["Context", "The Market Reviewer's notes", "read"],
      ["Tools", "Tool menu", "tools"],
    ]);
    const sent = (from: number, to: number) => view.categories.slice(from, to).map((c) => c.sections[0].text).join("\n\n");
    // Its instructions are its own words and the one file they import, each a section (expert review F1-37).
    expect(view.categories[0].sections.map((c) => c.label)).toEqual(["market-reviewer.md", "@reading-stocks.md", "market-reviewer.md", "@how-you-write.md"]);
    expect(view.categories[0].sections.map((c) => c.text).join("")).toBe(body.input[0].content);
    expect(view.categories.slice(1, 3).map((c) => c.sections[0].text)).toEqual(callOutputs);
    expect(sent(3, 8)).toBe(firstMessage);
    expect(view.categories[8].sections.map((s) => s.label)).toEqual(["web_search", "get_theses"]);

    // The run page: the day, then what it searched and the tokens, the digest, and each note under a title.
    expect(thread).toContain("Searched the web 2 times: “why stocks rose Nov 11 2026” · “economic calendar November 2026 CPI PPI”. Tokens: 41,230 in, 3,118 out.");
    expect(thread).toContain("Stocks rebounded, led by technology");
    expect(thread).toContain("**Note on MU, ASML · high · weaker**");
    expect(thread).not.toContain("flagged for review");
    expect(thread).toContain("**Note on MU · low · neutral**");

    // Today's digest is the digest, as written, its write-up on its run.
    const today = digests.find((d) => d.runId === runs[0].id)!;
    expect(today).toMatchObject({ type: "writeup", title: "Market Reviewer write-up", message: DIGEST });

    // Each note is saved on its stocks by the Market Reviewer, with its run, its two fields and each stock's price then. None is pinned; the saved high note starts the check of the triggers that watch notes, once.
    expect(notes).toEqual([
      expect.objectContaining({ userId: "user_owner", author: "MARKET_REVIEWER", runId: runs[0].id, audience: "STOCKS", tickers: ["MU", "ASML"], body: NOTES[0].text, impact: "high", effect: "weaker", pinnedUntil: null, prices: { MU: 650, ASML: 1000 } }),
      expect.objectContaining({ userId: "user_owner", author: "MARKET_REVIEWER", runId: runs[0].id, audience: "STOCKS", tickers: ["MU"], body: NOTES[1].text, impact: "low", effect: "neutral", pinnedUntil: null, prices: { MU: 650 } }),
    ]);
    expect(mockJob.sent.filter((e) => e.name === "app/market-notes.saved")).toEqual([{ name: "app/market-notes.saved", data: { runId: runs[0].id, high: 1 } }]);
  });

  it("its first message carries its own notes of the last 5 days, newest first, each in a line", async () => {
    const reviewerNote = (id: string, daysAgo: number, over: Record<string, unknown>) => ({
      id, userId: "user_owner", author: "MARKET_REVIEWER", runId: "run_earlier", audience: "STOCKS", analystId: null, eventDate: null, pinnedUntil: null,
      createdAt: new Date(AT.getTime() - daysAgo * 86_400_000), ...over,
    });
    db.store.sharedNote = [
      reviewerNote("n_mon", 2, { tickers: ["MU", "ASML"], impact: "high", effect: "weaker", body: `New export rules cover memory tools sold to China, ${"and the list of tools named in the rule runs long ".repeat(3)}. The rest.` }),
      reviewerNote("n_tue", 1, { tickers: ["MU"], impact: "low", effect: "neutral", body: "A peer said memory prices held through October. More detail." }),
      reviewerNote("n_old", 6, { tickers: ["MU"], impact: "medium", effect: "stronger", body: "Older than five days." }),
      reviewerNote("n_owner", 1, { author: "OWNER", tickers: ["MU"], impact: null, effect: null, body: "The owner's own note." }),
      reviewerNote("n_other", 1, { userId: "someone_else", tickers: ["MU"], impact: "high", effect: "weaker", body: "Another user's book." }),
    ];
    const review = await writeMarketReview({ accountId: ACCOUNT, environment: "LIVE", userId: "user_owner" }, { now: AT });
    const first = review.run.request.message;
    expect(first.split("## Your notes in the last 5 days\n")[1]).toBe(
      [
        "- Tue Nov 10 · MU · low · neutral · A peer said memory prices held through October.",
        `- Mon Nov 9 · MU, ASML · high · weaker · ${`New export rules cover memory tools sold to China, ${"and the list of tools named in the rule runs long ".repeat(3)}`.slice(0, 160).trimEnd()}…`,
      ].join("\n"),
    );
    expect(review.run.request.instructions).toContain(
      "a story you already noted gets a new note only when something new happened, and the note opens with what is new.",
    );
  });

  it("a note puts no stock on a run's list, and every note, the high one too, is a titled line in each stock's Activity and in what a review reads", async () => {
    const { notes } = await runTheJob();
    // The database stamps createdAt on insert; the double doesn't, so the save time is set here, a second apart.
    notes.forEach((n, i) => (n.createdAt = new Date(AT.getTime() + i * 1000)));

    // The Activity tab's loader, titled by the tab's own grammar: newest first, the paragraph the model's text, the price MU's when written.
    const feed = await loadActivityFeed({ id: "t_mu", ticker: "MU", createdAt: new Date("2026-10-01T00:00:00Z"), closedAt: null, invalidatedAt: null, analystId: "analyst_1" }, 40);
    const lines = feed.filter((i) => i.type === "SHARED_NOTE");
    // The Market Reviewer's note is the news, with its effect said on the thesis on the line under the title (a neutral note leaves it unchanged).
    expect(lines.map((i) => [titleSegments(serializeFeedItem(i) as unknown as TimelineUpdate), i.rationale, i.priceAtTime])).toEqual([
      [expect.objectContaining({ primary: "News", secondary: "by the Market Reviewer" }), NOTES[1].text, 650],
      [expect.objectContaining({ primary: "News", secondary: "by the Market Reviewer" }), NOTES[0].text, 650],
    ]);
    expect(lines.map((i) => toRow({ kind: "event", row: serializeFeedItem(i) as unknown as TimelineUpdate }).moved)).toEqual(["Thesis unchanged", "Thesis weaker"]);
    // On ASML's Activity the same note carries ASML's price.
    const asml = await loadActivityFeed({ id: "t_asml", ticker: "ASML", createdAt: new Date("2026-10-01T00:00:00Z"), closedAt: null, invalidatedAt: null, analystId: "analyst_1" }, 40);
    expect(asml.filter((i) => i.type === "SHARED_NOTE").map((i) => i.priceAtTime)).toEqual([1000]);
    // As the tab draws them: the flame after the title on the high one only.
    expect(lines.map((i) => toRow({ kind: "event", row: serializeFeedItem(i) as unknown as TimelineUpdate })).map((r) => r.hot)).toEqual([false, true]);

    // The next run's read (get_theses), on the same two stocks as quiet watches.
    jest.useFakeTimers({ now: new Date(AT.getTime() + 60_000), doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance"] });
    const watch = (id: string, ticker: string) =>
      thesisRow({
        id, ticker, status: "WATCHING", direction: null, horizon: "COMPOUNDER", setupId: null,
        coreBelief: null, kpis: [], bullCase: null, bearCase: null, scoring: null, conviction: null, convictionRationale: null,
        entryPrice: null, targetPrice: null, stopLoss: null, researchUpdatedAt: null, createdAt: new Date("2026-10-01T00:00:00Z"), lastReviewedAt: null,
        triggers: [{ id: `wake_${ticker}`, action: "REVIEW", source: "AGENT", predicate: { watch: "price", is: "below", value: 1 }, rationale: "r"}],
      });
    const seed = { thesis: [watch("t_mu", "MU"), watch("t_asml", "ASML")], sharedNote: notes.map((n) => ({ ...n, userId: REPLAY_USER_ID })) };
    // This file's own database mock (for the job) answers before the replay's, so it holds the replay's seed.
    db = prismaDouble(seed as never);
    const { result, crashed } = await replayTool("get-theses", "getTheses", { seed: seed as never, args: { tickers: ["MU", "ASML"] }, ctx: { runMode: "MORNING_PLAN" }, quotes: { MU: 650, ASML: 1000 } });
    expect(crashed).toBe(false);
    // Each stock's thesis, beside its line in the read's one list.
    type Read = { thesis?: { id: string; situations: string[]; context: string } };
    const rows = ((result as unknown as { data: { stocks?: { rows: Read[] } } }).data.stocks?.rows ?? []).flatMap((r) => (r.thesis ? [r.thesis] : []));
    const mu = rows.find((t) => t.id === "t_mu")!;
    // Neither stock is in a situation because of a note.
    expect([mu.situations, rows.find((t) => t.id === "t_asml")?.situations]).toEqual([[], []]);
    // Both notes are among MU's newest lines; nothing is pinned above them.
    expect(mu.context).not.toContain("PINNED");
    expect(mu.context).toContain("News by the Market Reviewer, Nov 11, 7:30 AM at $650.00: high impact, weaker. New export rules");
    // The low note is background: on the Activity tab, not in what a review reads.
    expect(mu.context).not.toContain("A peer said");
  });

  it("a note that doesn't save leaves the digest saved and the run COMPLETE", async () => {
    const notesTable = db.sharedNote as { create: (a: Record<string, unknown>) => Promise<unknown> };
    const create = notesTable.create;
    notesTable.create = async (a) => {
      if ((a.data as { impact?: string }).impact === "high") throw new Error("connection reset");
      return create(a);
    };
    const { runs, digests, notes } = await runTheJob();
    expect(runs[0].status).toBe("COMPLETE");
    expect(digests.map((d) => d.message)).toContain(DIGEST);
    expect(notes.map((n) => n.impact)).toEqual(["low"]);
  });

  it("a reply that isn't the digest and its notes saves nothing, and says so", async () => {
    mockOpenAI.reply = reply({}, DIGEST);
    const { runs, digests, notes } = await runTheJob();
    expect(runs[0].status).toBe("FAILED");
    expect((runs[0].parameters as { error?: string }).error).toBe("The reply wasn't the shape asked for.");
    expect(digests).toHaveLength(1);
    expect(notes).toEqual([]);
  });

  it("a reply cut off at its limit saves nothing, and the run closes FAILED saying why", async () => {
    mockOpenAI.reply = reply({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" } });
    const { runs, digests } = await runTheJob();
    expect(runs[0].status).toBe("FAILED");
    expect((runs[0].parameters as { error?: string }).error).toBe("The reply was cut off at its limit.");
    expect(digests).toHaveLength(1);
  });

  it("a call that fails saves nothing; its record keeps the request and the run keeps the error", async () => {
    mockOpenAI.fails = "The model is overloaded.";
    const { record, runs, digests } = await runTheJob();
    expect(runs[0].status).toBe("FAILED");
    expect((runs[0].parameters as { error?: string }).error).toBe("The model is overloaded.");
    expect(record!.requests).toEqual([mockOpenAI.bodies[0]]);
    expect(digests).toHaveLength(1);
  });

  it("writes nothing on a market holiday", async () => {
    await runTheJob(new Date("2026-11-26T12:30:00Z")); // Thanksgiving
    expect(db.store.researchRun ?? []).toEqual([]);
    expect(mockOpenAI.bodies).toEqual([]);
  });
});
