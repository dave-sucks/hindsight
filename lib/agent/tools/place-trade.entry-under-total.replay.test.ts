/**
 * A buy never exceeds the most the analyst may hold in one stock. Its trade
 * size could sit above that cap (a cap stamped at Create, then the trade size
 * raised; a save now raises the cap with it), and a first buy over the cap
 * refused every add after it.
 *
 * TRV, the Secular Compounder's real watched row (HIGH, buy $398.70, floor
 * $382.40). The Compounder's $20,000 most in one stock, with its trade size
 * raised to $25,000.
 */
import { replayTool, thesisRow, agentConfigRow, accountRow, REPLAY_ANALYST_ID, planTriggers } from "@/lib/replay";

const LIMITS = { tradeSize: 25000, maxPositionTotal: 20000 };

it("TRV is capped at the $20,000 most in one stock, not the $25,000 trade size", async () => {
  const { refused, refusal, result, db } = await replayTool("place-trade", "placeTrade", {
    seed: {
      thesis: [
        thesisRow({
          id: "thesis_TRV", ticker: "TRV", status: "WATCHING", direction: "LONG", horizon: "COMPOUNDER", setupId: "BASE_BREAKOUT", conviction: "HIGH",
          entryPrice: 398.7, targetPrice: 431.5, stopLoss: 382.4, analystId: REPLAY_ANALYST_ID,
          triggers: planTriggers({ entry: 398.7, target: 431.5, stop: 382.4 }),
        }),
      ],
      agentConfig: [agentConfigRow({ ...LIMITS, riskPct: 1 })],
      account: [accountRow({ requireApprovalBuysPaper: true, requireApprovalBuysLive: true })],
    },
    ctx: { runMode: "INTRADAY_TACTICAL", runEnvironment: "PAPER", ...LIMITS, maxOpenPositions: 10 },
    args: { ticker: "TRV", direction: "LONG", entry_price: 398.7, sell_if_below: 382.4, sell_reason: "Under the swing high turned support.", thesis_id: "thesis_TRV", size: "full" },
    quotes: { TRV: 398.7 },
  });
  expect([refused, refusal]).toEqual([false, null]);
  const sizing = (result.data?.sizing as string[]).join(" ");
  expect(sizing).toContain("A full buy would be $25,000; capped at the most this analyst may hold in one stock, $20,000: about 50 shares.");
  expect((db.store.order as Array<{ quantity: number }>)[0].quantity).toBe(50);
});
