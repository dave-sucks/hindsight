/**
 * Use margin off, through place_trade's real entry point: a buy is paid from
 * cash; a short is a sale, not a buy, so it spends no cash and isn't checked,
 * and its reply says so; a waiting short holds no cash against the next buy.
 * DOCU at $62.50 (2026-09-09), the PEAD Specialist's $8,000 trade size.
 */

import { replayTool, thesisRow, agentConfigRow, accountRow, REPLAY_USER_ID, type Replay } from "@/lib/replay";

const APPROVALS = { requireApprovalBuysPaper: true, requireApprovalSellsPaper: true, requireApprovalBuysLive: true, requireApprovalSellsLive: true };

async function trade(direction: "LONG" | "SHORT", cash: number, order: Record<string, unknown>[] = []): Promise<Replay> {
  return replayTool("place-trade", "placeTrade", {
    seed: {
      thesis: [thesisRow({ id: "thesis_DOCU", ticker: "DOCU", status: "WATCHING", direction, horizon: "TARGET", setupId: "NONE", conviction: "MEDIUM" })],
      agentConfig: [agentConfigRow({ tradeSize: 8000, maxPositionTotal: 16000 })],
      account: [accountRow({ ...APPROVALS, useMargin: false, setupOverrides: {} })],
      order,
    },
    args: { ticker: "DOCU", direction, entry_price: 62.5, sell_if_below: direction === "LONG" ? 60 : 65, sell_reason: "Past the gap day.", thesis_id: "thesis_DOCU" },
    ctx: { runMode: "INTRADAY_TACTICAL", runEnvironment: "PAPER", tradeSize: 8000, maxOpenPositions: 6 },
    quotes: { DOCU: 62.5 },
    cash,
  });
}

describe("Use margin off: buys are paid from cash, shorts are not buys", () => {
  it("a full buy the cash can't pay is refused, and the reply names half, waiting, or the switch", async () => {
    const r = await trade("LONG", 5_000);
    expect(r.refused).toBe(true);
    expect(r.refusal?.message).toContain("this buy is $8,000.00");
    expect(r.refusal?.message).toContain("Half ($4,000.00) fits: propose it at half, or wait for cash. Or the owner turns Use margin on (Settings → Trade approvals).");
  });

  it("a short with no cash isn't refused as a buy, and its reply says why", async () => {
    const r = await trade("SHORT", 0);
    expect(r.refusal?.message ?? "").not.toContain("paid from cash");
    expect((r.result.data?.sizing as string[] | undefined)?.join(" ") ?? "").toContain("A short is a sale, not a buy: it spends no cash, so Use margin (the owner's setting) doesn't check it.");
  });

  it("a short waiting for approval holds no cash against a buy", async () => {
    const short = { id: "ord_short", positionId: "pos_x", userId: REPLAY_USER_ID, environment: "PAPER", symbol: "SNOW", side: "SELL", status: "AWAITING_APPROVAL", intent: "OPEN", quantity: 1000, proposedPrice: 200 };
    expect((await trade("LONG", 10_000, [short])).refused).toBe(false);
  });
});
