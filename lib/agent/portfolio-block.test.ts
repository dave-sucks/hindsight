/**
 * The Market and portfolio block: the portfolio snapshot, written for the request,
 * and the latest portfolio digest, stamped with when it was written. A part
 * that can't be read says so; the block never throws.
 * Stand-in book (lib/agent/__fixtures__/portfolio-snapshot-standin.ts).
 */
import { STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";
import { snapshotText } from "@/lib/portfolio/snapshot";

const loadPortfolioSnapshot = jest.fn();
const findFirst = jest.fn();
jest.mock("@/lib/portfolio/load-snapshot", () => ({ loadPortfolioSnapshot: (...a: unknown[]) => loadPortfolioSnapshot(...a) }));
// The newest write-up of the evening summary (lib/agent/writeups.ts).
jest.mock("@/lib/agent/writeups", () => ({ newestWriteup: (book: unknown, _mode: string, opts: unknown) => findFirst(book, opts) }));
jest.mock("@/lib/agent/digest-writer", () => ({ DIGEST_RUN_MODE: "PORTFOLIO_DIGEST" }));

import { BLOCK_HEADING, loadPortfolioPieces, type BlockArgs } from "./portfolio-block";

/** The block as an agent prints it: its heading, then its parts. */
const blockText = async (args: BlockArgs) => [BLOCK_HEADING, ...(await loadPortfolioPieces(args)).map((p) => p.text)].join("\n\n");

const NOW = new Date("2026-11-12T13:00:00Z"); // 8 AM ET, Thu Nov 12
const DIGEST = { text: "The account had a good day.", createdAt: new Date("2026-11-12T01:00:00Z") }; // 8 PM ET, Wed Nov 11

beforeEach(() => {
  loadPortfolioSnapshot.mockReset().mockResolvedValue(STANDIN_SNAPSHOT);
  findFirst.mockReset().mockResolvedValue(DIGEST);
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("the Market and portfolio block", () => {
  it("is the snapshot's text, then the latest digest stamped with when it was written", async () => {
    const block = await blockText({ accountId: "acct", environment: "LIVE", now: NOW });
    expect(block).toBe(
      ["## Market and portfolio", "", "### Portfolio snapshot", snapshotText(STANDIN_SNAPSHOT), "", "### Portfolio digest (written Wed, Nov 11, 8:00 PM ET)", "The account had a good day."].join("\n"),
    );
    expect(loadPortfolioSnapshot).toHaveBeenCalledWith({ accountId: "acct", environment: "LIVE", now: NOW });
    // The evening digest is the 8 PM run's newest write-up as of the run (lib/agent/writeups.ts): a row the old writer
    // wrote with no run (gpt-4o, from the run-log dump) is in no write-up, so it is never given to an agent (T-21).
    expect(findFirst).toHaveBeenCalledWith({ accountId: "acct", environment: "LIVE" }, { now: NOW });
  });

  it("an old portfolio digest is still sent, stamped with when it was written", async () => {
    findFirst.mockResolvedValue({ ...DIGEST, createdAt: new Date("2026-11-07T01:00:00Z") });
    const block = await blockText({ accountId: "acct", environment: "LIVE", now: NOW });
    expect(block).toContain("### Portfolio digest (written ");
    expect(block).toContain("The account had a good day.");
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
});
