/**
 * g-holding-none, second pass: after #1259 went live on Dec 4, the 7:02 PM refreshes still filed MU, NVDA and CSCO
 * under no playbook. Their requests carried the trade we're in and the new training, and told the refresh to name "the
 * one of yours whose holding lines fit this trade", but the analyst's playbooks were sent as the Writer reads them for a
 * watch: each one's Needs ("Trend Template passes…", "A base on the chart's Base line…"), what confirms a buy, and its
 * watch triggers, and no playbook's lines for a holding. MU wrote "None of my playbooks fits a holding in this condition:
 * there is no base, no clean flag above rising averages, and the Trend Template only passes on 3 of 8 criteria."
 *
 * The Holding refresh now reads its analyst's playbooks as a stock we hold reads them (`holding_playbooks`), its
 * instructions say a holding is judged by how a playbook manages a trade and that one with no playbook is given one, and
 * the save's setup_id says the same.
 */
import { HOLDING_REFRESH } from "@/lib/agent/engine/agents/holding-refresh";
import { WRITER } from "@/lib/agent/engine/agents/writer";
import { BUNDLES } from "@/lib/agent/context/bundles";
import { CONTEXT } from "@/lib/agent/engine/parts";
import { holdingPlaybooksText, analystPlaybooksText } from "@/lib/agent/context/playbooks";
import { playbookTemplates } from "@/lib/agent/knowledge/playbooks";
import { setupsForAnalyst } from "@/lib/agent/knowledge/setups";
import { heldDecisionSchema } from "@/lib/agent/thesis-research/decision";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Tech Leaders' four playbooks, as MU's and NVDA's requests listed them on Dec 4.
const TECH_LEADERS = setupsForAnalyst(["BASE_BREAKOUT", "MOMENTUM_FLAG", "EPISODIC_PIVOT", "MA_PULLBACK"]);
const templates = (id: string) => playbookTemplates(null, id);

describe("what the Holding refresh reads of its analyst's playbooks", () => {
  it("the Holding refresh reads them as a stock we hold reads them; the Writer still reads them for a watch", () => {
    expect(HOLDING_REFRESH.instructions).toEqual(["the_analyst", "holding-refresh.md", "holding_playbooks", "the_playbook"]);
    expect(WRITER.instructions).toContain("playbooks");
    expect(WRITER.instructions).not.toContain("holding_playbooks");
    expect(BUNDLES.thesis).toContain("holding_playbooks");
    expect(CONTEXT.holding_playbooks.title).toBe("The analyst's playbooks, for a stock we hold");
  });

  it("MU's analyst: each playbook's lines for a holding, its rules and how to read it, and not what qualifies for a buy", () => {
    const text = holdingPlaybooksText(TECH_LEADERS, templates, null)!;
    expect(text.startsWith("## Your playbooks, as a stock we hold reads them\nBase breakout (BASE_BREAKOUT): ")).toBe(true);
    for (const s of TECH_LEADERS) expect(text).toContain(`${s.words.name} (${s.id}): `);
    expect(text.match(/Its lines for a stock we hold:/g)).toHaveLength(4);
    expect(text).toContain("  - H1 · ");
    expect(text).toContain("How to read it: A real breakout is above the pivot and holding");
    expect(text).toContain("Its rules: Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half; Adds on strength only");
    // What MU was judged on at 7:02 PM, gone from what a holding reads.
    expect(text).not.toContain("What qualifies:");
    expect(text).not.toContain("A long uptrend: the price above its 50-day");
    expect(text).not.toContain("watch triggers");
    expect(text).not.toMatch(/- W\d ·/);
  });

  it("the stock's own playbook is named and left to its own block, which follows in full (expert review F1-28)", () => {
    const text = holdingPlaybooksText(TECH_LEADERS, templates, { BASE_BREAKOUT: "Our record: 3 closed trades." }, "BASE_BREAKOUT")!;
    expect(text).toContain("Base breakout (BASE_BREAKOUT): the playbook the stock is on, in full below.\n  Our record: 3 closed trades.");
    expect(text.match(/Its lines for a stock we hold:/g)).toHaveLength(3);
  });

  it("the Writer's block is as it was: what a buy needs and the watch triggers", () => {
    const text = analystPlaybooksText(TECH_LEADERS, templates, null)!;
    expect(text).toContain("What qualifies: A long uptrend: the price above");
    expect(text).toContain("The playbook's watch triggers:");
  });

  it("a playbook that couldn't be read says so, as the Writer's does; the record line rides along", () => {
    expect(holdingPlaybooksText(TECH_LEADERS, null, null)).toContain("The playbook couldn't be read: write no trigger from it.");
    expect(holdingPlaybooksText(TECH_LEADERS, templates, { BASE_BREAKOUT: "Our record: 3 closed trades." })).toContain("Our record: 3 closed trades.");
    expect(holdingPlaybooksText([], templates, null)).toBeNull();
  });
});

describe("what it is told", () => {
  const md = readFileSync(join(__dirname, "engine/agents/holding-refresh.md"), "utf8");

  it("a holding is judged by how a playbook manages a trade, and one with no playbook gets one", () => {
    expect(md).toContain("The playbook is the one of yours whose exits fit that trade: its rules and its lines for a stock we hold, never what its buy needs.");
    // NVDA asked for a sale and filed none: a broken case still has the playbook that manages the trade until the sale.
    expect(md).toContain("A broken case still has a playbook, and your note says the stock should be sold and why.");
    expect(md).toContain("Name none only when no playbook can manage the trade");
  });

  it("the save's setup_id: how it is chosen is in the instructions, once (expert review F1-36)", () => {
    const desc = heldDecisionSchema.shape.setup_id.description ?? "";
    expect(desc).toContain("The playbook that manages this holding, chosen as your instructions say. Leave it out to keep the one it has; NONE only when no playbook can manage the trade.");
    expect(desc).not.toMatch(/when it is no longer the one it has:|A weak chart|fails what a buy needs/);
  });
});
