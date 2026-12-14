/**
 * A move to another analyst (g-who-moves): a card the owner answers like a trade. Staged, it is an Order waiting for
 * the owner with the analyst it goes to; approved, the holding is the new analyst's, the stock's triggers are as they
 * were (the floor included), and the new analyst's Writer is sent to file it under one of its playbooks.
 *
 * Replay: MU, held under Tech Leaders with no playbook since the Dec 3 one-off script; the Portfolio Manager proposes
 * moving it to the compounders' analyst. The review of #1246 added the cases a move must never break: MU's floor
 * fired and its sale card waits (the move must not withdraw it), the new analyst already holds or watches MU, and a
 * Holding refresh for the old analyst is still running.
 */

const db = {
  account: { findUnique: jest.fn() },
  position: { findMany: jest.fn(), findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  thesis: { findFirst: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  agentConfig: { findMany: jest.fn(), findFirst: jest.fn() },
  order: { create: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() },
  researchRun: { create: jest.fn(), update: jest.fn() },
  positionEvent: { create: jest.fn() },
  thesisUpdate: { create: jest.fn() },
  $transaction: jest.fn(),
};
const mockRequestWriterRun = jest.fn();
const mockInFlight = jest.fn();

jest.mock("@/lib/prisma", () => ({ prisma: db }));
jest.mock("@/lib/agent/thesis-writer-dispatch", () => ({
  writerRunRow: (args: { analystId: string; ticker: string; reason: string }) => ({ agentConfigId: args.analystId, ticker: args.ticker, brief: args.reason }),
  requestWriterRun: (...a: unknown[]) => mockRequestWriterRun(...a),
  findInFlightWriter: (...a: unknown[]) => mockInFlight(...a),
}));
jest.mock("@/lib/proposals/execute", () => {
  class ProposalExecutionError extends Error {
    constructor(public code: string, message: string) {
      super(message);
    }
  }
  return { ProposalExecutionError };
});

import { approveMove, stageMove } from "./move";
import { moveWords } from "./move-card";

const MU_POSITION = { id: "pos_mu", quantity: 12, analystId: "tech", environment: "PAPER", userId: "user_1", analyst: { name: "Tech Leaders" }, status: "OPEN", accountId: "acct_1" };
const ANALYSTS = [
  { id: "tech", name: "Tech Leaders", setupIds: ["BASE_BREAKOUT", "MOMENTUM_FLAG"], enabled: true },
  { id: "comp", name: "Quality Compounders", setupIds: ["COMPOUNDER_ACCUMULATION", "MA_PULLBACK"], enabled: true },
  { id: "ev", name: "EV Catalyst", setupIds: ["EVENT_RUNUP"], enabled: false },
];
const PROPOSER = { userId: "user_1", accountId: "acct_1", analystId: "tech", runEnvironment: "PAPER" as const };
const MOVE_ORDER = {
  id: "ord_move", status: "AWAITING_APPROVAL", intent: "MOVE", symbol: "MU", rationale: "A compounder now, not a breakout.", thesisId: "t_mu", positionId: "pos_mu",
  move: { toAnalystId: "comp", toAnalyst: "Quality Compounders", fromAnalyst: "Tech Leaders", setupId: "COMPOUNDER_ACCUMULATION" },
  position: MU_POSITION,
};

beforeEach(() => {
  jest.clearAllMocks();
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
  db.account.findUnique.mockResolvedValue({ cardWaitDays: 3 });
  db.position.findMany.mockResolvedValue([MU_POSITION]);
  db.position.findFirst.mockResolvedValue(null);
  db.thesis.findFirst.mockResolvedValue({ id: "t_mu" });
  db.thesis.findMany.mockResolvedValue([]);
  db.agentConfig.findMany.mockResolvedValue(ANALYSTS);
  db.order.findMany.mockResolvedValue([]);
  db.order.create.mockResolvedValue({ id: "ord_move" });
  db.order.findUnique.mockResolvedValue(MOVE_ORDER);
  db.order.updateMany.mockResolvedValue({ count: 1 });
  db.position.updateMany.mockResolvedValue({ count: 1 });
  db.thesisUpdate.create.mockResolvedValue({ id: "update_1" });
  db.agentConfig.findFirst.mockResolvedValue({ id: "comp", name: "Quality Compounders", tradingEnvironment: "PAPER", enabled: true });
  db.thesis.findUnique.mockResolvedValue({ id: "t_mu", status: "HOLDING" });
  db.researchRun.create.mockResolvedValue({ id: "run_writer" });
  mockInFlight.mockResolvedValue(null);
});

describe("staging a move", () => {
  it("is an order waiting for the owner, naming the analyst and the playbook", async () => {
    const out = await stageMove(PROPOSER, { ticker: "mu", toAnalyst: "quality compounders", setupId: "COMPOUNDER_ACCUMULATION" });
    expect(out).toMatchObject({ kind: "created", orderId: "ord_move", card: { toAnalystId: "comp", toAnalyst: "Quality Compounders", fromAnalyst: "Tech Leaders", setupId: "COMPOUNDER_ACCUMULATION" } });
    expect(db.order.create.mock.calls[0][0].data).toMatchObject({ intent: "MOVE", side: "MOVE", status: "AWAITING_APPROVAL", quantity: 12, thesisId: "t_mu", symbol: "MU" });
    // A move waits like every card: the owner's trading days, to that day's bell (expert review 1.13-1).
    expect(db.order.create.mock.calls[0][0].data.expiresAt).toBeInstanceOf(Date);
    expect(moveWords((out as unknown as { card: never }).card, "MU")).toMatch(/^Move MU to Quality Compounders/);
  });

  it("MU's floor fired and its sale waits: no move is made, the sale stays, and the reply says what waits", async () => {
    db.order.findMany.mockResolvedValue([{ id: "ord_sale", intent: "CLOSE", quantity: 12, position: { analyst: { name: "Tech Leaders" } } }]);
    const out = await stageMove(PROPOSER, { ticker: "MU", toAnalyst: "Quality Compounders" });
    expect(out).toEqual({ kind: "refused", message: "A sale of 12 shares of $MU, Tech Leaders's proposal, waits for the owner, and a move doesn't take a trade's place. No move proposed: once that trade is answered or withdrawn, propose the move again." });
    expect(db.order.create).not.toHaveBeenCalled();
    expect(db.order.updateMany).not.toHaveBeenCalled();
  });

  it.each([["ADD", "An add of 6 shares"], ["PARTIAL_CLOSE", "A trim of 6 shares"]])("a waiting %s stays too", async (intent, words) => {
    db.order.findMany.mockResolvedValue([{ id: "ord_t", intent, quantity: 6, position: null }]);
    const out = await stageMove(PROPOSER, { ticker: "MU", toAnalyst: "comp" });
    expect(out).toMatchObject({ kind: "refused", message: expect.stringMatching(new RegExp(`^${words} of \\$MU waits for the owner`)) });
    expect(db.order.updateMany).not.toHaveBeenCalled();
  });

  it("a move already waiting stays as it is, and the reply says a move waits", async () => {
    db.order.findMany.mockResolvedValue([{ id: "ord_old", intent: "MOVE", quantity: 12, position: { analyst: { name: "Tech Leaders" } } }]);
    expect(await stageMove(PROPOSER, { ticker: "MU", toAnalyst: "comp" })).toMatchObject({ kind: "same", orderId: "ord_old", analyst: "Tech Leaders" });
    expect(db.order.create).not.toHaveBeenCalled();
  });

  it("refuses the analyst it is already with, an analyst not on the book, and one that already holds the stock", async () => {
    expect(await stageMove(PROPOSER, { ticker: "MU", toAnalyst: "Tech Leaders" })).toMatchObject({ kind: "refused", message: expect.stringContaining("already with Tech Leaders") });
    expect(await stageMove(PROPOSER, { ticker: "MU", toAnalyst: "Biotech" })).toMatchObject({ kind: "refused", message: expect.stringContaining("Quality Compounders") });
    db.position.findFirst.mockResolvedValue({ id: "pos_comp_mu" });
    expect(await stageMove(PROPOSER, { ticker: "MU", toAnalyst: "comp" })).toMatchObject({ kind: "refused", message: expect.stringMatching(/^Quality Compounders already holds \$MU, and an analyst holds a stock once/) });
    expect(db.order.create).not.toHaveBeenCalled();
  });

  it("refuses an analyst the owner switched off (paused or retired), and lists only the ones that are on", async () => {
    expect(await stageMove(PROPOSER, { ticker: "MU", toAnalyst: "EV Catalyst" })).toEqual({
      kind: "refused",
      message: "EV Catalyst is switched off by the owner, so it takes no new stock. The analysts it can move to: Quality Compounders.",
    });
    expect(db.order.create).not.toHaveBeenCalled();
  });

  it("says when the new analyst watches the stock, and that the watch ends on approval", async () => {
    db.thesis.findMany.mockResolvedValue([{ id: "t_watch", status: "WATCHING" }]);
    expect(await stageMove(PROPOSER, { ticker: "MU", toAnalyst: "comp" })).toMatchObject({ kind: "created", note: "Quality Compounders watches $MU: once the move is approved, that watch is retired, replaced by the holding." });
  });

  it("names no playbook that isn't the new analyst's, and says so", async () => {
    const out = await stageMove(PROPOSER, { ticker: "MU", toAnalyst: "comp", setupId: "BASE_BREAKOUT" });
    expect(out).toMatchObject({ kind: "created", card: { setupId: null }, note: expect.stringContaining("isn't a playbook Quality Compounders trades") });
  });

  it("a run that names no book looks in both, and stages on the holding's", async () => {
    db.position.findMany.mockResolvedValue([{ ...MU_POSITION, environment: "LIVE" }]);
    await stageMove({ userId: "user_1", accountId: "acct_1", analystId: "tech" }, { ticker: "MU", toAnalyst: "comp" });
    expect(db.position.findMany.mock.calls[0][0].where).not.toHaveProperty("environment");
    expect(db.order.create.mock.calls[0][0].data).toMatchObject({ environment: "LIVE" });
  });
});

describe("approving a move", () => {
  it("the holding is the new analyst's, its triggers untouched (the stop included), and the new analyst's Writer is sent", async () => {
    const out = await approveMove("ord_move", "user_1");
    expect(out).toEqual({ ok: true, orderId: "ord_move", positionId: "pos_mu", intent: "MOVE", toAnalyst: "Quality Compounders", writerRunId: "run_writer" });

    expect(db.order.updateMany.mock.calls[0][0]).toEqual({ where: { id: "ord_move", status: "AWAITING_APPROVAL" }, data: { status: "APPROVED" } });
    expect(db.position.update).toHaveBeenCalledWith({ where: { id: "pos_mu" }, data: { analystId: "comp" } });
    // The thesis now hangs from the new analyst's run; nothing else on it is written: its triggers, the stop among them, stay.
    expect(db.thesis.update).toHaveBeenCalledTimes(1);
    expect(db.thesis.update.mock.calls[0][0]).toEqual({ where: { id: "t_mu" }, data: { researchRunId: "run_writer" } });
    expect(db.positionEvent.create.mock.calls[0][0].data).toMatchObject({ eventType: "MOVED" });
    const row = db.researchRun.create.mock.calls[0][0].data as { agentConfigId: string; brief: string };
    expect(row.agentConfigId).toBe("comp");
    expect(row.brief).toContain("A compounder now, not a breakout.");
    expect(mockRequestWriterRun).toHaveBeenCalledWith("run_writer", expect.objectContaining({ analystId: "comp", ticker: "MU", mode: "refresh", existingThesisId: "t_mu" }));
  });

  it("the new analyst's watch on the stock is retired, replaced by the holding, and its waiting buy comes down with its staged position", async () => {
    db.thesis.findMany.mockResolvedValue([{ id: "t_watch", status: "WATCHING" }]);
    db.order.findMany.mockResolvedValue([{ id: "ord_buy", positionId: "pos_staged" }]);
    await approveMove("ord_move", "user_1");
    expect(db.order.updateMany).toHaveBeenCalledWith({ where: { id: "ord_buy", status: "AWAITING_APPROVAL" }, data: { status: "WITHDRAWN", withdrawnReason: "the stock moved here from Tech Leaders" } });
    expect(db.position.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "pos_staged", status: "PENDING_APPROVAL" } }));
    expect(db.thesis.update).toHaveBeenCalledWith({ where: { id: "t_watch" }, data: { status: "RETIRED", retiredReason: "REPLACED" } });
    expect(db.thesisUpdate.create.mock.calls[0][0].data).toMatchObject({ thesisId: "t_watch", type: "SUPERSEDED", summary: "Watch ended: MU moved here from Tech Leaders as a holding" });
  });

  it("refused when the new analyst came to hold the stock since the card was made: nothing moves", async () => {
    db.thesis.findMany.mockResolvedValue([{ id: "t_comp_mu", status: "HOLDING" }]);
    await expect(approveMove("ord_move", "user_1")).rejects.toMatchObject({ code: "ALREADY_HELD" });
    expect(db.position.update).not.toHaveBeenCalled();
    expect(db.order.updateMany).not.toHaveBeenCalled();
  });

  it("waits while a research run on the stock is under way, so the old analyst's run can't save after the move", async () => {
    mockInFlight.mockResolvedValue({ id: "run_old", agentConfigId: "tech", startedAt: new Date(), status: "RUNNING" });
    await expect(approveMove("ord_move", "user_1")).rejects.toMatchObject({ code: "RESEARCH_RUNNING" });
    expect(mockInFlight).toHaveBeenCalledWith("acct_1", "MU");
    expect(db.position.update).not.toHaveBeenCalled();
  });

  it("refused when the owner switched the new analyst off since the card was made: nothing moves", async () => {
    db.agentConfig.findFirst.mockResolvedValue({ id: "comp", name: "Quality Compounders", tradingEnvironment: "PAPER", enabled: false });
    await expect(approveMove("ord_move", "user_1")).rejects.toMatchObject({ code: "ANALYST_OFF", message: "Quality Compounders is switched off by the owner, so it takes no new stock. MU stays where it is." });
    expect(db.position.update).not.toHaveBeenCalled();
    expect(db.order.updateMany).not.toHaveBeenCalled();
  });

  it("a sold holding is refused, and nothing moves", async () => {
    db.order.findUnique.mockResolvedValue({ ...MOVE_ORDER, position: { ...MU_POSITION, status: "CLOSED" } });
    await expect(approveMove("ord_move", "user_1")).rejects.toMatchObject({ code: "POSITION_CLOSED" });
    expect(db.position.update).not.toHaveBeenCalled();
  });
});
