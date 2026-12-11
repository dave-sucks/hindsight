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
import { prismaDouble, thesisRow, type Row } from "@/lib/replay";
import { HOLDING_REFRESH } from "@/lib/agent/engine/agents/holding-refresh";
import { WRITER } from "@/lib/agent/engine/agents/writer";
import { BUNDLES } from "@/lib/agent/context/bundles";
import { openingWords, playbookAtTheBuy, theTradeText } from "@/lib/agent/context/the-trade";
import { MANUAL_RATIONALE } from "@/lib/trading/manual-order-rules";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ACCOUNT = "34f5c589-e216-4afe-9ee8-613c13f300e7";
const TECH = "tech_leaders";
const MOVED = new Date("2026-12-04T02:57:30Z"); // Dec 3, 9:57 PM ET (the database keeps UTC)

// The opening Orders' reasons, as the buys wrote them (production, read Dec 4).
const MU_REASON =
  "Buying Micron at $906 — 11 shares, ~$9,970. Sitting on the September swing low ($902.60) with RSI at 36, 28% off the $1,255 high, P/E 12.4x on a business that just printed $133B revenue (+256% YoY) and guided higher.";
const NVDA_REASON =
  "I’m buying $NVDA here because the entry level has been reclaimed and the post-earnings drift setup still looks intact, with no fresh headline breaking the guide-reset story. The stock is at $217.59, just above the entry.";

describe("the trade we're in, as the three refreshes would have read it", () => {
  it("MU: bought by Secular Compounder on the compounder playbook, added to, moved to Tech Leaders, which set it to none", () => {
    const text = theTradeText({
      ticker: "MU", openedAt: new Date("2026-10-15T15:06:54Z"), avgCost: 689.051129, shares: 31, analyst: "Tech Leaders", setupId: "NONE",
      fills: [
        { at: new Date("2026-10-15T15:06:54Z"), price: 911.415, shares: 11, add: false },
        { at: new Date("2026-11-25T17:15:30Z"), price: 566.751, shares: 20, add: true },
      ],
      buyReason: MU_REASON,
      changes: [{ at: MOVED, setupId: { from: "COMPOUNDER_ACCUMULATION", to: "NONE" }, analyst: { from: "Secular Compounder", to: "Tech Leaders" } }],
    });
    expect(text).toBe(
      [
        "## The trade we're in",
        "The buy: Buy 11 sh · filled at $911.42 on Oct 15, by Secular Compounder, on Compounder accumulation.",
        'Its reason at the buy: "Buying Micron at $906 — 11 shares, ~$9,970. Sitting on the September swing low ($902.60) with RSI at 36, 28% off the $1,255 high, P/E 12.4x on a business that just printed $133B revenue (+256% YoY) and guided higher."',
        "An add: Add 20 sh · filled at $566.75 on Nov 25.",
        "Moved from Secular Compounder to Tech Leaders on Dec 3, 2026, on the owner's approval.",
        "31 shares now, at an average $689.05.",
        "Its playbook now: none.",
      ].join("\n"),
    );
  });

  it("NVDA: bought by the PEAD Specialist before playbooks were recorded; its reason says what kind of buy it was", () => {
    const text = theTradeText({
      ticker: "NVDA", openedAt: new Date("2026-08-31T13:53:39Z"), avgCost: 218.2259, shares: 33, analyst: "Tech Leaders", setupId: "NONE",
      fills: [{ at: new Date("2026-08-31T13:53:39Z"), price: 218.2259, shares: 33, add: false }],
      buyReason: NVDA_REASON,
      changes: [{ at: MOVED, analyst: { from: "PEAD Specialist", to: "Tech Leaders" } }],
    });
    // Nothing recorded its playbook at the buy: said so, never guessed from today's. The buy's own words say what it was.
    expect(text).toContain("The buy: Buy 33 sh · filled at $218.23 on Aug 31, by PEAD Specialist, its playbook at the buy not recorded.");
    expect(text).toContain("the post-earnings drift setup still looks intact");
    expect(text).toContain("Moved from PEAD Specialist to Tech Leaders on Dec 3, 2026");
    expect(text).toContain("33 shares now, at an average $218.23.");
  });

  it("without fills or a reason recorded, the average stands in for the buy's price and no reason line is written", () => {
    const text = theTradeText({ ticker: "X", openedAt: new Date("2026-08-31T13:53:39Z"), avgCost: 10, shares: 5, analyst: "A", setupId: null, changes: [] });
    expect(text).toContain("Bought Aug 31, 2026 at $10.00 by A, its playbook at the buy not recorded.");
    expect(text).not.toContain("Its reason at the buy");
  });

  it("a buy the owner placed by hand says the owner placed it: to an agent \"you\" is the agent", () => {
    const text = theTradeText({ ticker: "X", openedAt: new Date("2026-08-31T13:53:39Z"), avgCost: 10, shares: 5, analyst: "A", setupId: null, changes: [], buyReason: MANUAL_RATIONALE });
    expect(text).toContain('Its reason at the buy: "Placed by the owner from the Trade button."');
    expect(text).not.toMatch(/by you/);
    // The stored words are untouched: the fill's check matches them exactly (reconcile-orders).
    expect(MANUAL_RATIONALE).toBe("Placed by you from the Trade button.");
  });

  it("the buy's reason: its opening sentences to about 300 characters, never cut mid-sentence unless one sentence runs over", () => {
    expect(openingWords(MU_REASON)).toBe(MU_REASON);
    expect(openingWords(NVDA_REASON)).toBe(
      "I’m buying $NVDA here because the entry level has been reclaimed and the post-earnings drift setup still looks intact, with no fresh headline breaking the guide-reset story.",
    );
    expect(openingWords("A".repeat(400))!.length).toBe(300);
    expect(openingWords("  ")).toBeNull();
    expect(openingWords(null)).toBeNull();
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
  it("the position its orders name, the opening Order's playbook and the stock's recorded changes", async () => {
    const db = prismaDouble({
      position: [
        { id: "pos_mu", analystId: TECH, accountId: ACCOUNT, environment: "LIVE", symbol: "MU", status: "OPEN", openedAt: new Date("2026-10-15T15:06:54Z"), avgCost: 689.05, quantity: 12 },
        // The same analyst's newer open position on MU, on another thesis: not this thesis's trade (the one link).
        { id: "pos_mu_other", analystId: TECH, accountId: ACCOUNT, environment: "LIVE", symbol: "MU", status: "OPEN", openedAt: new Date("2026-12-01T15:00:00Z"), avgCost: 400, quantity: 5 },
      ],
      order: [
        { id: "ord_other", positionId: "pos_mu_other", thesisId: "th_mu_other", intent: "OPEN", side: "BUY", createdAt: new Date("2026-12-01T14:59:00Z"), expectation: null, rationale: "Another thesis's buy.", filledPrice: 400, filledQty: 5, filledAt: new Date("2026-12-01T15:00:00Z") },
        { id: "ord_open", positionId: "pos_mu", thesisId: "th_mu", intent: "OPEN", side: "BUY", createdAt: new Date("2026-10-15T14:59:59Z"), expectation: null, rationale: MU_REASON, filledPrice: 911.415, filledQty: 11, filledAt: new Date("2026-10-15T15:06:54Z") },
        { id: "ord_add", positionId: "pos_mu", thesisId: "th_mu", intent: "ADD", side: "BUY", createdAt: new Date("2026-11-25T17:15:21Z"), expectation: null, rationale: "Adding half.", filledPrice: 566.751, filledQty: 20, filledAt: new Date("2026-11-25T17:15:30Z") },
        { id: "ord_sell", positionId: "pos_mu", thesisId: "th_mu", intent: "CLOSE", side: "SELL", status: "EXPIRED", createdAt: new Date("2026-10-29T18:35:35Z"), rationale: "Selling." },
        // A move made through the app, approved Dec 5: the card is the record (lib/proposals/move.ts).
        { id: "ord_move", positionId: "pos_mu", thesisId: "th_mu", intent: "MOVE", side: "MOVE", status: "APPROVED", updatedAt: new Date("2026-12-05T16:00:00Z"), move: { toAnalystId: "secular", toAnalyst: "Secular Compounder", fromAnalyst: "Tech Leaders", setupId: null } },
        { id: "ord_move_no", positionId: "pos_mu", thesisId: "th_mu", intent: "MOVE", side: "MOVE", status: "REJECTED", updatedAt: new Date("2026-12-05T15:00:00Z"), move: { toAnalystId: "pead", toAnalyst: "PEAD Specialist", fromAnalyst: "Tech Leaders", setupId: null } },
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
    expect(text).toContain("The buy: Buy 11 sh · filled at $911.42 on Oct 15, by Secular Compounder, on Compounder accumulation.");
    expect(text).toContain('Its reason at the buy: "Buying Micron at $906');
    expect(text).toContain("An add: Add 20 sh · filled at $566.75 on Nov 25.");
    expect(text).not.toContain("Selling.");
    expect(text).not.toContain("Adding half.");
    expect(text).toContain("Moved from Secular Compounder to Tech Leaders on Dec 3, 2026");
    // The app's own move is read from its approved order; a rejected card is no move.
    expect(text).toContain("Moved from Tech Leaders to Secular Compounder on Dec 5, 2026, on the owner's approval.");
    expect(text).not.toContain("PEAD Specialist");
    // The thesis's own position, never the analyst's newest on the stock.
    expect(text).toContain("12 shares now, at an average $689.05.");
    expect(text).not.toContain("Another thesis's buy.");
    expect(text).not.toContain("$400.00");
  });
});

describe("who reads it, and what they are told", () => {
  it("the Holding refresh reads the trade before the other analysts; the Writer, on a stock we don't own, doesn't", () => {
    expect(HOLDING_REFRESH.context.slice(-2)).toEqual(["the_trade", "other_analysts"]);
    expect(WRITER.context).not.toContain("the_trade");
    expect(BUNDLES.thesis).toContain("the_trade");
  });

  it("its instructions: one test for the playbook (expert review F1-36): what kind of trade are we in now, judged by its exits; a weak chart is what its sell lines are for", () => {
    const md = readFileSync(join(__dirname, "engine/agents/holding-refresh.md"), "utf8");
    expect(md).toContain("Which playbook manages this trade? Ask one thing: what kind of trade are we in now?");
    expect(md).toContain("The playbook is the one of yours whose exits fit that trade: its rules and its lines for a stock we hold, never what its buy needs.");
    // Decided afresh from how the trade was bought.
    expect(md).toContain("Decide it afresh on every refresh, starting from how the trade was bought (the trade we're in gives the playbook it was bought on and the buy's own reason).");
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
    expect(md).toContain("A stock the owner moved to you is (the trade we're in says when): their move is final, and its playbook is the one of yours whose lines for a holding come closest.");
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
