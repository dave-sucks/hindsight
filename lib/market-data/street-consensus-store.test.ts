/**
 * The stored Street rows, read through the prisma double: which stocks a
 * morning pulls, when a read makes a call, and how long a row is read for.
 */
import { prismaDouble, type PrismaDouble } from "@/lib/replay";

const NOW = new Date("2027-01-27T16:00:00.000Z");
const DAY = 86_400_000;
const nyDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const row = (ticker: string, daysOld: number, targetAvg = 100) => ({
  ticker, asOf: nyDay(new Date(NOW.getTime() - daysOld * DAY)), fetchedAt: new Date(NOW.getTime() - daysOld * DAY),
  targetLow: targetAvg * 0.8, targetAvg, targetHigh: targetAvg * 1.2, analysts: 10, buy: 7, hold: 3, sell: 0,
});

type Store = typeof import("./street-consensus-store");
let calls: string[] = [];

/** The store on `rows`, SentiSense following `follows` and Finnhub answering `ratings`. */
async function withStore<T>(rows: ReturnType<typeof row>[], use: (store: Store) => Promise<T>, follows: string[] = [], ratings: unknown = [{ period: "2027-01-01", buy: 5, hold: 2, sell: 1 }]) {
  const db: PrismaDouble = prismaDouble({ streetConsensus: rows });
  let out!: T;
  jest.spyOn(global, "fetch").mockImplementation(async (url) => {
    const path = String(url).split("/api/v1")[1];
    calls.push(path);
    const body = path === "/stocks" ? follows : { data: { targetLow: 90, targetMean: 120, targetHigh: 150, numberOfAnalysts: 9, updatedAt: "2027-01-26T20:00:00Z" } };
    return new Response(JSON.stringify(body), { status: 200 });
  });
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    jest.doMock("@/lib/agent/research-helpers", () => ({ finnhub: async () => ({ data: ratings }) }));
    out = await use(await import("./street-consensus-store"));
  });
  return { out, rows: db.store.streetConsensus as ReturnType<typeof row>[] };
}

const KEY = process.env.SENTISENSE_API_KEY;
beforeEach(() => {
  calls = [];
  process.env.SENTISENSE_API_KEY = "test";
});
afterEach(() => jest.restoreAllMocks());
afterAll(() => {
  if (KEY) process.env.SENTISENSE_API_KEY = KEY;
  else delete process.env.SENTISENSE_API_KEY;
});

describe("newestStreetRows: the 14-day window", () => {
  it("returns a row 13 days old and not one 15 days old; the newest wins", async () => {
    const { out } = await withStore([row("AAA", 13), row("BBB", 15), row("CCC", 2, 110), row("CCC", 9, 105)], (s) => s.newestStreetRows(["AAA", "BBB", "CCC", "ZZZ"], NOW));
    expect([...out.keys()].sort()).toEqual(["AAA", "CCC"]);
    expect(out.get("CCC")?.targetAvg).toBe(110);
  });
});

describe("monthAgoStreetRows", () => {
  it("never reads one of Nasdaq's rows as SentiSense's month ago", async () => {
    // 41 days back is Dec 17, Nasdaq's last; 35 is Dec 23.
    const { out } = await withStore([row("AAA", 41), row("BBB", 35)], (s) => s.monthAgoStreetRows(["AAA", "BBB"], NOW));
    expect([...out.keys()]).toEqual(["BBB"]);
  });
});

describe("streetDue: the morning's stocks", () => {
  it("takes the ones pulled longest ago first, one with no row before them, and leaves out a stock SentiSense doesn't follow", async () => {
    const { out } = await withStore([row("AAA", 1), row("BBB", 4), row("CCC", 2)], (s) => s.streetDue(["AAA", "BBB", "CCC", "NEW", "OFF"], NOW), ["AAA", "BBB", "CCC", "NEW"]);
    expect(out).toEqual(["NEW", "BBB", "CCC", "AAA"]);
    expect(calls).toEqual(["/stocks"]);
  });

  it("is 30 however long the watchlist is", async () => {
    const book = Array.from({ length: 200 }, (_, i) => `T${i}`);
    expect((await withStore([], (s) => s.streetDue(book, NOW), book)).out).toHaveLength(30);
  });
});

describe("streetFor: one stock read", () => {
  it("makes no call for a stock with a row", async () => {
    const { out } = await withStore([row("AAA", 9)], (s) => s.streetFor("aaa", NOW), ["AAA"]);
    expect(out?.targetAvg).toBe(100);
    expect(calls).toEqual([]);
  });

  it("pulls a stock with none and stores it under the day SentiSense refreshed it", async () => {
    const { out, rows } = await withStore([row("AAA", 15)], (s) => s.streetFor("AAA", NOW), ["AAA"]);
    expect(calls).toEqual(["/stocks", "/analyst/AAA/consensus"]);
    expect(out).toEqual({ ticker: "AAA", asOf: "2027-01-26", targetLow: 90, targetAvg: 120, targetHigh: 150, analysts: 9, buy: 5, hold: 2, sell: 1 });
    expect(rows).toHaveLength(2);
  });

  it("doesn't ask for a stock SentiSense doesn't follow", async () => {
    expect((await withStore([], (s) => s.streetFor("OFF", NOW), ["AAA"])).out).toBeNull();
    expect(calls).toEqual(["/stocks"]);
  });

  it("is null, storing nothing, with no key or no ratings", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await withStore([], (s) => s.streetFor("AAA", NOW), ["AAA"], [])).toEqual({ out: null, rows: [] });
    delete process.env.SENTISENSE_API_KEY;
    calls = [];
    expect((await withStore([], (s) => s.streetFor("AAA", NOW), ["AAA"])).out).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe("the EPS estimates", () => {
  const DAY_KEY = process.env.ALPHA_VANTAGE_API_KEY;
  afterAll(() => {
    if (DAY_KEY) process.env.ALPHA_VANTAGE_API_KEY = DAY_KEY;
    else delete process.env.ALPHA_VANTAGE_API_KEY;
  });
  const estimate = (ticker: string, daysOld: number) => ({
    ticker, asOf: nyDay(new Date(NOW.getTime() - daysOld * DAY)), currency: "USD",
    quarterEnd: "2026-12-31", quarterEps: 1, quarterEpsMonthAgo: 0.9, yearEnd: "2026-12-31", yearEps: 4, yearEpsMonthAgo: 3.9,
  });
  const REPLY = {
    estimates: [
      { date: "2027-12-31", horizon: "fiscal year", eps_estimate_average: "57.03", eps_estimate_average_30_days_ago: "56.94" },
      { date: "2026-12-31", horizon: "fiscal year", eps_estimate_average: "41.46", eps_estimate_average_30_days_ago: "41.38" },
      { date: "2026-12-31", horizon: "fiscal quarter", eps_estimate_average: "15.39", eps_estimate_average_30_days_ago: "15.17" },
    ],
  };

  /** The store on `rows`, Alpha Vantage answering `reply`, the next report on Feb 2 and the company reporting in `profile`'s currency. */
  async function withEstimates<T>(rows: ReturnType<typeof estimate>[], use: (store: Store) => Promise<T>, opts: { reply?: unknown; calendarDown?: boolean; reported?: string; profile?: { data: unknown; error?: string } } = {}) {
    process.env.ALPHA_VANTAGE_API_KEY = "test";
    const db: PrismaDouble = prismaDouble({ epsEstimate: rows, reportResult: opts.reported ? [{ symbol: "ASML", reportDate: opts.reported }] : [] });
    let out!: T;
    jest.spyOn(global, "fetch").mockImplementation(async (url) => {
      calls.push(new URL(String(url)).searchParams.get("symbol") ?? "");
      return new Response(JSON.stringify(opts.reply ?? REPLY), { status: 200 });
    });
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      jest.doMock("@/lib/agent/research-helpers", () => ({ finnhub: async () => opts.profile ?? { data: { currency: "USD" } } }));
      jest.doMock("@/lib/market-data/earnings-calendar", () => ({
        getCalendarForSymbol: async () => (opts.calendarDown ? { next: null, latest: null, failed: true } : { next: { reportDate: "2027-02-02" }, latest: null, failed: false }),
      }));
      out = await use(await import("./street-consensus-store"));
    });
    return { out, rows: db.store.epsEstimate as ReturnType<typeof estimate>[], pulls: db.store.estimatePull };
  }

  it("each morning takes the 20 pulled longest ago, one with no row first", async () => {
    const { out } = await withEstimates([estimate("AAA", 1), estimate("BBB", 4), estimate("CCC", 2)], (s) => s.estimatesDue(["AAA", "BBB", "CCC", "NEW"], NOW));
    expect(out).toEqual(["NEW", "BBB", "CCC", "AAA"]);
    const book = Array.from({ length: 200 }, (_, i) => `T${i}`);
    expect((await withEstimates([], (s) => s.estimatesDue(book, NOW))).out).toHaveLength(20);
  });

  it("reads a stored row without a call, and pulls over one older than 14 days in the company's own currency", async () => {
    expect((await withEstimates([estimate("AAA", 13)], (s) => s.estimateFor("aaa", NOW))).out?.quarterEps).toBe(1);
    expect(calls).toEqual([]);
    const { out, rows } = await withEstimates([estimate("ASML", 15)], (s) => s.estimateFor("ASML", NOW), { profile: { data: { currency: "EUR" } } });
    expect(calls).toEqual(["ASML"]);
    expect(out).toEqual({ ticker: "ASML", asOf: "2027-01-27", currency: "EUR", quarterEnd: "2026-12-31", quarterEps: 15.39, quarterEpsMonthAgo: 15.17, yearEnd: "2026-12-31", yearEps: 41.46, yearEpsMonthAgo: 41.38 });
    expect(rows).toEqual([out]);
  });

  it("pulls the new stocks of one read a second apart", async () => {
    const at: number[] = [];
    await withEstimates([], (s) => {
      const answer = global.fetch;
      global.fetch = ((...args: Parameters<typeof fetch>) => (at.push(Date.now()), answer(...args))) as typeof fetch;
      return Promise.all(["AAA", "BBB"].map((t) => s.estimateFor(t, NOW)));
    });
    expect(calls).toEqual(["AAA", "BBB"]);
    expect(at[1] - at[0]).toBeGreaterThanOrEqual(1_000);
  });

  it("stores a stock the source has none for as that, so it waits its turn instead of coming first every morning", async () => {
    const { out, rows } = await withEstimates([], async (s) => [await s.estimateFor("ETF", NOW), await s.estimateFor("ETF", NOW), await s.estimatesDue(["NEW", "ETF"], NOW)], { reply: {} });
    expect(calls).toEqual(["ETF"]);
    expect(rows).toMatchObject([{ ticker: "ETF", asOf: "2027-01-27", quarterEps: null, yearEps: null }]);
    expect(out[2]).toEqual(["NEW", "ETF"]);
  });

  it("reads the last report from the nightly rows when the calendar no longer has it", async () => {
    // Reported Jan 5, after the quarter to December ended: the next report is not for that quarter.
    const { out } = await withEstimates([], (s) => s.estimateFor("ASML", NOW), { reported: "2027-01-05" });
    expect(out).toMatchObject({ quarterEnd: null, quarterEps: null });
  });

  it("keeps the last row when the vendor refuses, or the calendar or the currency can't be read", async () => {
    const last = estimate("AAA", 3);
    for (const opts of [{ reply: { Information: "25 requests per day" } }, { calendarDown: true }, { profile: { data: null, error: "finnhub 429" } }]) {
      const { out, rows, pulls } = await withEstimates([last], (s) => s.pullMany(["AAA"], (t) => s.pullEstimate(t, NOW), 0), opts);
      expect(out).toMatchObject({ written: 0, missed: [expect.stringContaining("AAA(")] });
      expect(rows).toEqual([last]);
      expect(pulls).toEqual([]);
    }
  });

  it("keeps each pull's reply as received, with the time we stored it: two pulls in a day are two rows", async () => {
    // Revenue and the analyst count are in the reply and in no EpsEstimate column.
    const reply = { symbol: "ASML", estimates: [{ ...REPLY.estimates[2], eps_estimate_analyst_count: "30", revenue_estimate_average: "9400000000.00" }] };
    const before = Date.now();
    const { rows, pulls } = await withEstimates([], async (s) => [await s.pullEstimate("asml", NOW), await s.pullEstimate("ASML", NOW)], { reply });
    expect(rows).toHaveLength(1);
    expect(pulls).toMatchObject([{ ticker: "ASML", source: "alphavantage", payload: reply }, { ticker: "ASML", source: "alphavantage", payload: reply }]);
    // The store's clock, not the moment the caller passed.
    for (const p of pulls) expect((p.pulledAt as Date).getTime()).toBeGreaterThanOrEqual(before);
  });

  it("keeps no reply from a stock the source has none for", async () => {
    for (const reply of [{}, { symbol: "ETF", estimates: [] }]) {
      const { rows, pulls } = await withEstimates([], (s) => s.pullEstimate("ETF", NOW), { reply });
      expect(rows).toHaveLength(1);
      expect(pulls).toEqual([]);
    }
  });
});
