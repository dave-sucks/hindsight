/**
 * get_stocks' row and full reads leave today's volume to the stock's line, which reads a count so far against the normal by that
 * time of day. Replayed from the chat of 2026-11-19 at 10:09 ET (run cmwnorgxo000907jmldpk92up), where P's count 39
 * minutes in was read against a full day's average. The bars below are built so the tool's arithmetic gives its ratios.
 */

jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/agent/research-helpers", () => ({
  finnhub: jest.fn(async (path: string) => (path.startsWith("/stock/profile2") ? { data: { name: "Everpure Inc", finnhubIndustry: "Technology", exchange: "NYSE", country: "US" } } : { data: null })),
}));
jest.mock("@/lib/market-data/live-quote", () => ({
  getLiveQuotes: jest.fn(async (syms: string[]) => ({ [syms[0]]: { quote: { c: 112.51, t: Math.floor(Date.parse("2026-11-19T15:09:24Z") / 1000), pc: 100.74, d: 11.77, dp: 11.68, o: 106.3, h: 113.8, l: 103.5, source: "alpaca" } } })),
}));
const SESSION = { soFar: 0, lastRatio: 0, ratio: 0 };
jest.mock("@/lib/alpaca", () => ({
  // 260 sessions to Nov 18: 259 at one volume, the last at lastRatio× it, so the
  // tool's 20-day average (the last 20, Nov 18 in it) makes today's ratio.
  getDailyBars: jest.fn(async () => {
    const v = SESSION.soFar / (SESSION.ratio * ((19 + SESSION.lastRatio) / 20));
    const bars = Array.from({ length: 260 }, (_, i) => {
      const date = new Date(Date.UTC(2025, 10, 19) + i * 86_400_000 * (365 / 260)).toISOString().slice(0, 10);
      const close = 100 + (i % 30);
      return { date: i === 259 ? "2026-11-18" : date, open: close, high: close + 2, low: close - 2, close, volume: i === 259 ? Math.round(v * SESSION.lastRatio) : Math.round(v) };
    });
    return { feed: "sip", bars };
  }),
  getTodaySessionBars: jest.fn(async (syms: string[]) => ({ [syms[0]]: { volume: SESSION.soFar } })),
}));
jest.mock("@/lib/market-data/benchmark-bars", () => ({ CHART_SESSIONS: 260, getBenchmarkBars: jest.fn(async () => undefined) }));
jest.mock("@/lib/agent/context-bundle", () => ({
  formatTickerHistory: jest.fn(() => null),
}));

import { readStockData } from "./get-stock-data";
import type { ToolContext } from "@/lib/agent/tool-context";

const at = (iso: string) => jest.useFakeTimers({ now: new Date(iso), doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout", "clearInterval", "queueMicrotask", "hrtime", "performance"] });
afterEach(() => jest.useRealTimers());

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const read = async (ticker: string, soFar: number, ratio: number, lastRatio: number): Promise<any> => {
  Object.assign(SESSION, { soFar, ratio, lastRatio });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { ok: true, data: await readStockData([ticker], { ctx: { runId: "chat_1119", userId: "u", accountId: "a", groupId: (p: string) => p } as unknown as ToolContext }) };
};

describe("today's volume is said once, by the stock's row", () => {
  it("the read leaves the day to the stock's line (ER-189: no Today section), and says no volume of its own", async () => {
    at("2026-11-19T15:09:24Z");
    const out = await read("P", 1_516_014, 0.48, 2.29);
    expect(out.data.stocks[0].technicals.today).toEqual({ open: 106.3, gapPct: 5.52 });
    const text: string = out.data.stocks[0].text;
    // How it opened stays in the data, for the Writer's block's day section.
    expect(text).not.toContain("## Today");
    expect(text).not.toContain("Today — opened ");
    expect(text).not.toContain("so far today");
    expect(text).not.toContain("a full day's 20-day average");
  });
});
