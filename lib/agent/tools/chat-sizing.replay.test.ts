/**
 * chat-sizing.replay.test.ts — a chat pinned to an analyst sizes by the
 * analyst's two settings, the same as its runs.
 *
 * The route built the tools' settings twice, by hand: the Run button's copy
 * carried the most in one stock, the chat's did not, and a scoped chat's add
 * took twice the largest trade as the cap. Both now come from
 * `analystToolSettings`, which the route calls for both doors; this test
 * builds the chat's tools from it and runs place_trade and the add through
 * their real entry points.
 *
 * Since g-sizing-ways (Dec 4, 2026) a buy is the analyst's trade size, full or
 * half, and an add half of it, trimmed to the room under the most in one
 * stock. The numbers: an $8,000 trade size and $12,000 in one stock.
 */
import { replayTool, thesisRow, positionRow, agentConfigRow, accountRow, REPLAY_ANALYST_ID, planTriggers, heldFloor } from "@/lib/replay";
import { analystToolSettings } from "@/lib/agent/tool-context";

const ROW = {
  sectors: [], exclusionList: [], marketCapMin: null, marketCapMax: null, maxOpenPositions: 5,
  tradeSize: 8000, maxPositionTotal: 12000,
};
const chat = { runMode: "PRINCIPAL_CHAT", runEnvironment: "PAPER", ...analystToolSettings(ROW, []) };
const seedBase = () => ({
  agentConfig: [agentConfigRow({ tradeSize: 8000, maxPositionTotal: 12000, maxOpenPositions: 5, riskPct: 1 })],
  // Buys and adds wait for the principal: the replay stops at the proposal.
  account: [accountRow({ requireApprovalBuysPaper: true, requireApprovalSellsPaper: true, requireApprovalBuysLive: true, requireApprovalSellsLive: true })],
});

describe("the tools' settings off the analyst's row", () => {
  it("carry the trade size and the most in one stock", () => {
    expect(analystToolSettings(ROW, ["AAA"])).toMatchObject({ watchlist: ["AAA"], tradeSize: 8000, maxPositionTotal: 12000, maxOpenPositions: 5 });
  });
});

describe("a scoped chat's new buy, sized by the analyst's settings", () => {
  const seed = () => ({
    ...seedBase(),
    // The $90 sale is 10% under the buy, at this analyst's widest stop (expert review 1.12-1).
    agentConfig: [agentConfigRow({ tradeSize: 8000, maxPositionTotal: 12000, maxOpenPositions: 5, autoStopPct: 10 })],
    thesis: [thesisRow({ id: "t_buy", ticker: "AAA", status: "WATCHING", direction: "LONG", setupId: "NONE", conviction: "MEDIUM", entryPrice: 100, targetPrice: 200, stopLoss: 50, analystId: REPLAY_ANALYST_ID, triggers: planTriggers({ entry: 100, target: 200, stop: 50 }) })],
  });
  const buy = { ticker: "AAA", direction: "LONG", entry_price: 100, sell_if_below: 90, sell_reason: "Under the base.", thesis_id: "t_buy" };

  it("with no size named, a full buy: the $8,000 trade size, 80 shares; the $90 floor sizes nothing", async () => {
    const { refused, result, db } = await replayTool("place-trade", "placeTrade", { seed: seed(), ctx: chat, args: buy, quotes: { AAA: 100 } });
    expect(refused).toBe(false);
    expect(result.data?.status).toBe("PROPOSED");
    expect(Number((db.store.order as Array<Record<string, unknown>>)[0].quantity)).toBe(80);
    expect((result.data?.sizing as string[]).join(" ")).toContain("A full buy: $8,000, this analyst's trade size, about 80 shares.");
  });

  it("half: $4,000, 40 shares", async () => {
    const { result, db } = await replayTool("place-trade", "placeTrade", { seed: seed(), ctx: chat, args: { ...buy, size: "half" }, quotes: { AAA: 100 } });
    expect(result.data?.status).toBe("PROPOSED");
    expect(Number((db.store.order as Array<Record<string, unknown>>)[0].quantity)).toBe(40);
    expect((result.data?.sizing as string[]).join(" ")).toContain("A half buy: $4,000, half this analyst's $8,000 trade size, about 40 shares.");
  });
});

describe("a scoped chat's add, sized by the analyst's settings", () => {
  // 100 shares held at $100 ($10,000): half the $8,000 trade size is $4,000,
  // more than the $2,000 left under the analyst's $12,000.
  const seed = () => ({
    ...seedBase(),
    thesis: [thesisRow({ id: "t_add", ticker: "AAA", status: "HOLDING", direction: "LONG", conviction: "MEDIUM", entryPrice: 100, targetPrice: 140, stopLoss: 90, analystId: REPLAY_ANALYST_ID, triggers: [heldFloor(90)] })],
    position: [positionRow({ id: "p_add", symbol: "AAA", analystId: REPLAY_ANALYST_ID, quantity: 100, avgCost: 100, stopLoss: 90, targetPrice: 140, thesisId: "t_add" })],
  });
  const add = { ticker: "AAA", note: "Pressing the winner on the hold of the breakout, per the seat's add rule." };
  const addDollars = (db: { store: Record<string, Array<Record<string, unknown>>> }) => Number(db.store.order[0].quantity) * 100;

  it("is trimmed to the room left under the analyst's most in one stock", async () => {
    const { refused, result, db } = await replayTool("add", "add", { seed: seed(), ctx: chat, args: add, quotes: { AAA: 100 } });
    expect(refused).toBe(false);
    expect(addDollars(db)).toBe(2000);
    expect(JSON.stringify(result.data)).toContain("Add: $2,000, the room left under the most this analyst may hold in one stock ($12,000); half the $8,000 trade size would be $4,000.");
  });

  it("without the most in one stock in the chat's settings, the cap is the trade size, never a hidden multiple: no room for the add", async () => {
    const { refused, result } = await replayTool("add", "add", { seed: seed(), ctx: { ...chat, maxPositionTotal: undefined }, args: add, quotes: { AAA: 100 } });
    expect(refused || result.data?.status === "FAILED").toBe(true);
    expect(JSON.stringify(result.data ?? {})).toContain("no room for another share");
  });
});
