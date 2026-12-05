/**
 * The market numbers: written by code, read by get_market_context, every
 * agent's Market and portfolio block and the Market Reviewer's first message.
 * Through the entry points, from one stood-in quote set (stand-in prices,
 * lib/agent/__fixtures__/market-numbers-standin.ts): the tool and the block
 * report the same numbers, and a part that can't be read says so.
 */
import { prismaDouble, replayTool, thesisRow } from "@/lib/replay";
import { STANDIN_CALENDAR, STANDIN_MARKET_NUMBERS, STANDIN_SPY_ROW, standinMarketQuotes } from "@/lib/agent/__fixtures__/market-numbers-standin";
import { buildMarketNumbers, marketNumbersText } from "@/lib/market-data/market-numbers";
import { FUNDS_DEC_1, FUNDS_NOV_20, SPY_DEC_1, SPY_NOV_20 } from "@/lib/market-data/__fixtures__/market-turn-2026-12";

const NOW = new Date("2026-11-12T13:00:00Z"); // 8 AM ET, Thu Nov 12
const ACCOUNT = "acct_live";
const quotes = standinMarketQuotes();
const liveQuotes = () => ({ getLiveQuotes: async (symbols: string[]) => Object.fromEntries(symbols.map((s) => [s, quotes[s] ?? { quote: null, error: "not stood in" }])) });
const calendar = (answer: { data: unknown; error?: string }) => () => ({
  ...jest.requireActual("@/lib/agent/research-helpers"),
  finnhub: async (path: string) => (path.startsWith("/calendar/earnings") ? answer : { data: null, error: "not stood in" }),
});
const inBook = (over: Record<string, unknown>) =>
  thesisRow({ ...over, researchRun: { agentConfigId: "analyst_1", agentConfig: { name: "Analyst One", setupIds: [], accountId: ACCOUNT, tradingEnvironment: "LIVE" } } });
const BOOK = [inBook({ id: "t_mu", ticker: "MU", status: "HOLDING" }), inBook({ id: "t_asml", ticker: "ASML", status: "WATCHING" })];

/** The block as an agent prints it, with only the vendors and the broker stood in. */
async function block(finnhubAnswer: { data: unknown; error?: string } = { data: STANDIN_CALENDAR }): Promise<string> {
  let text = "";
  await jest.isolateModulesAsync(async () => {
    const db = prismaDouble({ tickerIndicators: [STANDIN_SPY_ROW], thesis: BOOK });
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    jest.doMock("@/lib/market-data/live-quote", liveQuotes);
    jest.doMock("@/lib/agent/research-helpers", calendar(finnhubAnswer));
    jest.doMock("@/lib/portfolio/load-snapshot", () => ({ loadPortfolioSnapshot: async () => null }));
    const { BLOCK_HEADING, loadPortfolioPieces } = await import("@/lib/agent/portfolio-block");
    text = [BLOCK_HEADING, ...(await loadPortfolioPieces({ accountId: ACCOUNT, environment: "LIVE", now: NOW })).map((p) => p.text)].join("\n\n");
  });
  return text;
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["setTimeout", "clearTimeout", "setImmediate", "nextTick", "queueMicrotask"] });
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("one set of market numbers", () => {
  it("get_market_context and the block report the same numbers from one quote set", async () => {
    const { result } = await replayTool("get-market-context", "getMarketContext", {
      seed: { tickerIndicators: [STANDIN_SPY_ROW] },
      mocks: { "@/lib/market-data/live-quote": liveQuotes },
      args: {},
    });
    const tool = result.data as {
      spy: { price: number; changePct: number };
      qqq: { price: number; changePct: number };
      vixy: { changePct: number };
      regimeLine: string;
      sectors: Array<{ symbol: string; changePct: number }>;
    };
    const text = await block();
    const pct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`;
    expect(text).toContain(`S&P 500 (SPY) $${tool.spy.price.toFixed(2)} ${pct(tool.spy.changePct)} · Nasdaq 100 (QQQ) $${tool.qqq.price.toFixed(2)} ${pct(tool.qqq.changePct)}`);
    expect(text).toContain(tool.regimeLine.replace(/\.$/, ""));
    expect(text).toContain(`VIXY, a fund of VIX futures (not the VIX itself): ${pct(tool.vixy.changePct)}`);
    // The same sectors, in the same order, with the same moves.
    const line = text.split("\n").find((l) => l.startsWith("- Sectors on the day"))!;
    expect([...line.matchAll(/(XL[A-Z]+) [A-Za-z ]+ ([+−][\d.]+%)/g)].map((m) => [m[1], m[2]])).toEqual(tool.sectors.map((s) => [s.symbol, pct(s.changePct)]));
    expect(tool.sectors).toHaveLength(11);
  });

  it("the block's first part is the numbers, read for this book: its held and watched stocks' coming reports", async () => {
    const text = await block();
    expect(text.split("\n").slice(0, 12).join("\n")).toBe(
      [
        "## Market and portfolio",
        "",
        "### Market numbers (as of Thu, Nov 12, 8:00 AM ET)",
        "- S&P 500 (SPY) $600.00 −0.50% · Nasdaq 100 (QQQ) $500.00 −0.99%, at Wednesday's close, Nov 11.",
        "- Market risk-on: SPY $603.00 is 2.2% over its 50-day ($590.00) and 7.7% over its 200-day ($560.00), as of Tuesday's close, Nov 10. That word says where the S&P sits against its 50-day and 200-day averages, and it changes weeks after the market turns: whether the market has turned is in the lines below.",
        // The stand-in SPY row is one close, as a snapshot written before the dates and volumes were kept.
        "- How the S&P has traded since its low couldn't be read: the morning chart snapshot has no dated closes for SPY yet.",
        "- Sectors on the day, best to worst: XLU Utilities +1.20%, XLE Energy +0.80%, XLV Health Care +0.50%, XLP Consumer Staples +0.30%, XLRE Real Estate +0.10%, XLB Materials −0.10%, XLI Industrials −0.30%, XLF Financials −0.40%, XLC Communication Services −0.60%, XLY Consumer Discretionary −0.90%, XLK Information Technology −1.40%.",
        "- The sector funds against their 50-day average couldn't be read: none is in the morning chart snapshot.",
        "- The sector funds over 3 months couldn't be read: none is in the morning chart snapshot.",
        "- VIXY, a fund of VIX futures (not the VIX itself): +3.09% on the day.",
        // ZZZZ reports too, but it isn't ours.
        "- Our stocks reporting in the next 14 days: MU (held) Tue, Nov 17 after the close.",
        "",
      ].join("\n"),
    );
    expect(marketNumbersText(STANDIN_MARKET_NUMBERS)).toBe(text.split("\n").slice(3, 11).join("\n"));
  });

  it("a calendar that can't be read says so; it never reads as no reports", async () => {
    expect(await block({ data: null, error: "Finnhub /calendar/earnings rate limited (429)" })).toContain("- Report dates for our stocks couldn't be read for this request.");
    expect(await block({ data: { earningsCalendar: [] } })).toContain("- None of our held or watched stocks reports in the next 14 days.");
  });
});

describe("the text", () => {
  const at = (iso: string, over: Partial<Parameters<typeof buildMarketNumbers>[0]> = {}) =>
    marketNumbersText(buildMarketNumbers({ now: new Date(iso), quotes: standinMarketQuotes("2026-11-12T15:30:00Z"), spy: STANDIN_SPY_ROW.snapshot as never, ...over }));

  it("in the session, prices read as live; with no book there is no report line", () => {
    const text = at("2026-11-12T15:32:00Z"); // 10:32 AM ET
    expect(text).toContain("Nasdaq 100 (QQQ) $500.00 −0.99%, live.");
    expect(text).not.toContain("reporting");
  });

  it("a price that isn't current in the session says how old it is", () => {
    expect(at("2026-11-12T16:30:00Z")).toContain("Nasdaq 100 (QQQ) $500.00 −0.99%, not current (60 minutes old).");
  });

  it("an index, sector or VIXY with no quote is named, never left out", () => {
    const { QQQ, XLK, VIXY, ...rest } = standinMarketQuotes("2026-11-11T21:00:00Z");
    void QQQ, XLK, VIXY;
    const text = marketNumbersText(buildMarketNumbers({ now: NOW, quotes: { ...rest, QQQ: { quote: null, error: "no price" } }, spy: null }));
    expect(text).toContain("- S&P 500 (SPY) $600.00 −0.50%, at Wednesday's close, Nov 11 · Nasdaq 100 (QQQ) couldn't be priced.");
    expect(text).toContain("- Sectors on the day, best to worst (10 of 11 priced): XLU");
    expect(text).toContain("- VIXY's day move couldn't be read.");
    expect(text).toContain("- The regime is unavailable: no SPY reading in the daily indicator snapshot.");
  });
});

/**
 * Expert review 2.3: the facts a trader reads a turn from, on the fall's low
 * and six sessions into the rally (SPY's real snapshot rows, the sector funds
 * from the same SIP bars). The regime word read risk-off, then cautious; the
 * two lines under it say what the 50-day can't.
 */
describe("the market around the fall's low", () => {
  const lines = (spy: typeof SPY_DEC_1, funds: typeof FUNDS_DEC_1) =>
    marketNumbersText(buildMarketNumbers({ now: new Date(`${spy.asOf}T21:30:00Z`), quotes: standinMarketQuotes(), spy, funds })).split("\n");

  it("Nov 20, the low: the regime, SPY's own day, and 3 of 11 sectors over their 50-day", () => {
    const text = lines(SPY_NOV_20, FUNDS_NOV_20);
    // The reading only: no market halves a buy since g-sizing-ways (Dec 4); full or half is the agent's call.
    expect(text[1]).toBe("- Market risk-off: SPY $689.81 is 9.3% under its 50-day ($760.18) and 5.9% under its 200-day ($732.76), as of Friday's close, Nov 20. That word says where the S&P sits against its 50-day and 200-day averages, and it changes weeks after the market turns: whether the market has turned is in the lines below.");
    expect(text[2]).toBe(
      "- The S&P since its low: Friday's close, Nov 20, $689.81, was its lowest in 20 sessions, down 3.6% on the day, on 2.9× its 20-day average volume. It has closed under its 20-day average ($747.81) for 17 sessions, since Thu, Oct 29. It is 11.7% under its 52-week high ($781.62).",
    );
    expect(text[4]).toBe("- Sector funds above their 50-day average: 3 of 11 (Consumer Staples, Health Care and Utilities above), as of Friday's close, Nov 20.");
  });

  it("Dec 1: still cautious, but up 7.1% from the low, back over the 20-day, and 9 of 11 sectors over their 50-day", () => {
    const text = lines(SPY_DEC_1, FUNDS_DEC_1);
    expect(text[1]).toBe("- Market cautious: SPY $739.05 is 2.2% under its 50-day ($755.94) and 0.7% over its 200-day ($733.89), as of Tuesday's close, Dec 1. That word says where the S&P sits against its 50-day and 200-day averages, and it changes weeks after the market turns: whether the market has turned is in the lines below.");
    expect(text[2]).toBe(
      "- The S&P since its low: its lowest close in 20 sessions was $689.81 on Fri, Nov 20, and it is up 7.1% in 6 sessions since. Best day since: +4.7% on Mon, Nov 23, on 1.5× its 20-day average volume. Tue, Dec 1 was its first close above its 20-day average ($736.48) since Wed, Oct 28. It is 5.4% under its 52-week high ($781.62).",
    );
    expect(text[4]).toBe("- Sector funds above their 50-day average: 9 of 11 (Energy and Information Technology under), as of Tuesday's close, Dec 1.");
  });

  it("the lines are facts: no advice, no word for what the agent should make of them", () => {
    const text = [...lines(SPY_NOV_20, FUNDS_NOV_20), ...lines(SPY_DEC_1, FUNDS_DEC_1)].join("\n");
    expect(text).not.toMatch(/breakouts? fail|only for|turn(ed|s)? up|should|sit out/i);
  });

  it("ranks the sector funds over 3 months against the S&P, best to worst (gap g-group-strength)", () => {
    const vs: Record<string, number> = { XLU: 9.2, XLV: 4.1, XLP: 3.5, XLRE: 1.2, XLB: 0.4, XLF: -0.6, XLI: -1.1, XLC: -2.3, XLE: -3.0, XLY: -4.4, XLK: -7.8 };
    const ranked = new Map([...FUNDS_DEC_1].map(([symbol, snap]) => [symbol, { ...snap, rsVsSpy: { ...snap.rsVsSpy, "3M": vs[symbol] } }]));
    expect(lines(SPY_DEC_1, ranked)[5]).toBe(
      "- Sectors over 3 months against the S&P (the fund's return minus the S&P's, in points), best to worst, as of Tuesday's close, Dec 1: XLU Utilities +9.2, XLV Health Care +4.1, XLP Consumer Staples +3.5, XLRE Real Estate +1.2, XLB Materials +0.4, XLF Financials −0.6, XLI Industrials −1.1, XLC Communication Services −2.3, XLE Energy −3.0, XLY Consumer Discretionary −4.4, XLK Information Technology −7.8.",
    );
  });

  it("a sector fund with no snapshot is left out of the count, and the line says how many were read", () => {
    const some = new Map([...FUNDS_DEC_1].filter(([symbol]) => symbol !== "XLE"));
    expect(lines(SPY_DEC_1, some)[4]).toBe("- Sector funds above their 50-day average: 9 of the 10 read (Information Technology under), as of Tuesday's close, Dec 1.");
  });
});
