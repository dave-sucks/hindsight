/**
 * "Our history" names the seat's open thesis, not merely its newest
 * (health check, Dec 9). Tech Leaders holds NVDA on an Aug 30 thesis; a
 * retired Nov 18 thesis on the same seat is newer, and get_stock_data told the
 * Dec 9 morning run "we stopped watching it on Nov 25" while it held 33 shares.
 * The dates and statuses are production's; the rest is the replay's.
 */
import { replayRead, thesisRow, agentConfigRow, REPLAY_ANALYST_ID, REPLAY_ACCOUNT_ID } from "@/lib/replay";

const holding = thesisRow({
  id: "thesis_nvda_holding",
  ticker: "NVDA",
  status: "HOLDING",
  createdAt: new Date("2026-08-30T14:00:00Z"),
  researchUpdatedAt: new Date("2026-12-04T15:00:00Z"),
});
const retired = thesisRow({
  id: "thesis_nvda_retired",
  ticker: "NVDA",
  status: "RETIRED",
  retiredReason: "DROPPED",
  createdAt: new Date("2026-11-18T14:00:00Z"),
  closedAt: new Date("2026-11-25T15:00:00Z"),
});

const history = async (theses: ReturnType<typeof thesisRow>[]) => {
  const { result, crashed } = await replayRead("get-stock-data", "readStockData", (read, ctx) => read(["NVDA"] as never, { ctx } as never), {
    seed: { agentConfig: [agentConfigRow({ name: "Tech Leaders" })], thesis: theses },
    ctx: { runMode: "MORNING_RESEARCH", analystId: REPLAY_ANALYST_ID, accountId: REPLAY_ACCOUNT_ID },
    args: { tickers: ["NVDA"] },
    quotes: { NVDA: 132.82 },
  });
  expect(crashed).toBe(false);
  return String((result as { data: { stocks: Array<{ priorCoverage?: string }> } }).data.stocks[0].priorCoverage);
};

describe("NVDA: our history names the open thesis over a newer ended one", () => {
  it("a holding with a newer retired thesis reads as a holding", async () => {
    const text = await history([holding, retired]);
    expect(text).toContain("Our thesis on it is a holding");
    expect(text).not.toContain("dropped");
  });

  it("with no open thesis, the newest ended one is still told", async () => {
    const text = await history([retired]);
    // Its line, the one get_theses writes for it (no closes stored in the replay, so no price then).
    expect(text).toContain("Our last thesis on it: NVDA · dropped Nov 25 · ");
    expect(text).toContain("id thesis_nvda_retired");
    expect(text).not.toContain("get_theses");
  });
});
