/**
 * sec-filings.lists.replay.test.ts — EDGAR's search is down, so the named
 * companies' own filing lists answer. The Dec 28, 2026 10:00 run: the search
 * returned 500 on all three tries and the run went on with no filings, though
 * CrowdStrike, on its book, had filed an officer 8-K on Dec 23.
 */

import lists from "./__fixtures__/edgar-company-lists-2026-12-29.json";
import { __resetCikCache, __setPageGap, __setRetryDelay, fetchBookFilings, searchFilings } from "./sec-filings";

const CRWD = "0001535527";

/** EDGAR with its search down; `list` answers a company's own list. */
function edgarDown(list: (cik: string, nth: number) => Response) {
  const calls: string[] = [];
  const asked = new Map<string, number>();
  global.fetch = jest.fn(async (url: string | URL) => {
    const u = String(url);
    if (u.includes("company_tickers_exchange.json")) return new Response(JSON.stringify(lists.companies), { status: 200 });
    calls.push(u);
    const cik = u.match(/submissions\/CIK(\d+)\.json/)?.[1];
    if (!cik) return new Response('{"message": "Internal server error"}', { status: 500 });
    asked.set(cik, (asked.get(cik) ?? 0) + 1);
    return list(cik, asked.get(cik)!);
  }) as unknown as typeof fetch;
  return calls;
}

const its = (cik: string) => new Response(JSON.stringify(lists.lists[cik as keyof typeof lists.lists]), { status: 200 });
const now = new Date("2026-12-28T15:00:00Z");

describe("the filing search when EDGAR's search is down", () => {
  beforeEach(() => {
    __resetCikCache();
    __setRetryDelay(0);
    __setPageGap(0);
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it("the morning run's read: the week's material filings, from the companies' own lists", async () => {
    const calls = edgarDown(its);
    const read = await searchFilings({ tickers: ["CEG", "CRWD"], tier: "MATERIAL", days: 7, now });
    expect(read.error).toBeUndefined();
    expect(calls.filter((c) => c.includes("efts.sec.gov"))).toHaveLength(3);
    expect(read.filings).toEqual([
      expect.objectContaining({
        ticker: "CRWD",
        form: "8-K",
        items: ["5.02", "9.01"],
        filedDate: "2026-12-23",
        tier: "MATERIAL",
        url: "https://www.sec.gov/Archives/edgar/data/1535527/000110465926140602/tm2632608d1_8k.htm",
      }),
    ]);
  });

  it("the trigger check's read: every watched form in its window, and nothing outside it", async () => {
    edgarDown(its);
    const read = await fetchBookFilings({ tickers: ["CEG", "CRWD"], now, lookbackDays: 7 });
    expect(read.error).toBeUndefined();
    expect([...read.byTicker].map(([t, f]) => [t, f.map((x) => `${x.form} ${x.filedDate}`)]).sort()).toEqual([
      ["CEG", ["8-K 2026-12-22"]],
      ["CRWD", ["8-K 2026-12-23"]],
    ]);
  });

  it("a list that fails once is asked again; one that fails twice fails the read, never 'nothing filed'", async () => {
    edgarDown((cik, nth) => (cik === CRWD && nth === 1 ? new Response("", { status: 503 }) : its(cik)));
    expect((await searchFilings({ tickers: ["CEG", "CRWD"], tier: "MATERIAL", days: 7, now })).filings).toHaveLength(1);

    edgarDown((cik) => (cik === CRWD ? new Response("", { status: 503 }) : its(cik)));
    const failed = await searchFilings({ tickers: ["CEG", "CRWD"], tier: "MATERIAL", days: 7, now });
    expect(failed.filings).toEqual([]);
    expect(failed.error).toBe("EDGAR search returned 500");
  });

  it("a search of the whole market names no companies, so it still says the search failed", async () => {
    const calls = edgarDown(its);
    const read = await searchFilings({ tier: "MATERIAL", days: 7, now });
    expect(read.error).toBe("EDGAR search returned 500");
    expect(calls.every((c) => c.includes("efts.sec.gov"))).toBe(true);
  });
});
