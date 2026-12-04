/**
 * A move to another analyst (g-who-moves): a card the owner answers like a trade. Staged, it is an Order waiting for
 * the owner with the analyst it goes to; approved, the holding is the new analyst's, the stock's triggers are as they
 * were (the floor included), and the new analyst's Writer is sent to file it under one of its playbooks.
 *
 * Replay: MU, held under Tech Leaders with no playbook since the Dec 3 one-off script; the Portfolio Manager proposes
 * moving it to the compounders' analyst.
 */

const db = {
  position: { findMany: jest.fn(), update: jest.fn() },
  thesis: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  agentConfig: { findMany: jest.fn(), findFirst: jest.fn() },
  order: { create: jest.fn(), findUnique: jest.fn(), updateMany: jest.fn() },
  researchRun: { create: jest.fn(), update: jest.fn() },
  positionEvent: { create: jest.fn() },
  thesisUpdate: { create: jest.fn() },
  $transaction: jest.fn(),
};
const mockMakeRoomFor = jest.fn();
const mockRequestWriterRun = jest.fn();

jest.mock("@/lib/prisma", () => ({ prisma: db }));
jest.mock("@/lib/proposals/one-card", () => ({ makeRoomFor: (...a: unknown[]) => mockMakeRoomFor(...a) }));
jest.mock("@/lib/agent/thesis-writer-dispatch", () => ({
  writerRunRow: (args: { analystId: string; ticker: string; reason: string }) => ({ agentConfigId: args.analystId, ticker: args.ticker, brief: args.reason }),
  requestWriterRun: (...a: unknown[]) => mockRequestWriterRun(...a),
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
  { id: "tech", name: "Tech Leaders", setupIds: ["BASE_BREAKOUT", "MOMENTUM_FLAG"] },
  { id: "comp", name: "Quality Compounders", setupIds: ["COMPOUNDER_ACCUMULATION", "MA_PULLBACK"] },
];

beforeEach(() => {
  jest.clearAllMocks();
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db));
  db.position.findMany.mockResolvedValue([MU_POSITION]);
  db.thesis.findFirst.mockResolvedValue({ id: "t_mu" });
  db.agentConfig.findMany.mockResolvedValue(ANALYSTS);
  db.order.create.mockResolvedValue({ id: "ord_move" });
  mockMakeRoomFor.mockResolvedValue({ same: null, replaced: [{ id: "ord_trim" }] });
});

describe("a move card", () => {
  it("is staged as an order waiting for the owner, under the one-card rule, naming the analyst and the playbook", async () => {
    const out = await stageMove({ userId: "user_1", accountId: "acct_1", analystId: "tech", runEnvironment: "PAPER" }, { ticker: "mu", toAnalyst: "quality compounders", setupId: "COMPOUNDER_ACCUMULATION" });
    expect(out).toMatchObject({ kind: "created", orderId: "ord_move", replaced: ["ord_trim"], card: { toAnalystId: "comp", toAnalyst: "Quality Compounders", fromAnalyst: "Tech Leaders", setupId: "COMPOUNDER_ACCUMULATION" } });
    expect(mockMakeRoomFor.mock.calls[0][1]).toMatchObject({ thesisId: "t_mu", positionId: "pos_mu", intent: "MOVE" });
    expect(db.order.create.mock.calls[0][0].data).toMatchObject({ intent: "MOVE", side: "MOVE", status: "AWAITING_APPROVAL", quantity: 12, thesisId: "t_mu", symbol: "MU" });
    expect(moveWords((out as unknown as { card: never }).card, "MU")).toMatch(/^Move MU to Quality Compounders/);
  });

  it("refuses the analyst it is already with, and an analyst that doesn't trade the book, listing the ones it can go to", async () => {
    const same = await stageMove({ userId: "user_1", accountId: "acct_1", analystId: "tech" }, { ticker: "MU", toAnalyst: "Tech Leaders" });
    expect(same).toMatchObject({ kind: "refused", message: expect.stringContaining("already with Tech Leaders") });
    const none = await stageMove({ userId: "user_1", accountId: "acct_1", analystId: "tech" }, { ticker: "MU", toAnalyst: "Biotech" });
    expect(none).toMatchObject({ kind: "refused", message: expect.stringContaining("Quality Compounders") });
    expect(db.order.create).not.toHaveBeenCalled();
  });

  it("names no playbook that isn't the new analyst's, and says so", async () => {
    const out = await stageMove({ userId: "user_1", accountId: "acct_1", analystId: "tech" }, { ticker: "MU", toAnalyst: "comp", setupId: "BASE_BREAKOUT" });
    expect(out).toMatchObject({ kind: "created", card: { setupId: null }, note: expect.stringContaining("isn't a playbook Quality Compounders trades") });
  });

  it("approved: the holding is the new analyst's, its triggers untouched (the stop included), and the new analyst's Writer is sent", async () => {
    db.order.findUnique.mockResolvedValue({
      id: "ord_move", status: "AWAITING_APPROVAL", intent: "MOVE", symbol: "MU", rationale: "A compounder now, not a breakout.", thesisId: "t_mu", positionId: "pos_mu",
      move: { toAnalystId: "comp", toAnalyst: "Quality Compounders", fromAnalyst: "Tech Leaders", setupId: "COMPOUNDER_ACCUMULATION" },
      position: MU_POSITION,
    });
    db.agentConfig.findFirst.mockResolvedValue({ id: "comp", name: "Quality Compounders", tradingEnvironment: "PAPER" });
    db.thesis.findUnique.mockResolvedValue({ id: "t_mu", status: "HOLDING" });
    db.order.updateMany.mockResolvedValue({ count: 1 });
    db.researchRun.create.mockResolvedValue({ id: "run_writer" });

    const out = await approveMove("ord_move", "user_1");
    expect(out).toEqual({ ok: true, orderId: "ord_move", positionId: "pos_mu", intent: "MOVE", toAnalyst: "Quality Compounders", writerRunId: "run_writer" });

    expect(db.order.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: "ord_move", status: "AWAITING_APPROVAL" }, data: { status: "APPROVED" } });
    expect(db.position.update).toHaveBeenCalledWith({ where: { id: "pos_mu" }, data: { analystId: "comp" } });
    // The thesis now hangs from the new analyst's run; nothing else on it is written: its triggers, the stop among them, stay.
    expect(db.thesis.update).toHaveBeenCalledTimes(1);
    expect(db.thesis.update.mock.calls[0][0]).toEqual({ where: { id: "t_mu" }, data: { researchRunId: "run_writer" } });
    // The Writer's brief names the move and its reason, for the new analyst.
    const row = db.researchRun.create.mock.calls[0][0].data as { agentConfigId: string; brief: string };
    expect(row.agentConfigId).toBe("comp");
    expect(row.brief).toContain("A compounder now, not a breakout.");
    expect(mockRequestWriterRun).toHaveBeenCalledWith("run_writer", expect.objectContaining({ analystId: "comp", ticker: "MU", mode: "refresh", existingThesisId: "t_mu" }));
  });

  it("an answered card or a sold holding is refused, and nothing moves", async () => {
    db.order.findUnique.mockResolvedValue({ id: "ord_move", status: "AWAITING_APPROVAL", intent: "MOVE", symbol: "MU", thesisId: "t_mu", move: { toAnalystId: "comp", toAnalyst: "Quality Compounders" }, position: { ...MU_POSITION, status: "CLOSED" } });
    await expect(approveMove("ord_move", "user_1")).rejects.toMatchObject({ code: "POSITION_CLOSED" });
    expect(db.position.update).not.toHaveBeenCalled();
  });
});
