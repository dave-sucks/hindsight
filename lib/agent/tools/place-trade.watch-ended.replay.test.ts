/**
 * A buy sent with no card (buy approvals off) is written under its watch's lock, the lock the write that ends a
 * watch takes (lib/proposals/watch-ends.ts): a watch that ended since the run read it has nothing to buy on, so
 * nothing is written or sent. Found in the second read of #1317. TRV's watched row, as in the size cap's replay.
 */
import { replayTool, thesisRow, agentConfigRow, accountRow, REPLAY_ANALYST_ID, planTriggers } from "@/lib/replay";

const LIMITS = { tradeSize: 20000, maxPositionTotal: 20000 };
const buy = (status: string) =>
  replayTool("place-trade", "placeTrade", {
    seed: {
      thesis: [
        thesisRow({
          id: "thesis_TRV", ticker: "TRV", status, direction: "LONG", horizon: "COMPOUNDER", setupId: "BASE_BREAKOUT", conviction: "HIGH",
          entryPrice: 398.7, stopLoss: 382.4, analystId: REPLAY_ANALYST_ID, triggers: planTriggers({ entry: 398.7, target: 431.5, stop: 382.4 }),
        }),
      ],
      agentConfig: [agentConfigRow({ ...LIMITS, riskPct: 1 })],
      account: [accountRow({ requireApprovalBuysPaper: false, requireApprovalBuysLive: false })],
    },
    ctx: { runMode: "INTRADAY_TACTICAL", runEnvironment: "PAPER", ...LIMITS, maxOpenPositions: 10 },
    args: { ticker: "TRV", direction: "LONG", entry_price: 398.7, sell_if_below: 382.4, sell_reason: "Under the swing high turned support.", thesis_id: "thesis_TRV", size: "full" },
    quotes: { TRV: 398.7 },
  });

describe("place_trade's sent buy and a watch that ended", () => {
  it.each(["RETIRED", "PASSED"])("a %s watch: refused in words, nothing written, nothing sent", async (status) => {
    const { result, db, sends } = await buy(status);
    expect(result.data?.success).toBe(false);
    expect(String(result.data?.message)).toBe("TRV is no longer watched: its watch ended before the buy was written, so nothing was bought.");
    expect([db.store.position ?? [], db.store.order ?? []]).toEqual([[], []]);
    expect(sends.filter((s) => /order/i.test(String((s as { kind?: string }).kind ?? "")))).toEqual([]);
  }, 30_000);

  it("a watch still open: the buy is written", async () => {
    const { db } = await buy("WATCHING");
    expect((db.store.order as Array<{ symbol: string }>).map((o) => o.symbol)).toEqual(["TRV"]);
  }, 30_000);
});
