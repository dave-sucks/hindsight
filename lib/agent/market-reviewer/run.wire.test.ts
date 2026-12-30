/**
 * The Market Reviewer's model call as it goes over the wire: the HTTP body
 * its run sends (its web search and its reply's format with it), and what
 * the run keeps about the call, from fixed inputs. Kept as a golden file.
 * `UPDATE_WIRE=1` rewrites it.
 *
 * Written first from the direct OpenAI call, then rewritten when the
 * Reviewer moved onto the agent runner. The text the model reads is the
 * same, and so are its search, its reply's schema and its budget; the body
 * differs from the direct call in six places, all the AI SDK's or the
 * runner's:
 *   1. The instructions go as role "developer", not "system" (the SDK's role
 *      for a gpt-5 model, what every agent on the runner sends).
 *   2. The first message's text goes as [{ type: "input_text", text }], not
 *      a string.
 *   3. `include: ["web_search_call.action.sources"]`: the SDK asks for the
 *      search's sources back.
 *   4. `tool_choice: "auto"`, OpenAI's default, sent by the SDK.
 *   5. `reasoning`: its record's `effort`, since gpt-5.4 left to itself doesn't think.
 *   6. `prompt_cache_key` is the agent and who it works for, kept 24 hours (openaiCache), as on every run on the runner.
 *
 * Since Dec 10 (Hindsight Issues ER-138) it reads the stock table and opens
 * the stocks a headline touches with get_stocks: the first reply here reads
 * MU, held, on the Dec 9 headline of its buyback ("Micron Promises Strong
 * Shareholder Return Starting December 9"); the second request carries the
 * read, and the second reply is the digest and its note. What the model
 * chooses is judged on live runs; this pins that the read goes through.
 */
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";
import { STANDIN_MARKET_NUMBERS } from "@/lib/agent/__fixtures__/market-numbers-standin";

// The funds board: a stand-in (expert review 1.14-10).
jest.mock("@/lib/market-data/funds-board", () => ({
  ...jest.requireActual("@/lib/market-data/funds-board"),
  loadFundsBoard: async () => jest.requireActual("@/lib/market-data/__fixtures__/funds-board-standin").STANDIN_FUNDS_BOARD,
}));
jest.mock("@/lib/market-data/load-market-numbers", () => ({ loadMarketNumbers: async () => STANDIN_MARKET_NUMBERS }));
jest.mock("@/lib/portfolio/load-snapshot", () => ({ loadPortfolioSnapshot: async () => STANDIN_SNAPSHOT }));
jest.mock("@/lib/actions/api-keys.actions", () => ({ resolveAlpacaCredentials: async () => null }));
jest.mock("@/lib/agent/account-stocks", () => ({ ...jest.requireActual("@/lib/agent/account-stocks"), accountStocks: async () => ({ held: ["MU"], theses: ["MU", "ASML"] }) }));
// The stock table: MU held, ASML watched, as the Portfolio Manager is given it.
jest.mock("@/lib/agent/stock-table-load", () => ({
  ...jest.requireActual("@/lib/agent/stock-table-load"),
  loadStockTable: async () => ({
    asOf: "2026-11-11T21:00:00.000Z",
    rows: [
      { ticker: "MU", status: "held", analyst: "Secular Compounder", situations: [], playbook: null, industry: "Semiconductors", price: 410.2, dayPct: -1.2, volume: 1.1, move5dPct: 2.0, vsSpy1M: 3.0, vsSpy3M: 9.0, vs50dPct: 4.0, offHighPct: -6.0, shares: "20", cost: 366.25, gainPct: 12.0, position: "worth $8,204 (+$879, -$100 on the day), 7.5% of the account; high since we bought $436.38, now 6.0% under it", since: { from: "bought", on: "2026-10-02T14:31:00.000Z", price: 366.25, pct: 12.0, days: 40, spPct: 2.4 }, triggers: ["Sell if below $370 on the close (9.8% under the price)"], outlook: "BULLISH", conviction: "HIGH", nextReport: null, reportDays: null, waiting: null },
      { ticker: "ASML", status: "watch", analyst: "Secular Compounder", situations: [], playbook: null, industry: "Semiconductor Materials & Equipment", price: 1010, dayPct: 0.4, volume: 0.9, move5dPct: 1.0, vsSpy1M: 1.0, vsSpy3M: 2.0, vs50dPct: 1.5, offHighPct: -3.0, since: { from: "watch", on: "2026-10-30T14:00:00.000Z", price: 990.2, pct: 2.0, days: 12, spPct: 0.8 }, triggers: [], outlook: "BULLISH", conviction: "MEDIUM", nextReport: null, reportDays: null, waiting: null },
    ],
  }),
}));
// Its get_stocks: the stock table up front (a line a stock), then MU's row as the read returns it, each call kept.
const reads: unknown[] = [];
jest.mock("@/lib/agent/tools", () => {
  const { tool, jsonSchema } = jest.requireActual("ai");
  // Its other up-front reads, each a stand-in line: the market, its last digest, the headlines, the filings.
  const read = (name: string, text: string) => tool({ description: `Read: ${name}.`, inputSchema: jsonSchema({ type: "object", additionalProperties: true }), execute: async () => text });
  return {
    createResearchTools: () => ({
      get_market_context: read("get_market_context", "### Market numbers\nThe S&P, stand-in."),
      get_writeups: read("get_writeups", "### Market overview\n\nStocks rose."),
      get_news: read("get_news", "MU: Micron Promises Strong Shareholder Return Starting December 9 (Yahoo)"),
      get_sec_filings: read("get_sec_filings", "No filings."),
      get_stocks: tool({
        description: "Read stocks we hold and watch.",
        inputSchema: jsonSchema({ type: "object", properties: { tickers: { type: "array", items: { type: "string" } }, detail: { type: "string" } } }),
        execute: async (input: unknown) => {
          reads.push(input);
          if ((input as { detail?: string }).detail === "line") return { ok: true, summary: "## The stock table\nMU | held", data: {} };
          if ((input as { sort_by?: string }).sort_by === "move_today") return { ok: true, summary: "None of our stocks moved 5% or more in the last session.", data: {} };
          if ((input as { ours?: string }).ours === "only") return { ok: true, summary: "None of our stocks reported in the last 2 sessions.", data: {} };
          return { ok: true, summary: "1 stock.", data: { theses: [{ ticker: "MU", status: "HOLDING", belief: "Memory prices keep rising into 2027.", kpis: ["Contract prices rise each quarter, checked at each report"] }] } };
        },
      }),
    }),
  };
});
const saved: string[] = [];
jest.mock("@/lib/prisma", () => ({
  prisma: {
    runMessage: { create: async ({ data }: { data: { content: string } }) => void saved.push(data.content), deleteMany: async () => ({}) },
    thesis: {
      findMany: async () => [
        { ticker: "MU", status: "HOLDING", coreBelief: "Memory prices keep rising into 2027. The rest is detail.", kpis: ["Contract prices rise each quarter, checked at each report", "A guidance cut at the next report"] },
        { ticker: "ASML", status: "WATCHING", coreBelief: "Lithography demand recovers next year.", kpis: [] },
      ],
    },
    position: { findMany: async () => [] },
    // The write-ups (lib/agent/writeups.ts): its own of Wed Nov 11, and no evening summary.
    runEvent: jest.requireActual("@/lib/agent/__fixtures__/writeups-standin").writeupEvents(() => [{ mode: "MARKET_REVIEWER", text: "### Market overview\n\nStocks rose.", createdAt: new Date("2026-11-11T12:40:00Z") }]),
    sharedNote: { findMany: async () => [{ createdAt: new Date("2026-11-10T12:00:00Z"), tickers: ["MU"], impact: "medium", effect: "stronger", body: "Memory prices rose again. More to come." }] },
  },
}));

// What came out on the book this week: no report or filing.
jest.mock("@/lib/agent/triggers/earnings", () => ({ ...jest.requireActual("@/lib/agent/triggers/earnings"), fetchEarningsWindow: async () => ({ reported: new Map() }) }));
jest.mock("@/lib/market-data/sec-filings", () => ({ ...jest.requireActual("@/lib/market-data/sec-filings"), fetchBookFilings: async () => ({ byTicker: new Map() }) }));
jest.mock("@/lib/agent/research-helpers", () => ({
  ...jest.requireActual("@/lib/agent/research-helpers"),
  finnhub: async () => ({ data: [] }),
}));

import { reviewThread, writeMarketReview } from "./run";

const GOLDEN = join(__dirname, "__fixtures__", "market-reviewer.wire.json");
const NOW = new Date("2026-11-12T12:30:00Z");

/** Its first reply: it opens MU, the held stock the headline names, with get_stocks. */
const READ = {
  id: "resp_wire_read",
  object: "response",
  created_at: 1_763_000_000,
  status: "completed",
  model: "gpt-5.4",
  output: [{ type: "function_call", id: "fc_wire", call_id: "call_wire_mu", name: "get_stocks", arguments: JSON.stringify({ tickers: ["MU"], detail: "row" }), status: "completed" }],
  incomplete_details: null,
  usage: { input_tokens: 10, input_tokens_details: { cached_tokens: 0 }, output_tokens: 5, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 15 },
};

/** Its reply: one search, the digest and one note. */
const REPLY = {
  id: "resp_wire",
  object: "response",
  created_at: 1_763_000_000,
  status: "completed",
  model: "gpt-5.4",
  output: [
    { type: "web_search_call", id: "ws_wire", status: "completed", action: { type: "search", query: "memory prices November 2026" } },
    {
      type: "message",
      id: "msg_wire",
      status: "completed",
      role: "assistant",
      content: [{ type: "output_text", text: JSON.stringify({ digest: "### Market overview\n\nStocks fell.", notes: [{ tickers: ["MU"], text: "Memory prices rose.", impact: "low", effect: "stronger" }] }), annotations: [] }],
    },
  ],
  incomplete_details: null,
  usage: { input_tokens: 10, input_tokens_details: { cached_tokens: 0 }, output_tokens: 5, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 15 },
};

let sent: Array<{ url: string; body: unknown }> = [];
const realFetch = globalThis.fetch;
beforeAll(() => {
  process.env.OPENAI_API_KEY = "sk-wire-test";
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(sent.length === 1 ? READ : REPLY), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});
beforeEach(() => {
  sent = [];
  saved.length = 0;
  reads.length = 0;
});

/** What the run keeps about the call, without the clock. */
const keptOf = (content: string) => {
  const { startedAt: _s, endedAt: _e, ...rest } = JSON.parse(content) as Record<string, unknown>;
  return rest;
};

it("sends the same body and keeps the same record of it", async () => {
  const out = await writeMarketReview({ accountId: "acct", environment: "LIVE", userId: "user_1" }, { now: NOW, runId: "run_review_wire" });
  expect(out.error).toBeUndefined();
  expect(out.digest).toBe("### Market overview\n\nStocks fell.");
  expect(out.notes).toHaveLength(1);
  expect(out.searches).toEqual(["memory prices November 2026"]);
  // Its stock table, the last 2 sessions' reports and the last session's big moves, up then down, are read up front (ER-189 PR F, H; ER-326); the headline on MU, held, leads to a read of MU at a row's depth, in the second request.
  expect(reads).toEqual([{ detail: "line" }, { ours: "only", filters: [{ column: "sessions_since_report", max: 1 }], sort_by: "eps_surprise" }, { ours: "only", filters: [{ column: "move_today", min: 5 }], sort_by: "move_today" }, { ours: "only", filters: [{ column: "move_today", max: -5 }], sort_by: "move_today", sort: "asc" }, { tickers: ["MU"], detail: "row" }]);
  expect(sent).toHaveLength(2);
  // Its run page draws the read of MU it made itself, then its words: never its reply's JSON.
  const page = reviewThread(out.run) as Array<{ role: string; content: Array<{ type: string; toolName?: string; text?: string }> }>;
  expect(page.map((m) => [m.role, m.content.map((p) => p.toolName ?? p.type)])).toEqual([["assistant", ["get_stocks"]], ["tool", ["get_stocks"]], ["assistant", ["text", "text", "text"]]]);
  expect(page[2].content[1].text).toBe("### Market overview\n\nStocks fell.");
  expect(JSON.stringify(sent[1].body)).toContain("Memory prices keep rising into 2027.");
  // Its first request has the stock table, not every case: MU's KPIs reach it only through the read.
  expect(JSON.stringify(sent[0].body)).toContain("## The stock table");
  expect(JSON.stringify(sent[0].body)).not.toContain("Contract prices rise each quarter");
  const wire = { calls: sent, kept: saved.map(keptOf) };
  if (process.env.UPDATE_WIRE) writeFileSync(GOLDEN, JSON.stringify(wire, null, 1) + "\n");
  expect(wire).toEqual(JSON.parse(readFileSync(GOLDEN, "utf8")));
});
