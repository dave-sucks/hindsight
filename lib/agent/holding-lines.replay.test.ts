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

  it("MU's analyst: each playbook's lines for a holding, its rules and its failure, and nothing a buy needs", () => {
    const text = holdingPlaybooksText(TECH_LEADERS, templates, null)!;
    expect(text.startsWith("## Your playbooks, as a stock we hold reads them\nBase breakout (BASE_BREAKOUT): ")).toBe(true);
    for (const s of TECH_LEADERS) expect(text).toContain(`${s.name} (${s.id}): `);
    expect(text.match(/Its lines for a stock we hold:/g)).toHaveLength(4);
    expect(text).toContain("  - H1 · ");
    expect(text).toContain("Failure looks like: Closes back under the pivot");
    expect(text).toContain("Its rules: Adds on strength only");
    // What MU was judged on at 7:02 PM, gone from what a holding reads.
    expect(text).not.toContain("Needs:");
    expect(text).not.toContain("A long uptrend: the price above its rising");
    expect(text).not.toContain("Confirm a buy by:");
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
    expect(text).toContain("Needs: A long uptrend: the price above");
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
    expect(md).toContain("passes what a buy needs: a stock that is down fails every buy's checklist,");
    expect(md).toContain("Judge each of your playbooks by how it manages a trade: its rules and its lines for a stock we hold.");
    expect(md).toContain("A stock we hold with no playbook has no plan for the trade: name one in setup_id, and its lines for a holding go on.");
    // NVDA asked for a sale and filed none: a broken case still names the plan that manages the trade until the sale.
    expect(md).toContain("If the case is broken, still name the playbook that manages the trade");
    expect(md).toContain("NONE is for a stock no playbook can manage");
  });

  it("the save's setup_id: name one when the holding has none; failing a buy's checklist is no reason", () => {
    const desc = heldDecisionSchema.shape.setup_id.description ?? "";
    expect(desc).toContain("Name one when the holding has none (the trade we're in says its playbook now)");
    expect(desc).toContain("A weak chart, or a stock that fails what a buy needs, is no reason to change it or to leave it with none.");
    expect(desc).not.toContain("when it is no longer the one it has:");
  });
});
