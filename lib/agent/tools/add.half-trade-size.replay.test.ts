/**
 * CEG's adds, through the add tool's real entry point, on its real filled orders (LIVE):
 * OPEN 30 @ $280.33 on 2026-08-13, ADD 9 @ $265.46 on 09-14, ADD 12 @ $298.6059 on 10-06. The analyst's trade size
 * is $10,000, $20,000 in one stock. Sizing the add off everything paid once asked for $14,382 at the Nov 20 close of
 * $237.41. Since g-sizing-ways (Dec 4, 2026) an add is half the trade size, $5,000, trimmed to the room left under
 * the most in one stock; the market and the stop size nothing.
 */
import { replayTool, thesisRow, positionRow, agentConfigRow, accountRow, heldFloor, REPLAY_ANALYST_ID } from "@/lib/replay";

const OPEN = { id: "o_open", positionId: "position_CEG", symbol: "CEG", status: "FILLED", intent: "OPEN", side: "BUY", quantity: 30, filledQty: 30, filledPrice: 280.33 };
const ADD_1 = { id: "o_add1", positionId: "position_CEG", symbol: "CEG", status: "FILLED", intent: "ADD", side: "BUY", quantity: 9, filledQty: 9, filledPrice: 265.46 };
const ADD_2 = { id: "o_add2", positionId: "position_CEG", symbol: "CEG", status: "FILLED", intent: "ADD", side: "BUY", quantity: 12, filledQty: 12, filledPrice: 298.6059 };
/** SPY under its 50-day and above its 200-day: a cautious market. */
const CAUTIOUS_SPY = { id: "spy", ticker: "SPY", asOf: "2026-11-20", volumeFeed: "sip", computedAt: new Date("2026-11-20T11:30:00Z"), snapshot: { asOf: "2026-11-20", sma: { 20: 650, 50: 660, 150: 620, 200: 600 }, closes: [640], high20: 670, low20: 630, high52w: 700, low52w: 500, volumeAvg20: null, rsVsSpy: { "1M": 0, "3M": 0, "6M": 0 }, gaps: [], atr14: 8 } };

async function addAt(price: number, position: { quantity: number; avgCost: number; stopLoss: number }, orders: unknown[], over: { tradeSize?: number; indicators?: unknown[] } = {}) {
  const tradeSize = over.tradeSize ?? 10000;
  // The day of the snapshot, so it is read as current.
  jest.useFakeTimers({ now: new Date("2026-11-23T16:00:00Z"), doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  const r = await replayTool("add", "add", {
    seed: {
      thesis: [thesisRow({ id: "thesis_CEG", ticker: "CEG", status: "HOLDING", direction: "LONG", horizon: "COMPOUNDER", setupId: "COMPOUNDER_ACCUMULATION", conviction: "HIGH", analystId: REPLAY_ANALYST_ID, triggers: [heldFloor(position.stopLoss)] })],
      position: [positionRow({ id: "position_CEG", symbol: "CEG", analystId: REPLAY_ANALYST_ID, thesisId: "thesis_CEG", ...position })],
      order: orders as Record<string, unknown>[],
      agentConfig: [agentConfigRow({ tradeSize, maxPositionTotal: 20000, riskPct: 1 })],
      account: [accountRow({ requireApprovalBuysPaper: true, requireApprovalBuysLive: true, autoStopOnBuy: false })],
      ...(over.indicators ? { tickerIndicators: over.indicators as Record<string, unknown>[] } : {}),
    },
    ctx: { runMode: "INTRADAY_TACTICAL", runEnvironment: "PAPER", tradeSize, maxPositionTotal: 20000, maxOpenPositions: 10 },
    args: { ticker: "CEG" },
    quotes: { CEG: price },
  }).finally(() => jest.useRealTimers());
  expect(r.refused).toBe(false);
  const placed = (r.db.store.order as Array<{ id: string; quantity: number }>).filter((o) => !["o_open", "o_add1", "o_add2"].includes(o.id));
  expect(placed).toHaveLength(1);
  return { shares: placed[0].quantity, sizing: JSON.stringify(r.result.data?.sizing) };
}

const AFTER_THE_FIRST = { quantity: 30, avgCost: 280.33, stopLoss: 245 };
const TODAY = { quantity: 51, avgCost: 282.006094117647, stopLoss: 220 };

describe("CEG's add", () => {
  it("after the first buy: half the $10,000 trade size, 16 shares at $300", async () => {
    const { shares, sizing } = await addAt(300, AFTER_THE_FIRST, [OPEN]);
    expect(shares).toBe(16);
    expect(sizing).toContain("Add: $5,000, half this analyst's $10,000 trade size.");
  });

  it("a cautious market sizes it the same: the market halves nothing", async () => {
    const { shares, sizing } = await addAt(300, AFTER_THE_FIRST, [OPEN], { indicators: [CAUTIOUS_SPY] });
    expect(shares).toBe(16);
    expect(sizing).not.toContain("cautious");
  });

  it("a smaller trade size makes a smaller add: $3,000 at a $6,000 trade size", async () => {
    const { shares, sizing } = await addAt(300, AFTER_THE_FIRST, [OPEN], { tradeSize: 6000 });
    expect(shares).toBe(10);
    expect(sizing).toContain("Add: $3,000, half this analyst's $6,000 trade size.");
  });

  it("with its two adds filled, as today: still half the trade size, never the $14,382 paid so far", async () => {
    // 51 shares at $237.41 hold $12,108; $7,892 of room is more than the $5,000 half.
    const { shares, sizing } = await addAt(237.41, TODAY, [OPEN, ADD_1, ADD_2]);
    expect(sizing).toContain("Add: $5,000, half this analyst's $10,000 trade size.");
    expect(shares).toBe(21);
  });
});
