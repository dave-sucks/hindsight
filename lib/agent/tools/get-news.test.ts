/** Company news: Alpaca's stories, filed under the stock Alpaca filed them under, and said as unread when they couldn't be read. */
jest.mock("@/lib/prisma", () => ({
  prisma: { stockInfo: { findMany: async () => [{ ticker: "S", companyName: "SentinelOne Inc. Class A Common Stock" }, { ticker: "NVDA", companyName: "NVIDIA Corporation" }] } },
}));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));

import { defaultSince, headlinesText, readNews } from "./get-news";

const env = process.env;
const realFetch = global.fetch;
beforeEach(() => {
  process.env = { ...env, ALPACA_API_KEY: "k", ALPACA_API_SECRET: "s" };
});
afterEach(() => {
  process.env = env;
  global.fetch = realFetch;
});

const SINCE = new Date("2026-12-28T21:00:00Z");
const NOW = new Date("2026-12-30T14:00:00Z");
/** As Alpaca sent them on Dec 28 and 29, 2026. */
const story = (symbol: string, headline: string, created_at: string, url = "https://www.barchart.com/story/1") => ({ symbols: [symbol], headline, summary: `${headline}, in a sentence.`, source: "fiscal.ai", url, created_at });
const PAGES = [
  { news: [story("AAPL", "Yorkville Ives Reiterates Outperform Rating on Apple", "2026-12-30T01:01:19Z"), story("NVDA", "US Policy Developments Regarding AI Chip Export Controls", "2026-12-29T15:00:00Z", "https://uk.marketscreener.com/news/2")], next_page_token: "p2" },
  { news: [story("NVDA", "Digi Power X Secures $21.4 Million Customer Deposit for  NVIDIA GPU Deployment", "2026-12-29T13:00:00Z"), story("NVDA", "An older one", "2026-12-28T22:00:00Z")], next_page_token: null },
];
const vendor = (reply: (page: string | null) => { status?: number; body: unknown }) => {
  const asked: URL[] = [];
  global.fetch = (async (url: string) => {
    asked.push(new URL(url));
    const { status = 200, body } = reply(new URL(url).searchParams.get("page_token"));
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return asked;
};

describe("the one read of company news", () => {
  it("asks for every stock in one call, page by page, and files each story under the stock Alpaca did, newest first, up to the limit", async () => {
    const asked = vendor((page) => ({ body: page === "p2" ? PAGES[1] : PAGES[0] }));
    const read = (await readNews(["AAPL", "NVDA", "WOR"], SINCE, NOW, 2))!;
    expect(asked).toHaveLength(2);
    expect(Object.fromEntries(asked[0].searchParams)).toMatchObject({ symbols: "AAPL,NVDA,WOR", start: "2026-12-28T21:00:00.000Z", end: "2026-12-30T14:00:00.000Z", sort: "desc" });
    // A story whose title never says Nvidia is still Nvidia's.
    expect(read.get("NVDA")!.map((h) => h.title)).toEqual(["US Policy Developments Regarding AI Chip Export Controls", "Digi Power X Secures $21.4 Million Customer Deposit for NVIDIA GPU Deployment"]);
    expect(headlinesText(read, SINCE, NOW, 2)).toBe(
      [
        "News since Mon Dec 28 (4:00 PM ET), up to 2 a stock, newest first.",
        "- AAPL: Yorkville Ives Reiterates Outperform Rating on Apple (barchart.com, Tue 8:01 PM)",
        "- NVDA: US Policy Developments Regarding AI Chip Export Controls (uk.marketscreener.com, Tue 10:00 AM) · Digi Power X Secures $21.4 Million Customer Deposit for NVIDIA GPU Deployment (barchart.com, Tue 8:00 AM)",
        "1 stock more had none.",
      ].join("\n"),
    );
  });

  it("leaves out another company's story filed under the ticker, before the limit is counted", async () => {
    vendor(() => ({
      body: {
        news: [
          story("S", "Sherritt International Corporation Issues Early Warning Report", "2026-12-29T14:04:46Z"),
          story("S", "Sherritt International Corporation Announces Voting Results of 2026 Annual and Special Meeting", "2026-12-29T13:00:00Z"),
          story("S", "SentinelOne Named a Leader in Endpoint Protection", "2026-12-29T12:00:00Z"),
        ],
        next_page_token: null,
      },
    }));
    const read = (await readNews(["S"], SINCE, NOW, 1))!;
    expect(read.get("S")!.map((h) => h.title)).toEqual(["SentinelOne Named a Leader in Endpoint Protection"]);
  });

  it("a page the vendor refuses is news that couldn't be read, never a quiet night", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    vendor((page) => (page ? { status: 500, body: {} } : { body: PAGES[0] }));
    const read = await readNews(["AAPL", "NVDA"], SINCE, NOW);
    expect(read).toBeNull();
    expect(headlinesText(read, SINCE, NOW)).toBe("The news on our stocks couldn't be read this run.");
  });
});

describe("left without `since`, a read starts at the close before the last closed session (ER-204)", () => {
  it.each([
    ["9:00 Friday Dec 11: Wednesday's close", "2026-12-11T14:00:00Z", "2026-12-09T21:00:00.000Z"],
    ["2 PM Thursday, still trading: Tuesday's close", "2026-12-17T19:00:00Z", "2026-12-15T21:00:00.000Z"],
    ["5 PM Thursday, after the bell: Wednesday's close", "2026-12-17T22:00:00Z", "2026-12-16T21:00:00.000Z"],
    ["9:00 Monday: Thursday's close", "2026-12-14T14:00:00Z", "2026-12-10T21:00:00.000Z"],
    ["Saturday: Thursday's close", "2026-12-12T15:00:00Z", "2026-12-10T21:00:00.000Z"],
    ["9:00 Monday after Thanksgiving: Wednesday's close", "2026-11-30T14:00:00Z", "2026-11-25T21:00:00.000Z"],
    ["9:00 Tuesday after it: the half day's 1 PM close", "2026-12-01T14:00:00Z", "2026-11-27T18:00:00.000Z"],
    ["9:00 in summer time: 4 PM is 20:00 UTC", "2026-09-15T13:00:00Z", "2026-09-11T20:00:00.000Z"],
  ])("%s", (_when, now, since) => {
    expect(defaultSince(new Date(now)).toISOString()).toBe(since);
  });
});
