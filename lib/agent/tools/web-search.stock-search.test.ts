/**
 * web-search.stock-search.test.ts — the one news search per stock that every
 * decision note now starts with (lib/agent/voice.ts) is never refused by the
 * run's search budget. A morning run worked up to 11 stocks in the two weeks
 * to 2026-10-20; every run's budget is LIVE_SEARCH_BUDGET (5).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/intelligence/sonar", () => ({
  searchSignals: jest.fn(async () => ({ signals: [] })),
}));

import { LIVE_SEARCH_BUDGET, webSearch } from "./web-search";
import type { ToolContext } from "@/lib/agent/tool-context";

type Reply = { ok: boolean; data?: { allowed?: boolean; budgetUsed: number } };
const run = (runId: string) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (webSearch({ runId, userId: "u", accountId: "a" } as unknown as ToolContext) as any).execute as (
    args: Record<string, unknown>,
  ) => Promise<Reply>;

describe("one news search per stock, outside the run's budget", () => {
  it("six stocks each get their search outside the budget, and the budget still holds for the rest", async () => {
    const search = run("run-six");
    for (const ticker of ["IOT", "NVDA", "CEG", "PLTR", "MU", "$asml"]) {
      const r = await search({ query: `${ticker} stock news this week`, ticker });
      expect([ticker, r.data?.allowed, r.data?.budgetUsed]).toEqual([ticker, undefined, 0]);
    }
    for (let i = 1; i <= LIVE_SEARCH_BUDGET; i++) expect((await search({ query: `sector news ${i}` })).data?.budgetUsed).toBe(i);
    expect((await search({ query: "software sector news" })).data?.allowed).toBe(false);
  });

  it("asks Sonar for room for its whole reply: at 1,024 tokens IOT's 2026-10-20 reply was cut off and read as no results", async () => {
    const { searchSignals } = jest.requireMock("@/lib/intelligence/sonar") as { searchSignals: jest.Mock };
    await run("run-room")({ query: "IOT Samsara stock news this week", ticker: "IOT", recency: "week" });
    expect(searchSignals).toHaveBeenLastCalledWith("IOT Samsara stock news this week", { recency: "week", model: "sonar", maxTokens: 4096 });
  });

  it("a stock's second search spends the budget like any other", async () => {
    const search = run("run-twice");
    expect((await search({ query: "IOT news", ticker: "IOT" })).data?.budgetUsed).toBe(0);
    expect((await search({ query: "IOT guidance", ticker: "IOT" })).data?.budgetUsed).toBe(1);
  });
});

describe("what the model reads of a search: text, no links", () => {
  it("each result's headline, sentiment, summary and source names; the links stay in the data", async () => {
    const { searchForModel } = jest.requireActual("./web-search") as typeof import("./web-search");
    const result = {
      ok: true as const,
      ui: "tool-ui" as const,
      summary: "Found 1 result for \"IOT news\".",
      data: {
        results: [
          {
            headline: "Samsara raises its full-year guide",
            summary: "Revenue rose 30%; the company lifted its outlook.",
            tickers: ["IOT"], themes: [], sentiment: "BULLISH", urgency: "MEDIUM",
            sources: [{ name: "Reuters", url: "https://www.reuters.com/a" }, { name: "", url: "https://www.bloomberg.com/b" }],
          },
        ],
      },
      sources: [],
    };
    const text = searchForModel(result as never) as string;
    expect(text).toBe('Found 1 result for "IOT news".\n\n1. Samsara raises its full-year guide (bullish)\nRevenue rose 30%; the company lifted its outlook.\nSources: Reuters, bloomberg.com');
    expect(text).not.toContain("https://");
  });
});
