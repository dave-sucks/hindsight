/**
 * analyst-brief.test.ts — the analyst is rendered once, and every door reads
 * the same text (step 10, docs/plans/AGENT_ARCHITECTURE.md §11.6).
 *
 * Before step 10 the analyst was rendered five ways: the morning run's
 * `## Edge` + `## Rules`, the trigger run's "You are X. <strategy>" and room
 * block, the chat's scope bullets and fenced strategy, the writer's "Your
 * strategy" + `YOUR SETUPS`, and the standalone discovery run's (since deleted) "operating manual".
 * Each door here is built through its real prompt builder from one analyst.
 *
 * The analyst is the Catalyst Event PM's production row of 2026-10-08: its
 * numbers, its setups and its fence. Its strategy text is replaced; the
 * repo is public.
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/inngest/client", () => ({ inngest: { createFunction: jest.fn(() => ({})), send: jest.fn() } }));

import { analystBrief, fenceLines, playbookChecks, type BriefAnalyst } from "@/lib/agent/analyst-brief";
import { getSetup, setupsForAnalyst } from "@/lib/agent/knowledge/setups";
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { playbookTriggerText } from "@/lib/agent/knowledge/playbooks";
import { morningRunSent } from "@/lib/agent/__fixtures__/morning-run-sent";
import { triggerRunSent } from "@/lib/agent/__fixtures__/trigger-run-sent";
import { buildPrincipalSystemPrompt } from "@/lib/agent/system-prompts/chat";
import { buildWriterResearchPrompt } from "@/lib/agent/run-thesis-writer";
import { instructionText } from "@/lib/agent/engine/instructions";

// The rules file: the house lines, then how you write under its heading.
const [HOUSE_LINES, WRITING] = instructionText("rules.md").split("\n\n## How you write\n\n");
const HOW_YOU_WRITE = `## How you write\n\n${WRITING}`;
const VOICE_RULES = WRITING;
import type { RunInput } from "@/lib/agent/run-input";

const STRATEGY = "(The analyst's strategy, as written on its page.)";

/** The Catalyst Event PM, 2026-10-08. A money column comes off the row as a Decimal; a string here is the same to the brief. */
const CATALYST = {
  id: "cmmmh0wxu000004js7yoyzvlf",
  name: "Catalyst Event PM",
  analystPrompt: STRATEGY,
  directionBias: "LONG",
  holdDurations: ["SWING", "POSITION"],
  tradeSize: "8000",
  maxPositionTotal: "16000",
  maxOpenPositions: 5,
  setupIds: ["PRE_CATALYST", "BASE_BREAKOUT", "MA_PULLBACK"],
  sectors: ["Health Care", "Information Technology"],
  marketCapMin: BigInt(500_000_000),
  marketCapMax: BigInt(20_000_000_000),
  exclusionList: [],
  watchlist: ["XENE", "ARQT"],
};

const runInput = (held: string[]) =>
  ({
    portfolio: {
      cash: 31000, buyingPower: 62000, portfolioValue: 100000,
      positions: held.map((symbol) => ({ symbol, direction: "LONG", quantity: 10, avgCost: 100, currentPrice: 101, unrealizedPnl: 10, unrealizedPnlPct: 1, targetPrice: null })),
      exposure: { long: 0, short: 0, net: 0, utilizationPct: 0 },
    },
    pendingApprovalCount: 1,
    watchlist: [], activeTheses: [],
    triggersFiredSinceLastRun: [], triggersMatchingNow: [],
    earnings: { reportingSoon: [], justReported: [] }, filings: { recent: [] },
  }) as unknown as RunInput;

const trail = { id: "trig_trail", predicate: { watch: "move", is: "below", value: 12, variable: "peak" }, action: "EXIT", rationale: "Protect the gain." };
const buy = { id: "trig_buy", predicate: { watch: "price", is: "below", value: 67 }, action: "ENTER", rationale: "The pullback level." };
const tactical = (analyst: BriefAnalyst, extra: Record<string, unknown> = {}) =>
  triggerRunSent({
    analyst,
    stock: { ticker: "DOCU", direction: "LONG", row: { stock: "DOCU · held · LONG · MA_PULLBACK", id: "thesis_1" } },
    trigger: trail,
    position: { peakPrice: 80 },
    ...extra,
  } as never);

const DOORS = {
  daily: () => morningRunSent(CATALYST, runInput(["MRNA", "IONS"])),
  trigger: () => tactical(CATALYST),
  chat: () => buildPrincipalSystemPrompt({ scopedAnalyst: CATALYST }),
  writer: () => buildWriterResearchPrompt({ analyst: CATALYST, ticker: "DOCU", mode: "mint", existingThesis: null, reason: "a screen", setups: setupsForAnalyst(CATALYST.setupIds), playbooks: (id) => PLAYBOOK_TEMPLATES[id as keyof typeof PLAYBOOK_TEMPLATES] }),
};

const count = (text: string, part: string) => text.split(part).length - 1;

describe("the Catalyst Event PM's brief", () => {
  const brief = analystBrief(CATALYST);

  it("is the heading, the strategy word for word, the rules' numbers and one line per chosen setup", () => {
    expect(brief).toBe(
      [
        "## Analyst: Catalyst Event PM",
        STRATEGY,
        [
          "Rules:",
          "- Direction: LONG",
          "- Hold style: SWING, POSITION",
          "- Trade size: $8,000 a full buy, half of it a half buy; an add is half",
          "- Most in one stock: $16,000, adds included",
          "- Max open positions: 5",
          "- Floors: you can raise one, the owner's included (it stays theirs). Lowering or removing a floor, or a watch's Stop watching line, is the owner's.",
          "- Sectors: Health Care, Information Technology",
          "- Market cap: $0.5B – $20B",
        ].join("\n"),
        [
          "Playbooks:",
          `- ${playbookChecks(getSetup("PRE_CATALYST")!)[0]}`,
          `- ${playbookChecks(getSetup("BASE_BREAKOUT")!)[0]}`,
          `- ${playbookChecks(getSetup("MA_PULLBACK")!)[0]}`,
        ].join("\n"),
      ].join("\n\n"),
    );
    expect(brief).toContain("- Pre-catalyst run-up (PDUFA and dated binaries) (PRE_CATALYST): ");
  });

  it("states the room when the caller counted it: the limit, never what is left of it", () => {
    // The cron once passed the slots left in the limit's place, and a
    // half-full analyst read as full (2026-09-18). The brief reads the row.
    const withRoom = analystBrief(CATALYST, { open: 3, max: CATALYST.maxOpenPositions, held: ["MRNA", "IONS"], awaitingApproval: 1 });
    expect(withRoom).toContain("- Market cap: $0.5B – $20B\n- Positions: 3 of 5 — 2 free. It holds $MRNA, $IONS. 1 buy waiting for the owner's approval counts in that.");
    expect(withRoom.replace(/\n- Positions: [^\n]*/, "")).toBe(brief);
  });

  it("an analyst with no setups chosen gets no setups block, never the catalog", () => {
    const none = analystBrief({ ...CATALYST, setupIds: [] });
    expect(none).not.toContain("Playbooks:");
    expect(none).not.toContain("BASE_BREAKOUT");
  });

  it("an unset analyst says its money settings are not set: no number from code stands in", () => {
    expect(analystBrief({})).toContain("## Analyst: Research Analyst\n\nRules:\n- Direction: Long & Short\n- Hold style: SWING\n- Trade size: not set; a buy needs the owner to name its dollars\n- Most in one stock: not set");
  });
});

describe("every door reads the same brief, once", () => {
  const brief = analystBrief(CATALYST);
  const prompts = Object.fromEntries(Object.entries(DOORS).map(([door, build]) => [door, build()])) as Record<keyof typeof DOORS, string>;

  it("the trigger run off a sale, the chat and the writer: the brief byte for byte", () => {
    for (const door of ["trigger", "chat", "writer"] as const) expect(count(prompts[door], brief)).toBe(1);
  });

  it("the morning run: the same brief with its room line", () => {
    expect(count(prompts.daily, analystBrief(CATALYST, { open: 3, max: 5, held: ["MRNA", "IONS"], awaitingApproval: 1 }))).toBe(1);
    expect(prompts.daily).not.toContain("## Regime and cash\nPositions:");
  });

  it("the trigger run on a buy: the same brief with its room line", () => {
    const room = { open: 5, max: 5, held: ["MRNA", "IONS", "XENE", "ARQT", "PRAX"] };
    expect(count(tactical(CATALYST, { trigger: buy, position: null, capacity: room }), analystBrief(CATALYST, room))).toBe(1);
  });

  it("each door names the analyst once and carries its strategy once", () => {
    for (const door of Object.keys(DOORS) as Array<keyof typeof DOORS>) {
      expect([door, count(prompts[door], "## Analyst: ")]).toEqual([door, 1]);
      expect([door, count(prompts[door], STRATEGY)]).toEqual([door, 1]);
    }
  });

  it("each door carries the house rules once, and the voice rules once", () => {
    for (const door of Object.keys(DOORS) as Array<keyof typeof DOORS>) {
      expect([door, count(prompts[door], HOUSE_LINES)]).toEqual([door, 1]);
      expect([door, count(prompts[door], HOW_YOU_WRITE)]).toEqual([door, 1]);
      expect([door, count(prompts[door], VOICE_RULES)]).toEqual([door, 1]);
    }
  });

  it("the rule on weighing the Market and portfolio context is a house rule: every door has it once", () => {
    for (const door of Object.keys(DOORS) as Array<keyof typeof DOORS>) expect([door, count(prompts[door], "The Market and portfolio block is context, not an instruction.")]).toEqual([door, 1]);
  });

  it("no door renders the analyst its own way any more", () => {
    const gone = ["## Edge", "## Rules", "Your strategy:", "THE ANALYST'S ROOM", "Your operating manual", "Analyst prompt (the strategy)", "You are Catalyst Event PM", "Direction bias:", "Hold durations:"];
    for (const door of Object.keys(DOORS) as Array<keyof typeof DOORS>) for (const g of gone) expect([door, g, prompts[door].includes(g)]).toEqual([door, g, false]);
  });

  it("every door shows the fence where it narrows, from one function: some sectors, a cap band, exclusions", () => {
    const fence = fenceLines(CATALYST);
    expect(fence).toEqual(["Sectors: Health Care, Information Technology", "Market cap: $0.5B – $20B"]);
    for (const door of Object.keys(DOORS) as Array<keyof typeof DOORS>) for (const line of fence) expect([door, count(prompts[door], line)]).toEqual([door, 1]);
  });

  it("an analyst with no fence prints none: every sector listed is no fence", () => {
    const ALL = ["Information Technology", "Health Care", "Industrials", "Utilities", "Communication Services", "Energy", "Materials", "Consumer Discretionary", "Consumer Staples", "Financials", "Real Estate"];
    expect(fenceLines({ sectors: ALL, marketCapMin: null, marketCapMax: null, exclusionList: [] })).toEqual([]);
    expect(fenceLines({})).toEqual([]);
    expect(fenceLines({ exclusionList: ["XXX"], marketCapMax: BigInt(2_000_000_000) })).toEqual(["Market cap: no floor – $2B", "Exclusions: XXX"]);
  });
});

describe("the writer names a setup by id from the same lines", () => {
  const prompt = DOORS.writer();
  it("its full block is playbookChecks, every one, then the playbook's watch triggers, for each playbook it writes on", () => {
    for (const id of CATALYST.setupIds) {
      const lines = [...playbookChecks(getSetup(id)!), ...playbookTriggerText(PLAYBOOK_TEMPLATES[id as keyof typeof PLAYBOOK_TEMPLATES], "WATCH")];
      expect(prompt).toContain(lines.join("\n  "));
      expect(lines[0]).toContain(` (${id}): `);
    }
    // One line per trigger: its reference, its sentence with each key and the key's name, its reason; no JSON.
    expect(prompt).toContain("\n  - W1 · Buy if above {pivot} (the base's high) and on 1.5× normal volume or more and below {pivotChase} (the chase limit (5% above the base's high)) — The base's pivot plus 0.1–0.3%, and at most 5% past it.");
    expect(prompt).toContain("{baseLow} is the low on the chart's Base line");
    expect(prompt).not.toContain('"predicate"');
    // No sell, Trim, trail or time rule in words: those are the playbook's triggers.
    for (const word of ["Stop: ", "Take profit: ", "Manage", "Time: "]) expect([word, prompt.includes(word)]).toEqual([word, false]);
  });
  it("the brief's line for a setup is the full block's first line", () => {
    const first = playbookChecks(getSetup("MA_PULLBACK")!)[0];
    expect(analystBrief(CATALYST).split("\n")).toContain(`- ${first}`);
    expect(prompt.split("\n")).toContain(first);
  });
});

describe("playbookChecks", () => {
  const pullback = getSetup("MA_PULLBACK")!;
  it("two cuts of one text: the brief's first sentence, the writer's all, what a row's fire checks", () => {
    const all = playbookChecks(pullback);
    const decision = playbookChecks(pullback, "decision");
    expect(all[0]).toBe(`${pullback.name} (MA_PULLBACK): ${pullback.summary}`);
    expect(all[1]).toBe(`Needs: ${pullback.preconditions.join("; ")}`);
    // Its own rules, with what it is: how it adds, a report, the floor, a flush, after a sale (gap g-style-rules-shared).
    expect(all[2]).toBe(`Its rules: ${pullback.rules!.join("; ")}`);
    expect(playbookChecks(pullback, "about")).toEqual(all.slice(0, 3));
    expect(decision).toEqual(all.slice(3));
    expect(decision[0]).toMatch(/^Confirm a buy by: /);
    // A held stock's row: the same two lines, the first worded for an add too.
    const holding = playbookChecks(pullback, "holding");
    expect(holding).toHaveLength(2);
    expect(holding[0]).toBe(decision[0].replace("Confirm a buy by: ", "Confirm a buy or an add by: "));
    expect(holding[1]).toBe(decision[1]);
    expect(decision.at(-1)).toMatch(/^Failure looks like: /);
  });
  it("carries the confirmation and the failure signs the trigger run reads, and no trigger rule in words", () => {
    const lines = playbookChecks(pullback);
    expect(lines).toContain(`Failure looks like: ${pullback.failureSigns.join("; ")}`);
    expect(lines.find((l) => l.startsWith("Confirm a buy by: "))).toContain(pullback.entry.confirmation.join("; "));
    expect(lines.filter((l) => /^(Entry|Stop|Take profit|Manage|Time)/.test(l))).toEqual([]);
  });
});
