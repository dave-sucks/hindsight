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
const MOVED = new Date("2026-12-04T02:57:00Z"); // Dec 3, 9:57 PM ET

describe("the trade we're in, as the three refreshes would have read it", () => {
  it("MU: bought by Secular Compounder on the compounder playbook, moved to Tech Leaders, which set it to none", () => {
    const text = theTradeText({
      ticker: "MU", openedAt: new Date("2026-10-15T19:06:54Z"), avgCost: 689.051129, shares: 31, analyst: "Tech Leaders", setupId: "NONE",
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

  it("NVDA: bought by the PEAD Specialist with no playbook named (before playbooks), moved to Tech Leaders", () => {
    const text = theTradeText({
      ticker: "NVDA", openedAt: new Date("2026-08-31T17:53:39Z"), avgCost: 218.2259, shares: 33, analyst: "Tech Leaders", setupId: null,
      changes: [{ at: MOVED, analyst: { from: "PEAD Specialist", to: "Tech Leaders" } }],
    });
    expect(text).toContain("Bought Aug 31, 2026 at $218.23 by PEAD Specialist, with no playbook named; 33 shares now.");
    expect(text).toContain("Moved from PEAD Specialist to Tech Leaders on Dec 3, 2026");
  });

  it("the playbook at the buy: the Order's first, then the switch around the buy, then today's", () => {
    const openedAt = new Date("2026-12-03T20:40:56Z");
    expect(playbookAtTheBuy({ openedAt, buySetupId: "EPISODIC_PIVOT", setupId: "NONE", changes: [] })).toBe("EPISODIC_PIVOT");
    // CSCO: on the gap playbook at the buy, switched to none the next evening.
    expect(playbookAtTheBuy({ openedAt, setupId: "NONE", changes: [{ at: new Date("2026-12-04T21:28:00Z"), setupId: { from: "EPISODIC_PIVOT", to: "NONE" } }] })).toBe("EPISODIC_PIVOT");
    expect(playbookAtTheBuy({ openedAt, setupId: "BASE_BREAKOUT", changes: [{ at: new Date("2026-11-20T15:00:00Z"), setupId: { from: null, to: "BASE_BREAKOUT" } }] })).toBe("BASE_BREAKOUT");
    expect(playbookAtTheBuy({ openedAt, setupId: "PEAD", changes: [] })).toBe("PEAD");
  });
});

describe("read from the database for a run", () => {
  it("the position, the opening Order's playbook and the stock's recorded changes", async () => {
    const db = prismaDouble({
      position: [{ id: "pos_mu", analystId: TECH, accountId: ACCOUNT, environment: "LIVE", symbol: "MU", status: "OPEN", openedAt: new Date("2026-10-15T19:06:54Z"), avgCost: 689.05, quantity: 31 }],
      order: [{ id: "ord_open", positionId: "pos_mu", intent: "OPEN", side: "BUY", createdAt: new Date("2026-10-15T18:59:59Z"), expectation: null }],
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
    expect(text).toContain("Moved from Secular Compounder to Tech Leaders");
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
  });
});
