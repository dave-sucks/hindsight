/**
 * g-holding-none: the Dec 4, 4:26 PM refreshes filed MU and NVDA (Tech Leaders) and CSCO (PEAD Specialist) under no
 * playbook, picking a holding's playbook as a watch's is picked, by whether today's chart is a fresh setup ("fails the
 * Trend Template … none of my playbooks fits a holding in this condition"). A held stock's playbook is the plan for the
 * trade we are in: the refresh now reads the trade (who bought it, when, on which playbook, every move since), and its
 * instructions say a weak chart is what the sell lines are for.
 *
 * Third pass (after #1274 went live): the 10:35 PM refreshes still filed MU and NVDA under none, judging each playbook
 * by today's chart ("BASE_BREAKOUT and MA_PULLBACK both require a rising 200-day and a passing Trend Template") and
 * keeping their last opinion's call. The trade they read said MU was "bought at $689.05" (its average: 11 shares at
 * $911.42 on Oct 15, 20 more at $566.75 on Nov 25) and NVDA's playbook at the buy "not recorded", with nothing of why
 * either was bought. The trade now gives each fill and the buy's own reason (NVDA's: "the post-earnings drift setup"),
 * and the instructions say the playbook is decided afresh from how the trade was bought, the last call one opinion.
 */
import { HOLDING_REFRESH } from "@/lib/agent/engine/agents/holding-refresh";
import { WRITER } from "@/lib/agent/engine/agents/writer";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("who reads it, and what they are told", () => {
  it("the Holding refresh reads every analyst in the book and the stock's trades before it starts, after the Writer's reads; the Writer, on a stock we don't own, has no trades to read", () => {
    expect(HOLDING_REFRESH.calls).toEqual([...WRITER.calls!, { tool: "get_analysts", input: { environment: { fromRun: "environment" } } }, { tool: "get_trades", input: { ticker: { fromRun: "ticker" }, stage: "all", detail: "full" } }]);
    expect(WRITER.calls!.map((c) => c.tool)).not.toContain("get_trades");
  });

  it("its instructions: one test for the playbook (expert review F1-36): what kind of trade are we in now, judged by its exits; a weak chart is what its sell lines are for", () => {
    const md = readFileSync(join(__dirname, "engine/agents/holding-refresh.md"), "utf8");
    expect(md).toContain("Which playbook manages this trade? Ask one thing: what kind of trade are we in now?");
    expect(md).toContain("The playbook is the one of yours whose exits fit that trade: its rules and its lines for a stock we hold, never what its buy needs.");
    // Decided afresh from how the trade was bought.
    expect(md).toContain("Decide it afresh on every refresh, starting from how the trade was bought (its trades, in get_trades at full, give the playbook it was bought on and the buy's own reason).");
    // When a playbook changes is every run's (what-holds.md, #1393); the refresh keeps what a weak chart is for.
    expect(md).toContain("A weak chart is what the playbook's sell lines are for.");
    expect(readFileSync(join(__dirname, "engine/agents/what-holds.md"), "utf8")).toContain("A playbook changes when the stock has become another kind of stock, not when it is having a bad month.");
    expect(md).toContain("Name none only when no playbook can manage the trade, with your note saying how it is managed until it is sold or moved.");
    expect(md).not.toContain("or NONE when none of yours does");
    // Said once: the sentences the three earlier passes added, one per case, are gone.
    expect(md).not.toMatch(/Never pick it the way a watch's is picked|that is not a filing|fails every buy's checklist/);
    // Kept, a sentence each: MU drifting onto the compounder's playbook, and old "keeping NONE" text copied forward.
    expect(md).toContain("When the playbook it was bought on is one of yours, it manages the trade.");
    expect(md).toContain("What the stock's row or your last opinion says about its playbook is one more opinion, not a fact.");
    // Review of #1259: the owner's move stands; a broken case is said in the note, and the playbook stays.
    expect(md).toContain("A stock the owner moved to you is (its Activity says when): their move is final, and its playbook is the one of yours whose lines for a holding come closest.");
    expect(md).toContain("A broken case still has a playbook, and your note says the stock should be sold and why.");
    expect(readFileSync(join(__dirname, "engine/agents/rules.md"), "utf8")).toContain("a stock they move to another analyst");
  });
});

describe("a pass on a stock we hold keeps its playbook (review of #1259)", () => {
  it("the save sends the playbook it names with the pass; on a watch, a pass sends none", async () => {
    let held: Record<string, unknown> = {};
    let watch: Record<string, unknown> = {};
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
      jest.doMock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));
      const { buildWriterSaveCall } = await import("@/lib/agent/run-thesis-writer");
      const d = { direction: "PASS", rationale: "The memory cycle has turned; the case for owning it is gone. It should be sold.", setup_id: "COMPOUNDER_ACCUMULATION" } as never;
      const args = { childRunId: "run", analystId: "tech_leaders", ticker: "MU", mode: "refresh", reason: "r", existingThesisId: "th_mu" } as never;
      const pull = { currentPrice: 300, catalystOnFile: null, priceStructure: null } as never;
      held = buildWriterSaveCall(args, pull, d, { direction: "LONG", status: "HOLDING", setupId: "NONE", triggers: [] }).toolArgs;
      watch = buildWriterSaveCall(args, pull, d, { direction: "LONG", status: "WATCHING", setupId: "NONE", triggers: [] }).toolArgs;
    });
    jest.dontMock("@/lib/prisma");
    jest.dontMock("@/lib/inngest/client");
    expect(held.setup_id).toBe("COMPOUNDER_ACCUMULATION");
    expect(watch.setup_id).toBeUndefined();
  });
});
