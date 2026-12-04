/**
 * g-holding-none: the Dec 4, 4:26 PM refreshes filed MU and NVDA (Tech Leaders) and CSCO (PEAD Specialist) under no
 * playbook, picking a holding's playbook as a watch's is picked, by whether today's chart is a fresh setup ("fails the
 * Trend Template … none of my playbooks fits a holding in this condition"). A held stock's playbook is the plan for the
 * trade we are in: the refresh now reads the trade (who bought it, when, on which playbook, every move since), and its
 * instructions say a weak chart is what the sell lines are for.
 */
import { prismaDouble, thesisRow, type Row } from "@/lib/replay";
import { HOLDING_REFRESH } from "@/lib/agent/engine/agents/holding-refresh";
import { WRITER } from "@/lib/agent/engine/agents/writer";
import { BUNDLES } from "@/lib/agent/context/bundles";
import { playbookAtTheBuy, theTradeText } from "@/lib/agent/context/the-trade";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ACCOUNT = "34f5c589-e216-4afe-9ee8-613c13f300e7";
const TECH = "tech_leaders";
const MOVED = new Date("2026-12-04T02:57:30Z"); // Dec 3, 9:57 PM ET (the database keeps UTC)

describe("the trade we're in, as the three refreshes would have read it", () => {
  it("MU: bought by Secular Compounder on the compounder playbook, moved to Tech Leaders, which set it to none", () => {
    const text = theTradeText({
      ticker: "MU", openedAt: new Date("2026-10-15T15:06:54Z"), avgCost: 689.051129, shares: 31, analyst: "Tech Leaders", setupId: "NONE",
      changes: [{ at: MOVED, setupId: { from: "COMPOUNDER_ACCUMULATION", to: "NONE" }, analyst: { from: "Secular Compounder", to: "Tech Leaders" } }],
    });
    expect(text).toBe(
      [
        "## The trade we're in",
        "Bought Oct 15, 2026 at $689.05 by Secular Compounder, on Compounder accumulation; 31 shares now.",
        "Moved from Secular Compounder to Tech Leaders on Dec 3, 2026, on the owner's approval.",
        "Its playbook now: none.",
      ].join("\n"),
    );
  });

  it("NVDA: bought by the PEAD Specialist before playbooks were recorded, moved to Tech Leaders", () => {
    const text = theTradeText({
      ticker: "NVDA", openedAt: new Date("2026-08-31T13:53:39Z"), avgCost: 218.2259, shares: 33, analyst: "Tech Leaders", setupId: "NONE",
      changes: [{ at: MOVED, analyst: { from: "PEAD Specialist", to: "Tech Leaders" } }],
    });
    // Nothing recorded its playbook at the buy: said so, never guessed from today's.
    expect(text).toContain("Bought Aug 31, 2026 at $218.23 by PEAD Specialist, its playbook at the buy not recorded; 33 shares now.");
    expect(text).toContain("Moved from PEAD Specialist to Tech Leaders on Dec 3, 2026");
  });

  it("the playbook at the buy: the Order's first, then the switch around the buy; with neither, not recorded", () => {
    const openedAt = new Date("2026-12-03T15:40:56Z");
    expect(playbookAtTheBuy({ openedAt, buySetupId: "EPISODIC_PIVOT", changes: [] })).toBe("EPISODIC_PIVOT");
    // CSCO: on the gap playbook at the buy, switched to none the next evening (as update_thesis records a switch now).
    expect(playbookAtTheBuy({ openedAt, changes: [{ at: new Date("2026-12-04T21:28:00Z"), setupId: { from: "EPISODIC_PIVOT", to: "NONE" } }] })).toBe("EPISODIC_PIVOT");
    expect(playbookAtTheBuy({ openedAt, changes: [{ at: new Date("2026-11-20T15:00:00Z"), setupId: { from: null, to: "BASE_BREAKOUT" } }] })).toBe("BASE_BREAKOUT");
    expect(playbookAtTheBuy({ openedAt, changes: [] })).toBeUndefined();
  });
});

describe("read from the database for a run", () => {
  it("the position, the opening Order's playbook and the stock's recorded changes", async () => {
    const db = prismaDouble({
      position: [{ id: "pos_mu", analystId: TECH, accountId: ACCOUNT, environment: "LIVE", symbol: "MU", status: "OPEN", openedAt: new Date("2026-10-15T15:06:54Z"), avgCost: 689.05, quantity: 31 }],
      order: [
        { id: "ord_open", positionId: "pos_mu", intent: "OPEN", side: "BUY", createdAt: new Date("2026-10-15T14:59:59Z"), expectation: null },
        // A move made through the app, approved Dec 5: the card is the record (lib/proposals/move.ts).
        { id: "ord_move", positionId: "pos_mu", intent: "MOVE", side: "MOVE", status: "APPROVED", updatedAt: new Date("2026-12-05T16:00:00Z"), move: { toAnalystId: "secular", toAnalyst: "Secular Compounder", fromAnalyst: "Tech Leaders", setupId: null } },
        { id: "ord_move_no", positionId: "pos_mu", intent: "MOVE", side: "MOVE", status: "REJECTED", updatedAt: new Date("2026-12-05T15:00:00Z"), move: { toAnalystId: "pead", toAnalyst: "PEAD Specialist", fromAnalyst: "Tech Leaders", setupId: null } },
      ],
      thesis: [thesisRow({ id: "th_mu", ticker: "MU", status: "HOLDING", setupId: "NONE" } as Partial<Row>)],
      agentConfig: [{ id: TECH, name: "Tech Leaders" }],
      thesisUpdate: [
        { id: "u1", thesisId: "th_mu", type: "UPDATED", timestamp: MOVED, fieldChanges: { setupId: { from: "COMPOUNDER_ACCUMULATION", to: "NONE" }, analyst: { from: "Secular Compounder", to: "Tech Leaders" } } },
        { id: "u2", thesisId: "th_mu", type: "UPDATED", timestamp: new Date("2026-12-04T21:28:00Z"), fieldChanges: { kpis: { from: [], to: [] } } },
      ],
    });
    let text: string | null = null;
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: db }));
      const { theTrade } = await import("@/lib/agent/context/the-trade");
      text = await theTrade.thesis!({ subject: { kind: "thesis", userId: "u", accountId: ACCOUNT, environment: "LIVE", analystId: TECH, ticker: "MU", thesisId: "th_mu" }, now: new Date("2026-12-05T02:26:00Z") });
    });
    jest.dontMock("@/lib/prisma");
    expect(text).toContain("by Secular Compounder, on Compounder accumulation");
    expect(text).toContain("Moved from Secular Compounder to Tech Leaders on Dec 3, 2026");
    // The app's own move is read from its approved order; a rejected card is no move.
    expect(text).toContain("Moved from Tech Leaders to Secular Compounder on Dec 5, 2026, on the owner's approval.");
    expect(text).not.toContain("PEAD Specialist");
  });
});

describe("who reads it, and what they are told", () => {
  it("the Holding refresh reads the trade before the other analysts; the Writer, on a stock we don't own, doesn't", () => {
    expect(HOLDING_REFRESH.context.slice(-2)).toEqual(["the_trade", "other_analysts"]);
    expect(WRITER.context).not.toContain("the_trade");
    expect(BUNDLES.thesis).toContain("the_trade");
  });

  it("its instructions: the playbook manages the trade we're in; a weak chart is what its sell lines are for; none is not a filing", () => {
    const md = readFileSync(join(__dirname, "engine/agents/holding-refresh.md"), "utf8");
    expect(md).toContain("Which playbook manages this trade?");
    expect(md).toContain("Never pick it the way a watch's is picked");
    expect(md).toContain("that is what the playbook's sell lines are for");
    expect(md).toContain("When none of your playbooks can manage the trade, that is not a filing.");
    expect(md).not.toContain("or NONE when none of yours does");
    // Review of #1259: the owner's move stands; a broken case is said in the note, and the plan stays.
    expect(md).toContain("A stock the owner moved to you is (the trade we're in says when): their move is final.");
    expect(md).toContain("the owner decides the sale, and the playbook keeps managing the trade until then");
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
      const args = { childRunId: "run", analystId: TECH, ticker: "MU", mode: "refresh", reason: "r", existingThesisId: "th_mu" } as never;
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
