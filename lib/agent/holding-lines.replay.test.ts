/**
 * g-holding-none, second pass: after #1259 went live on Dec 4, the 7:02 PM refreshes still filed MU, NVDA and CSCO
 * under no playbook. Their requests carried the trade we're in and the new training, and told the refresh to name "the
 * one of yours whose holding lines fit this trade", but the analyst's playbooks were sent as the Writer reads them for a
 * watch: each one's Needs ("Trend Template passes…", "A base on the chart's Base line…"), what confirms a buy, and its
 * watch triggers, and no playbook's lines for a holding. MU wrote "None of my playbooks fits a holding in this condition:
 * there is no base, no clean flag above rising averages, and the Trend Template only passes on 3 of 8 criteria."
 *
 * The Holding refresh then read its analyst's playbooks as a stock we hold reads them (a cut of each with no Needs and
 * no watch lines). Since expert review 1.16-6 a playbook has one text, the same in every run: the refresh reads the
 * stock's own in its block, then its others, each with its lines for a stock we hold, and what a buy needs is said as a
 * buy's ("What qualifies a buy"). Its instructions say a holding is judged by how a playbook manages a trade and that
 * one with no playbook is given one, and the save's setup_id says the same. Scored with the structure set (1.16-9).
 */
import { heldDecisionSchema } from "@/lib/agent/thesis-research/decision";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
