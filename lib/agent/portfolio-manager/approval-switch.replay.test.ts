/**
 * The Portfolio Manager's trades go through the owner's approval switch like
 * every run's, through each trade tool's own execute (change 5.7-10, the
 * owner's call, Dec 4, 2026: until then a flag made them wait whatever the
 * switches said). With the PAPER sell switch off its sale and its trim go to
 * the broker; with it on, each is a proposal.
 */
import { replayTool, thesisRow, positionRow, accountRow, REPLAY_ANALYST_ID } from "@/lib/replay";

const seed = (switchOn: boolean) => ({
  thesis: [thesisRow({ id: "t_aaa", ticker: "AAA", status: "HOLDING", analystId: REPLAY_ANALYST_ID })],
  position: [positionRow({ symbol: "AAA", status: "OPEN", quantity: 100, avgCost: 100 })],
  account: [accountRow({ requireApprovalSellsPaper: switchOn, requireApprovalBuysPaper: switchOn })],
});
const awaiting = (db: { store: Record<string, unknown[]> }) => (db.store.order as Array<{ status?: string }> | undefined)?.filter((o) => o.status === "AWAITING_APPROVAL") ?? [];
const manager = { runMode: "PORTFOLIO_MANAGER" };

describe("the Portfolio Manager's trades follow the owner's approval switch", () => {
  it("its sale is not held with the switch off", async () => {
    const { db } = await replayTool("sell", "sell", { seed: seed(false), ctx: manager, args: { ticker: "AAA" }, quotes: { AAA: 101 } });
    expect(awaiting(db)).toHaveLength(0);
  });

  it("its trim is not held with the switch off", async () => {
    const { db } = await replayTool("sell", "sell", { seed: seed(false), ctx: manager, args: { ticker: "AAA", percent: 50 }, quotes: { AAA: 101 } });
    expect(awaiting(db)).toHaveLength(0);
  });

  it("its sale is a proposal with the switch on", async () => {
    const { result, db } = await replayTool("sell", "sell", { seed: seed(true), ctx: manager, args: { ticker: "AAA" }, quotes: { AAA: 101 } });
    expect(JSON.stringify(result)).toMatch(/AWAITING_APPROVAL|awaiting/i);
    expect(awaiting(db)).toHaveLength(1);
  });

  it("its trim is a proposal with the switch on", async () => {
    const { db } = await replayTool("sell", "sell", { seed: seed(true), ctx: manager, args: { ticker: "AAA", percent: 50 }, quotes: { AAA: 101 } });
    expect(awaiting(db)).toHaveLength(1);
  });
});
