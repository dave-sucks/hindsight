/**
 * The Market and portfolio block every agent that decides on stocks is given:
 * the market numbers, written by code for the request, the latest market digest, the portfolio snapshot, written for the request,
 * and the latest portfolio digest, each stamped with when it was written. A part
 * that can't be read says so; the block never throws.
 * Stand-in book (lib/agent/__fixtures__/portfolio-snapshot-standin.ts).
 */
import { STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";
import { snapshotText } from "@/lib/portfolio/snapshot";
import { STANDIN_MARKET_NUMBERS } from "@/lib/agent/__fixtures__/market-numbers-standin";
import { marketNumbersText } from "@/lib/market-data/market-numbers";

const loadPortfolioSnapshot = jest.fn();
const loadMarketNumbers = jest.fn();
jest.mock("@/lib/market-data/load-market-numbers", () => ({ loadMarketNumbers: (...a: unknown[]) => loadMarketNumbers(...a) }));
const findFirst = jest.fn();
const marketFindFirst = jest.fn();
jest.mock("@/lib/portfolio/load-snapshot", () => ({ loadPortfolioSnapshot: (...a: unknown[]) => loadPortfolioSnapshot(...a) }));
// The newest write-up of each digest (lib/agent/writeups.ts): the market's and the evening summary's.
jest.mock("@/lib/agent/writeups", () => ({
  newestWriteup: (book: unknown, mode: string, opts: unknown) => (mode === "MARKET_REVIEWER" ? marketFindFirst(book, opts) : findFirst(book, opts)),
}));
jest.mock("@/lib/agent/market-reviewer/run", () => ({ REVIEWER_RUN_MODE: "MARKET_REVIEWER" }));
jest.mock("@/lib/agent/digest-writer", () => ({ DIGEST_RUN_MODE: "PORTFOLIO_DIGEST" }));

import { BLOCK_HEADING, loadPortfolioPieces, withoutLinks, type BlockArgs } from "./portfolio-block";

/** The block as an agent prints it: its heading, then its parts. */
const blockText = async (args: BlockArgs) => [BLOCK_HEADING, ...(await loadPortfolioPieces(args)).map((p) => p.text)].join("\n\n");

const NOW = new Date("2026-11-12T13:00:00Z"); // 8 AM ET, Thu Nov 12
const DIGEST = { text: "The account had a good day.", createdAt: new Date("2026-11-12T01:00:00Z") }; // 8 PM ET, Wed Nov 11
const MARKET = { text: "### Market overview\n\nStocks rose.\n\nSources: [Reuters](https://example.com/r)", createdAt: new Date("2026-11-11T12:40:00Z") }; // 7:40 AM ET, Wed Nov 11
const NUMBERS_PART = `### Market numbers (as of Thu, Nov 12, 8:00 AM ET)\n${marketNumbersText(STANDIN_MARKET_NUMBERS)}`;
// A link reaches the agent as its words alone (expert review 2.3).
const MARKET_PART = "### Market digest (written Wed, Nov 11, 7:40 AM ET)\n#### Market overview\n\nStocks rose.\n\nSources: Reuters";

beforeEach(() => {
  loadPortfolioSnapshot.mockReset().mockResolvedValue(STANDIN_SNAPSHOT);
  loadMarketNumbers.mockReset().mockResolvedValue(STANDIN_MARKET_NUMBERS);
  findFirst.mockReset().mockResolvedValue(DIGEST);
  marketFindFirst.mockReset().mockResolvedValue(MARKET);
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("the market digest an agent reads", () => {
  it("names each source by its site; the address and its tracking tags stay on the owner's page (Dec 2's digest)", () => {
    const dec2 =
      "AP said yields jumped after strong U.S. economic reports. ([apnews.com](https://apnews.com/article/75aba9fb5759b3e8046092cf4f69f3f3?utm_source=openai)) " +
      "Health care lagged. ([ase-bot.live](https://ase-bot.live/resources/tuesday-close-december-1-2026?utm_source=openai))";
    expect(withoutLinks(dec2)).toBe("AP said yields jumped after strong U.S. economic reports. (apnews.com) Health care lagged. (ase-bot.live)");
  });

  it("leaves text that only looks like a link alone", () => {
    expect(withoutLinks("Copa [CPA] (held) rose 2%.")).toBe("Copa [CPA] (held) rose 2%.");
  });
});

describe("the Market and portfolio block", () => {
  it("is the market numbers first, then the market digest, the snapshot's text and the latest digest stamped with when it was written", async () => {
    const block = await blockText({ accountId: "acct", environment: "LIVE", now: NOW });
    expect(block).toBe(
      ["## Market and portfolio", "", NUMBERS_PART, "", MARKET_PART, "", "### Portfolio snapshot", snapshotText(STANDIN_SNAPSHOT), "", "### Portfolio digest (written Wed, Nov 11, 8:00 PM ET)", "The account had a good day."].join("\n"),
    );
    expect(loadPortfolioSnapshot).toHaveBeenCalledWith({ accountId: "acct", environment: "LIVE", now: NOW });
    // The numbers are the market's: no stock's report date (ER-150: it is on the stock's own line).
    expect(loadMarketNumbers).toHaveBeenCalledWith({ now: NOW });
    // The evening digest is the 8 PM run's newest write-up as of the run (lib/agent/writeups.ts): a row the old writer
    // wrote with no run (gpt-4o, from the run-log dump) is in no write-up, so it is never given to an agent (T-21).
    expect(findFirst).toHaveBeenCalledWith({ accountId: "acct", environment: "LIVE" }, { now: NOW });
  });

  it("the market digest's own section headings sit one level down, inside its part", async () => {
    const block = await blockText({ accountId: "acct", environment: "LIVE", now: NOW });
    expect(block).toContain("#### Market overview");
    expect(block.match(/^### /gm)).toEqual(["### ", "### ", "### ", "### "]);
    expect(marketFindFirst).toHaveBeenCalledWith({ accountId: "acct", environment: "LIVE" }, { now: NOW });
  });

  it("any heading in the market digest, even a stray # or ##, sits below the block's own", async () => {
    marketFindFirst.mockResolvedValue({ ...MARKET, text: "# Today\n\n## Overview\n\nStocks rose." });
    const block = await blockText({ accountId: "acct", environment: "LIVE", now: NOW });
    expect(block).toContain("#### Today\n\n#### Overview\n\nStocks rose.");
    expect(block.match(/^#{1,2} /gm)).toEqual(["## "]);
  });

  it("an old market digest is still sent, stamped with when it was written: the agent judges its age", async () => {
    marketFindFirst.mockResolvedValue({ ...MARKET, createdAt: new Date("2026-11-06T12:40:00Z") });
    const block = await blockText({ accountId: "acct", environment: "LIVE", now: NOW });
    expect(block).toContain("### Market digest (written ");
    expect(block).toContain("Stocks rose.");
  });

  it("no market digest yet (before the first 7:30 run) reads as none; a failed read says so", async () => {
    marketFindFirst.mockResolvedValue(null);
    expect(await blockText({ accountId: "acct", environment: "LIVE", now: NOW })).toContain("### Market digest\nNone written yet.\n\n### Portfolio snapshot");
    marketFindFirst.mockRejectedValue(new Error("no such table"));
    expect(await blockText({ accountId: "acct", environment: "LIVE", now: NOW })).toContain("### Market digest\nIt couldn't be read this run.\n\n### Portfolio snapshot");
  });

  it("an old portfolio digest is still sent, stamped with when it was written", async () => {
    findFirst.mockResolvedValue({ ...DIGEST, createdAt: new Date("2026-11-07T01:00:00Z") });
    const block = await blockText({ accountId: "acct", environment: "LIVE", now: NOW });
    expect(block).toContain("### Portfolio digest (written ");
    expect(block).toContain("The account had a good day.");
  });

  it("market numbers that can't be read say so in one line; the rest of the block still prints", async () => {
    loadMarketNumbers.mockRejectedValue(new Error("Alpaca 503"));
    const block = await blockText({ accountId: "acct", environment: "LIVE", now: NOW });
    expect(block).toBe(
      ["## Market and portfolio", "", "### Market numbers", "The market numbers couldn't be read for this request.", "", MARKET_PART, "", "### Portfolio snapshot", snapshotText(STANDIN_SNAPSHOT), "", "### Portfolio digest (written Wed, Nov 11, 8:00 PM ET)", "The account had a good day."].join("\n"),
    );
  });

  it("a snapshot that can't be read says so in one line; the digest still comes", async () => {
    loadPortfolioSnapshot.mockRejectedValue(new Error("broker 503"));
    const block = await blockText({ accountId: "acct", environment: "LIVE", now: NOW });
    expect(block).toContain("### Portfolio snapshot\nThe portfolio snapshot couldn't be read for this request.");
    expect(block).toContain("The account had a good day.");
  });

  it("never throws: a database that can't be read gives the block's heading and one line", async () => {
    findFirst.mockImplementation(() => {
      throw new Error("no such table");
    });
    const block = await blockText({ accountId: "acct", environment: "PAPER", now: NOW });
    expect(block).toBe("## Market and portfolio\n\nThe portfolio snapshot and the digest couldn't be read for this request.");
  });
});

describe("a slow snapshot", () => {
  it("is given up at the caller's wait, and the block says so", async () => {
    jest.useFakeTimers();
    try {
      loadPortfolioSnapshot.mockImplementation(() => new Promise(() => {}));
      const pending = blockText({ accountId: "acct", environment: "LIVE", now: NOW, waitMs: 5_000 });
      await jest.advanceTimersByTimeAsync(5_000);
      expect(await pending).toContain("### Portfolio snapshot\nThe portfolio snapshot couldn't be read for this request.");
    } finally {
      jest.useRealTimers();
    }
  });

  it("slow market numbers are given up at the same wait, and the snapshot still prints", async () => {
    jest.useFakeTimers();
    try {
      loadMarketNumbers.mockImplementation(() => new Promise(() => {}));
      const pending = blockText({ accountId: "acct", environment: "LIVE", now: NOW, waitMs: 5_000 });
      await jest.advanceTimersByTimeAsync(5_000);
      const block = await pending;
      expect(block).toContain("### Market numbers\nThe market numbers couldn't be read for this request.");
      expect(block).toContain(`### Portfolio snapshot\n${snapshotText(STANDIN_SNAPSHOT)}`);
    } finally {
      jest.useRealTimers();
    }
  });
});
