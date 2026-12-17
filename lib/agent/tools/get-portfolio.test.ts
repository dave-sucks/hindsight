/**
 * get_portfolio prints the snapshot with the block's own writer (`portfolioPieceText`), so the tool and the
 * Market and portfolio block can't say the account two ways.
 */
import { replayTool } from "@/lib/replay";
import { STANDIN_SNAPSHOT } from "@/lib/agent/__fixtures__/portfolio-snapshot-standin";
import { portfolioPieceText } from "@/lib/portfolio/snapshot";

const run = (snapshot: unknown) =>
  replayTool("get-portfolio", "getPortfolio", {
    mocks: { "@/lib/portfolio/load-snapshot": () => ({ loadPortfolioSnapshot: jest.fn(async () => snapshot) }) },
    args: {},
  });

describe("get_portfolio", () => {
  it("replies with the block's snapshot text, word for word", async () => {
    const { result } = await run(STANDIN_SNAPSHOT);
    expect(result.summary).toBe(portfolioPieceText(STANDIN_SNAPSHOT));
    expect(result.summary).toContain("Value ");
    expect(result.summary).toContain("since the start:");
  });

  it("says so when the snapshot can't be read", async () => {
    const { result } = await run(null);
    expect(result.summary).toBe(portfolioPieceText(null));
  });
});
