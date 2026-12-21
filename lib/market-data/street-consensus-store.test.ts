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
