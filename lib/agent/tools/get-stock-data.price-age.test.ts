/**
 * get-stock-data.price-age.test.ts — replayed from the 2026-09-14 chat
 * "review my pending sells".
 *
 * All four get_stock_data calls in that chat came back with the Finnhub quote
 * rate-limited ("Finnhub /quote rate limited (429) after 2 retries", verbatim
 * from the saved result). The tool measured NVDA's chart from Friday's
 * $218.29 close — 2.7% above its 50-day — while NVDA was trading ~$210.59,
 * below it, and nothing in the result or the row said so. The chat then
 * reasoned about NVDA as if above its 50-day.
 *
 * On main this test fails: no warning in the result, none in the row.
 * Since Dec 10 (TOOLS.md PR 3) the quote is the live-quote module's one
 * batched read; the model reads each stock's text.
 */

jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/agent/research-helpers", () => ({
  finnhub: jest.fn(async (path: string) => {
    if (path.startsWith("/stock/profile2")) {
      return { data: { name: "NVIDIA Corp", finnhubIndustry: "Semiconductors", marketCapitalization: 5_300_000, exchange: "NASDAQ", country: "US" } };
    }
    return { data: null };
  }),
}));
jest.mock("@/lib/market-data/live-quote", () => ({
  getLiveQuotes: jest.fn(async () => ({ NVDA: { quote: null, error: "Finnhub /quote rate limited (429) after 2 retries" } })),
}));
jest.mock("@/lib/alpaca", () => {
  // 260 sessions ending on NVDA's real Friday close: $218.29 on 2026-09-11.
  const bars = Array.from({ length: 260 }, (_, i) => {
    const d = new Date(Date.UTC(2025, 8, 12) + i * 86_400_000 * (365 / 260));
    const close = i === 259 ? 218.29 : 190 + (i % 40);
    return { date: i === 259 ? "2026-09-11" : d.toISOString().slice(0, 10), open: close, high: close + 2, low: close - 2, close, volume: 120_000_000 };
  });
  return {
    getDailyBars: jest.fn(async () => ({ feed: "sip", bars })),
    getTodaySessionBars: jest.fn(async () => ({ NVDA: { volume: 52_588_160 } })),
  };
});
jest.mock("@/lib/market-data/benchmark-bars", () => ({
  CHART_SESSIONS: 260,
  getBenchmarkBars: jest.fn(async () => undefined),
}));
jest.mock("@/lib/agent/context-bundle", () => ({
  getTickerHistory: jest.fn(async () => null),
  formatTickerHistory: jest.fn(() => null),
  formatTickerHistoryShort: jest.fn(() => null),
}));

import { readStockData } from "./get-stock-data";
import type { ToolContext } from "@/lib/agent/tool-context";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = async (): Promise<any> =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ({ ok: true, data: await readStockData(["NVDA"], { ctx: { runId: "chat_0914", userId: "u", accountId: "a", groupId: (p: string) => p } as unknown as ToolContext }) });

describe("NVDA, 2026-09-14 chat — the live quote was rate-limited", () => {
  it("the result tells the agent, in words, that the price is Friday's close", async () => {
    const out = await run();
    expect(out.ok).toBe(true);
    const warning =
      "Live price for $NVDA unavailable (the quote was rate-limited) — using the last close $218.29 (Fri, 09/11). " +
      "Distances to averages and levels are measured from that close, not today's price.";
    expect(out.data.stocks[0].priceWarning).toBe(warning);
    // The model reads the stock's text: the warning is in its Snapshot.
    expect(out.data.stocks[0].text).toContain(warning);
  });

  // The page draws the stock's row (get_stocks, ER-150): the reader has no line of its own on it.
  it("the text leaves the averages to the chart line, and keeps the dated levels from the same result", async () => {
    const out = await run();
    const t = out.data.stocks[0].technicals;
    const text: string = out.data.stocks[0].text;
    // The averages are the chart line's, written beside the text by get_stocks (lib/agent/chart-line.ts, ER-150 item 3).
    expect(text).not.toContain(t.sma.d50.value.toFixed(2));
    expect(text).not.toContain("Moving averages");
    if (t.swings.lastLow) expect(text).toContain(t.swings.lastLow.price.toFixed(2));
  });
});
