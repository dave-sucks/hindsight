/**
 * g-writer-move: the Holding refresh says where a holding belongs and proposes the move itself. Shaped on CSCO,
 * Dec 4, 2026: held by the PEAD Specialist on the gap playbook (EPISODIC_PIVOT), which it no longer fit; it behaved
 * like Tech Leaders' base breakout, and the refresh saw neither the other analysts nor their playbooks.
 *
 * - The fact: the other analysts in the same book, each with what it owns and its playbooks in a line each; not the run's
 *   own analyst, not the other book's, a paused one marked.
 * - The record: the refresh reads it and has propose_move after its save; the Writer has neither.
 * - The card's reason: the save's note, not a trigger edit's empty row, and the approval email waits for it.
 */
import { prismaDouble, positionRow } from "@/lib/replay";
import { HOLDING_REFRESH } from "@/lib/agent/engine/agents/holding-refresh";
import { WRITER } from "@/lib/agent/engine/agents/writer";
import { otherAnalystsText } from "@/lib/agent/context/other-analysts";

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

describe("the other analysts, as CSCO's refresh for the PEAD Specialist reads them", () => {
  const read = () =>
    withDb(prismaDouble({ agentConfig: analysts, account: [{ id: ACCOUNT, setupOverrides: null }], position: [{ ...positionRow({ id: "pos_csco_secular", symbol: "CSCO", analystId: "secular" }), accountId: ACCOUNT, environment: "LIVE", status: "OPEN" }] }), "@/lib/agent/context/other-analysts", (m: typeof import("@/lib/agent/context/other-analysts")) =>
      m.otherAnalysts.thesis!({ subject: { kind: "thesis", userId: "u", accountId: ACCOUNT, environment: "LIVE", analystId: PEAD, ticker: "CSCO", thesisId: "th_csco" }, now: AT }),
    );

  it("every other analyst that is on, each with what it owns and its playbooks in a line each; a paused one only named (expert review F1-30)", async () => {
    const text = (await read())!;
    expect(text.startsWith("## The other analysts in this book\n\n### ")).toBe(true);
    expect(text).not.toContain("### Catalyst Event PM");
    expect(text.trimEnd().endsWith("Paused by the owner: Catalyst Event PM.")).toBe(true);
    expect(text).toContain("### Secular Compounder · already holds CSCO\n");
    expect(text).toMatch(/### Tech Leaders\n[^\n]+\nPlaybooks:\n- Base breakout \(BASE_BREAKOUT\): [^\n]+\n- Momentum-leader flag \(MOMENTUM_FLAG\): /);
    // Each playbook is its one line: what it is and how it is bought; what a buy needs is left to that analyst's own runs.
    expect(text).not.toContain("What qualifies: ");
  });

  it("what an analyst owns is its strategy's What counts paragraph, else its first", () => {
    const m = jest.requireActual<typeof import("@/lib/agent/context/other-analysts")>("@/lib/agent/context/other-analysts");
    expect(m.whatItOwns("**The edge.** An edge.\n\n**What counts.** Leaders of a new cycle.\n\n**What it skips.** Laggards.")).toBe("**What counts.** Leaders of a new cycle.");
    expect(m.whatItOwns("I buy the drift after a clean beat.\n\nMore.")).toBe("I buy the drift after a clean beat.");
    expect(m.whatItOwns(null)).toBeNull();
    // Tech Leaders' strategy as it is saved: its parts one line break apart, each under a bold heading. It read whole (1,697 characters).
    const lines = "**The edge.** Leaders of a new technology cycle as they break out.\n**What counts.** A company whose sales are speeding up on a new product.\n**What it skips.** Laggards and turnarounds.\n**Entry.** The breakout from a base.";
    expect(m.whatItOwns(lines)).toBe("**What counts.** A company whose sales are speeding up on a new product.");
    // With no What counts part, the first part and no more.
    expect(m.whatItOwns("**The edge.** Leaders of a new cycle.\n**Entry.** The breakout.")).toBe("**The edge.** Leaders of a new cycle.");
    // A bold word inside a paragraph starts no part.
    expect(m.whatItOwns("**What counts.** Leaders,\nand **only** leaders.\n\nMore.")).toBe("**What counts.** Leaders,\nand **only** leaders.");
  });

  it("a playbook it trades too is named only (never a reason to move); an analyst holding the stock says so (review of #1251)", async () => {
    const text = (await read())!;
    expect(text).toContain("### Secular Compounder · already holds CSCO");
    expect(text).toContain("### Tech Leaders\n");
    expect(text).not.toContain("(EPISODIC_PIVOT):");
    expect(text).not.toContain("(MA_PULLBACK):");
    expect(text).toContain("- Also yours: Episodic pivot / earnings gap, Pullback to a rising moving average");
    expect(text).toContain("- Momentum-leader flag (MOMENTUM_FLAG): ");
  });

  it("not its own analyst, and not the paper book's", async () => {
    const text = (await read())!;
    expect(text).not.toContain("PEAD Specialist");
    expect(text).not.toContain("Mergers and Index Events Analyst");
  });

  it("none to list, no section", () => {
    expect(otherAnalystsText([])).toBeNull();
  });
});

describe("the record: the refresh reads them and may propose the move after its save; the Writer does neither", () => {
  it("Holding refresh", () => {
    expect(HOLDING_REFRESH.context).toContain("other_analysts");
    expect(HOLDING_REFRESH.tools).toEqual(expect.arrayContaining(["edit_triggers", "propose_move"]));
  });
  it("Writer", () => {
    expect(WRITER.context).not.toContain("other_analysts");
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
