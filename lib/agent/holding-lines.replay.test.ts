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
import { HOLDING_REFRESH } from "@/lib/agent/engine/agents/holding-refresh";
import { WRITER } from "@/lib/agent/engine/agents/writer";
import { BUNDLES } from "@/lib/agent/context/bundles";
import { analystPlaybooksText, playbookIndexText } from "@/lib/agent/context/playbooks";
import { playbookTemplates } from "@/lib/agent/knowledge/playbooks";
import { setupsForAnalyst } from "@/lib/agent/knowledge/setups";
import { heldDecisionSchema } from "@/lib/agent/thesis-research/decision";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Tech Leaders' four playbooks, as MU's and NVDA's requests listed them on Dec 4.
const TECH_LEADERS = setupsForAnalyst(["BASE_BREAKOUT", "MOMENTUM_FLAG", "EPISODIC_PIVOT", "MA_PULLBACK"]);
const templates = (id: string) => playbookTemplates(null, id);

describe("what the Holding refresh reads of its analyst's playbooks", () => {
  // Dec 9 (#1393): its playbooks in full, as the trigger run gets them, in place of the index (the analyst block names them).
  it("the stock's own in its block, then the analyst's playbooks in full, as the Writer and the trigger run read them", () => {
    expect(HOLDING_REFRESH.instructions).toEqual(["the_analyst", "holding-refresh.md", "playbooks", "the_playbook"]);
    expect(HOLDING_REFRESH.tools).toContain("read_knowledge_library");
    expect(WRITER.instructions).toEqual(expect.arrayContaining(["the_playbook", "playbooks"]));
    expect(BUNDLES.thesis).not.toContain("holding_playbooks");
  });

  it("MU's analyst: each playbook's lines for a holding, its rules and how to read it, and what a buy needs said as a buy's", () => {
    const text = analystPlaybooksText(TECH_LEADERS, templates, null)!;
    expect(text.startsWith("## Your playbooks\n\nBase breakout (BASE_BREAKOUT): ")).toBe(true);
    for (const s of TECH_LEADERS) expect(text).toContain(`${s.words.name} (${s.id}): `);
    expect(text.match(/Its lines for a stock we hold:/g)).toHaveLength(4);
    expect(text).toContain("\n- H1 · ");
    expect(text).toContain("How to read it: A real breakout holds above the base's high");
    expect(text).toContain("Its rules: Sized at the analyst's trade size, full or half, the analyst's call on each buy; an add is half; Adds on strength only");
    // What MU was judged on at 7:02 PM is now said as what a buy needs, not what a holding needs.
    expect(text).not.toContain("What qualifies:");
    expect(text.match(/What qualifies a buy: /g)).toHaveLength(4);
  });

  it("the stock's own playbook is named with its record and left to its own block (expert review F1-28)", () => {
    const text = analystPlaybooksText(TECH_LEADERS, templates, { BASE_BREAKOUT: "Our record: 3 closed trades." }, "BASE_BREAKOUT")!;
    expect(text).toContain("## Your other playbooks\nBase breakout (BASE_BREAKOUT) is the stock's own, in its block. Our record: 3 closed trades.");
    expect(text.match(/Its lines for a stock we hold:/g)).toHaveLength(3);
  });

  it("a playbook that couldn't be read says so; the record line rides along", () => {
    expect(analystPlaybooksText(TECH_LEADERS, null, null)).toContain("The playbook couldn't be read: write no trigger from it.");
    expect(analystPlaybooksText(TECH_LEADERS, templates, { BASE_BREAKOUT: "Our record: 3 closed trades." })).toContain("Our record: 3 closed trades.");
    expect(analystPlaybooksText([], templates, null)).toBeNull();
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

describe("the index of the analyst's playbooks (expert review 1.16-6)", () => {
  it("each by its name and what it is, nothing else; on a stock its own is named, the rest listed", () => {
    const text = playbookIndexText(TECH_LEADERS, "MA_PULLBACK")!;
    expect(text.split("\n")).toEqual([
      "## Your other playbooks",
      "Pullback to a rising moving average (MA_PULLBACK) is the stock's own, in its block.",
      ...TECH_LEADERS.filter((s) => s.id !== "MA_PULLBACK").map((s) => `- ${s.words.name} (${s.id}): ${s.words.about}`),
      'Each one in full: `read_knowledge_library`, topic "setup", its id.',
    ]);
    expect(playbookIndexText(TECH_LEADERS)!.startsWith("## Your playbooks\n- Base breakout (BASE_BREAKOUT): ")).toBe(true);
    expect(playbookIndexText(setupsForAnalyst(["MA_PULLBACK"]), "MA_PULLBACK")).toBeNull();
  });
});
