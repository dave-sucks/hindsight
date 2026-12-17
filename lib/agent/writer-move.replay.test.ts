/**
 * g-writer-move: the Holding refresh says where a holding belongs and proposes the move itself. Shaped on CSCO,
 * Dec 4, 2026: held by the PEAD Specialist on the gap playbook (EPISODIC_PIVOT), which it no longer fit; it behaved
 * like Tech Leaders' base breakout, and the refresh saw neither the other analysts nor their playbooks.
 *
 * - The read: every analyst in the same book, each as its line (get_analysts with the book, an up-front call), a paused
 *   one marked; their playbooks are get_playbooks'.
 * - The record: the refresh reads it and has propose_move after its save; the Writer has neither.
 * - The card's reason: the save's note, not a trigger edit's empty row, and the approval email waits for it.
 */
import { prismaDouble, positionRow } from "@/lib/replay";
import { HOLDING_REFRESH } from "@/lib/agent/engine/agents/holding-refresh";
import { WRITER } from "@/lib/agent/engine/agents/writer";

const ACCOUNT = "34f5c589-e216-4afe-9ee8-613c13f300e7";
const PEAD = "pead_specialist";
const TECH = "tech_leaders";
const AT = new Date("2026-12-04T22:05:00Z");

const analysts = [
  { id: "catalyst_pm", accountId: ACCOUNT, name: "Catalyst Event PM", enabled: false, tradingEnvironment: "LIVE", analystPrompt: "**The edge.** Before a yes-or-no decision on a set date.", setupIds: ["PRE_CATALYST"], createdAt: new Date("2026-01-01") },
  { id: "secular", accountId: ACCOUNT, name: "Secular Compounder", enabled: true, tradingEnvironment: "LIVE", analystPrompt: "**The edge.** The market prices a great business for its next quarter.", setupIds: ["COMPOUNDER_ACCUMULATION"], createdAt: new Date("2026-01-02") },
  { id: PEAD, accountId: ACCOUNT, name: "PEAD Specialist", enabled: true, tradingEnvironment: "LIVE", analystPrompt: "**The edge.** When the market takes a report hard and higher.", setupIds: ["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"], createdAt: new Date("2026-01-03") },
  { id: TECH, accountId: ACCOUNT, name: "Tech Leaders", enabled: true, tradingEnvironment: "LIVE", analystPrompt: "**The edge.** The leaders of a new technology cycle make most of its gains.", setupIds: ["BASE_BREAKOUT", "MOMENTUM_FLAG", "EPISODIC_PIVOT", "MA_PULLBACK"], createdAt: new Date("2026-01-04") },
  { id: "mergers", accountId: ACCOUNT, name: "Mergers and Index Events Analyst", enabled: false, tradingEnvironment: "PAPER", analystPrompt: "**The edge.** Trade known, dated binary events.", setupIds: ["PRE_CATALYST", "MA_PULLBACK"], createdAt: new Date("2026-01-05") },
];

async function withDb<T, M>(db: ReturnType<typeof prismaDouble>, path: string, fn: (m: M) => Promise<T>): Promise<T> {
  let out!: T;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: db }));
    jest.doMock("@/lib/inngest/client", () => ({ inngest: { send: jest.fn() } }));
    out = await fn((await import(path)) as M);
  });
  jest.dontMock("@/lib/prisma");
  jest.dontMock("@/lib/inngest/client");
  return out;
}

describe("the record: the refresh reads them and may propose the move after its save; the Writer does neither", () => {
  it("Holding refresh", () => {
    expect(HOLDING_REFRESH.calls).toContainEqual({ tool: "get_analysts", input: { environment: { fromRun: "environment" } } });
    expect(HOLDING_REFRESH.tools).toEqual(expect.arrayContaining(["edit_triggers", "propose_move"]));
  });
  it("Writer", () => {
    expect(WRITER.calls).not.toContainEqual(expect.objectContaining({ tool: "get_analysts", input: expect.objectContaining({ environment: expect.anything() }) }));
    expect(WRITER.tools).toContain("edit_triggers");
    expect(WRITER.tools).not.toContain("propose_move");
  });
});

describe("the move card's reason is the refresh's note", () => {
  const RUN = "run_csco_refresh";
  const NOTE = "Cisco no longer trades like a post-earnings gap: the gap filled and it built a 7-week base under $72. That is Tech Leaders' base breakout, not a PEAD stock; it belongs with Tech Leaders.";
  const book = (runStatus = "RUNNING") =>
    prismaDouble({
      position: [positionRow({ id: "pos_csco", symbol: "CSCO", analystId: PEAD })],
      order: [
        { id: "ord_move", positionId: "pos_csco", symbol: "CSCO", thesisId: "th_csco", intent: "MOVE", side: "MOVE", status: "AWAITING_APPROVAL", createdAt: AT, position: { id: "pos_csco", analystId: PEAD, symbol: "CSCO" } },
        // A trim the chat proposed on CSCO while the refresh ran, and one a trigger run withdrew mid-run: neither is the refresh's.
        { id: "ord_chat_trim", positionId: "pos_csco", symbol: "CSCO", thesisId: "th_csco", intent: "PARTIAL_CLOSE", side: "SELL", status: "AWAITING_APPROVAL", createdAt: AT, position: { id: "pos_csco", analystId: PEAD, symbol: "CSCO" } },
        { id: "ord_withdrawn", positionId: "pos_csco", symbol: "CSCO", thesisId: "th_csco", intent: "PARTIAL_CLOSE", side: "SELL", status: "WITHDRAWN", withdrawnReason: "WITHDRAWN_BY_ANALYST", createdAt: AT, position: { id: "pos_csco", analystId: PEAD, symbol: "CSCO" } },
      ],
      researchRun: [{ id: RUN, agentConfigId: PEAD, mode: "THESIS_WRITER", status: runStatus, startedAt: new Date(AT.getTime() - 4 * 60_000), createdAt: new Date(AT.getTime() - 4 * 60_000), parameters: { ticker: "CSCO" } }],
      runEvent: [{ id: "e_move", runId: RUN, type: "move_proposed", payload: { ticker: "CSCO", orderId: "ord_move" }, createdAt: AT }],
      thesisUpdate: [
        // The save's note, then a trigger edit after it (edit_triggers writes no note).
        { id: "u_save", thesisId: "th_csco", type: "UPDATED", runId: RUN, rationale: NOTE, timestamp: new Date(AT.getTime() - 60_000) },
        { id: "u_edit", thesisId: "th_csco", type: "UPDATED", runId: RUN, rationale: null, timestamp: new Date(AT.getTime() - 30_000) },
      ],
    });
  type W = typeof import("@/lib/proposals/auto-writeup");

  it("the save's note lands on the card, and its row is stamped with the order", async () => {
    const db = book();
    const noted = await withDb(db, "@/lib/proposals/auto-writeup", (m: W) => m.putNotesOnRunProposals({ runId: RUN, analystId: PEAD, since: new Date(AT.getTime() - 4 * 60_000) }));
    expect(noted).toEqual(["ord_move"]);
    expect((db.store.order as Array<{ id: string; rationale?: string }>)[0]!.rationale).toBe(NOTE);
    expect((db.store.thesisUpdate as Array<{ id: string; tradeId?: string }>).find((u) => u.id === "u_save")?.tradeId).toBe("ord_move");
  });

  it("the approval email waits for it while the refresh is running, and not once it has ended", async () => {
    const soon = new Date(AT.getTime() + 30_000);
    expect(await withDb(book(), "@/lib/proposals/auto-writeup", (m: W) => m.writeupComing("ord_move", soon))).toBe(true);
    expect(await withDb(book("COMPLETE"), "@/lib/proposals/auto-writeup", (m: W) => m.writeupComing("ord_move", soon))).toBe(false);
  });

  it("a card the refresh didn't make doesn't wait for it, and doesn't get its note (review of #1251)", async () => {
    const soon = new Date(AT.getTime() + 30_000);
    expect(await withDb(book(), "@/lib/proposals/auto-writeup", (m: W) => m.writeupComing("ord_chat_trim", soon))).toBe(false);
    const db = book();
    expect(await withDb(db, "@/lib/proposals/auto-writeup", (m: W) => m.putNotesOnRunProposals({ runId: RUN, analystId: PEAD, since: new Date(AT.getTime() - 4 * 60_000) }))).toEqual(["ord_move"]);
    const orders = db.store.order as Array<{ id: string; rationale?: string }>;
    expect(orders.filter((o) => o.rationale).map((o) => o.id)).toEqual(["ord_move"]);
  });
});
