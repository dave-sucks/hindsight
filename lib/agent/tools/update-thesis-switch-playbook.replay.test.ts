/**
 * A holding that no longer fits its playbook is switched to the one it fits (g-who-moves, g-csco-wrong-playbook):
 * the save that names another playbook takes the old playbook's lines for a holding off, puts the new one's on,
 * priced from today's chart, our cost and the floor, keeps the floor and the owner's own lines, and says it in one
 * Activity line.
 *
 * Replay: CSCO, bought Dec 3, 2026 on a breakout but filed as an episodic pivot (a gap), so it was held with the gap
 * playbook's lines: a review on a close under the gap day's middle (12% under the buy), a 5-day check and a trim
 * after 5 days. Before this change nothing took those off: naming the breakout playbook on a holding wrote only its
 * fill-time lines beside the gap's.
 */

const mockThesisFindUnique = jest.fn();
const mockThesisUpdate = jest.fn();
const mockPositionFindFirst = jest.fn();
const mockWriteThesisUpdate = jest.fn().mockResolvedValue(undefined);
const mockLoadFillChart = jest.fn();
const mockAccountFindUnique = jest.fn().mockResolvedValue(null);

jest.mock("@/lib/prisma", () => ({
  prisma: {
    thesis: { findUnique: mockThesisFindUnique, update: mockThesisUpdate },
    position: { findFirst: mockPositionFindFirst },
    thesisUpdate: { findFirst: jest.fn().mockResolvedValue(null) },
    account: { findUnique: mockAccountFindUnique },
  },
}));
jest.mock("@/lib/actions/finnhub.actions", () => ({ getStockQuote: jest.fn().mockResolvedValue(null) }));
jest.mock("@/lib/agent/thesis-updates", () => ({
  writeThesisUpdate: mockWriteThesisUpdate,
  diffThesisFields: jest.fn().mockReturnValue({}),
  compactFieldChanges: (fc: unknown) => fc,
}));
jest.mock("@/lib/agent/triggers/load-levels", () => ({
  loadLevelSources: jest.fn().mockResolvedValue(new Map()),
  resolveThesisLadder: jest.fn().mockReturnValue([]),
}));
jest.mock("@/lib/proposals/fill-chart", () => ({ loadFillChart: mockLoadFillChart }));

import { updateThesis } from "./update-thesis";
import type { ToolContext } from "@/lib/agent/tool-context";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { expectsWords, getSetup } from "@/lib/agent/knowledge/setups";
import type { Trigger } from "@/lib/agent/triggers/types";

/** CSCO's holding lines from the gap playbook, as the fill and After the buy wrote them; one review of the owner's. */
const CSCO_TRIGGERS: Trigger[] = [
  { id: "floor", action: "EXIT", fireMode: "ASK_NOW", source: "AGENT", playbook: "PROPOSAL", predicate: { watch: "price", is: "below", value: 74.4 }, rationale: "Under the breakout's base, 1 ATR under the buy." },
  { id: "gapMid", action: "REVIEW", fireMode: "ASK_NOW", source: "DEFAULT", playbook: "PROPOSAL", predicate: { watch: "price", is: "below", value: 70.2, settings: { onClose: true } }, rationale: "The gap day's middle, on the holding." },
  { id: "five", action: "REVIEW", source: "DEFAULT", playbook: "FILL", predicate: { watch: "from_date", is: "after", value: 5, variable: "buy" }, rationale: "A gap buy not above the buy by now has failed." },
  { id: "trim5", action: "TRIM", trimPct: 33, source: "DEFAULT", playbook: "FILL", predicate: { match: "all", conditions: [{ watch: "from_date", is: "after", value: 5, variable: "buy" }, { watch: "move", is: "above", value: 1, variable: "entry" }] }, rationale: "A third off once the gap worked." },
  { id: "owners", action: "REVIEW", source: "PRINCIPAL", playbook: "FILL", predicate: { watch: "price", is: "above", value: 95 }, rationale: "Mine: a look at $95." },
] as Trigger[];

/** CSCO's chart on Dec 4: the base it broke out of, $76 to $79.80. */
const CHART = {
  price: 80.6,
  base: { pivot: 79.8, low: 76 },
  range: { high20: 81, low20: 75.5, high52w: 81, low52w: 52 },
  swings: { lastHigh: { price: 79.8, date: "2026-11-20" }, lastLow: { price: 76, date: "2026-11-25" } },
  gaps: [],
  reportDay: null,
};

function cscoRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "t_csco", userId: "user_1", ticker: "CSCO", status: "HOLDING", direction: "LONG", horizon: "SWING",
    setupId: "EPISODIC_PIVOT", researchRun: { agentConfigId: "analyst_1" },
    bullCase: null, bearCase: null, coreBelief: "Networking orders turned.", keyAssumptions: [], invalidationConds: [], scoring: null,
    conviction: "MEDIUM", convictionRationale: "x", variantView: null, catalystDate: null, maxHoldDays: null,
    lastReviewedAt: new Date("2026-12-03T15:00:00Z"), triggers: CSCO_TRIGGERS, triggerState: {},
    ...overrides,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tool = (): { execute: (args: any) => Promise<any> } =>
  updateThesis({ runId: "run_csco", userId: "user_1", accountId: "account_1", analystId: "analyst_1", groupId: (p: string) => p } as ToolContext) as never;

const saved = () => (mockThesisUpdate.mock.calls[0][0].data as { triggers?: Trigger[]; setupId?: string });
const activity = () => ((mockWriteThesisUpdate.mock.calls[0][0] as { fieldChanges?: { triggerOps?: { to: { text: string }[] } } }).fieldChanges?.triggerOps?.to ?? []).map((l) => l.text);

describe("a holding switched to the playbook it fits", () => {
  beforeEach(() => {
    mockThesisFindUnique.mockReset();
    mockThesisUpdate.mockReset();
    mockThesisUpdate.mockResolvedValue(cscoRow());
    mockPositionFindFirst.mockReset();
    mockPositionFindFirst.mockResolvedValue({ avgCost: 80.12 });
    mockWriteThesisUpdate.mockClear();
    mockLoadFillChart.mockReset();
    mockLoadFillChart.mockResolvedValue(CHART);
  });

  it("CSCO: the gap's lines come off, the breakout's go on priced from the chart and the buy, and the floor and the owner's look stay", async () => {
    mockThesisFindUnique.mockResolvedValueOnce(cscoRow());
    const result = await tool().execute({ thesis_id: "t_csco", rationale: "Bought on the breakout above $79.80, not a gap.", setup_id: "BASE_BREAKOUT" });
    expect(result.data?.ok).not.toBe(false);

    const data = saved();
    expect(data.setupId).toBe("BASE_BREAKOUT");
    const next = data.triggers!;
    // The floor and the owner's look as they were (a review with no fire mode reads as the next morning's).
    expect(next.find((t) => t.id === "floor")).toEqual(CSCO_TRIGGERS[0]);
    expect(next.find((t) => t.id === "owners")).toMatchObject(CSCO_TRIGGERS[4]);
    expect(next.some((t) => ["gapMid", "five", "trim5"].includes(t.id))).toBe(false);
    expect(next.filter((t) => !["floor", "owners"].includes(t.id)).map((t) => `${t.playbook}: ${sentenceOf(t)}`)).toEqual([
      "PROPOSAL: Sell if below $79.80 · only on the close",
      // A third at what the buy expects: 20% over the $79.80 pivot.
      "PROPOSAL: Trim 33% if above $95.76",
      "FILL: Review every 7 days",
      "FILL: Review 20 trading days after the buy",
    ]);

    const lines = activity();
    expect(lines).toContain("Playbook now Base breakout, was Episodic pivot / earnings gap: 3 lines of the old playbook's came off; 4 lines of Base breakout's went on. The floor stays: Sell if below $74.40.");

    // The reply gives the new playbook whole, its one text, as every run reads it (expert review 1.16-6). The agent just
    // picked it and needs its rules and triggers (ER-150); nothing says which lines are on the stock (ER-189).
    const playbook = String(result.data.playbook);
    const breakout = getSetup("BASE_BREAKOUT")!;
    expect(playbook.split("\n").slice(0, 3)).toEqual(["## $CSCO's playbook", `Base breakout (BASE_BREAKOUT): ${breakout.words.about}`, `What it expects: a buy expects ${expectsWords(breakout.words.expects)}`]);
    expect(playbook).toContain(`Its rules: ${breakout.words.rules.join("; ")}`);
    expect(playbook).toContain("Its lines for a stock we hold");
    expect(playbook).toMatch(/^- H1 · /m);
    expect(playbook).not.toMatch(/On the stock|Not on it/);
    expect(playbook).not.toContain("What qualifies:");
  });

  it("naming NONE takes the old playbook's holding lines off and puts nothing on; the floor stays", async () => {
    mockThesisFindUnique.mockResolvedValueOnce(cscoRow());
    const result = await tool().execute({ thesis_id: "t_csco", rationale: "No playbook of mine fits it now.", setup_id: "NONE" });
    const next = saved().triggers!;
    expect(next.map((t) => t.id)).toEqual(["floor", "owners"]);
    expect(activity()).toContain("Playbook now none, was Episodic pivot / earnings gap: 3 lines of the old playbook's came off. The floor stays: Sell if below $74.40.");
    // No playbook, no block.
    expect(result.data).not.toHaveProperty("playbook");
  });

  it("the same playbook again changes no trigger", async () => {
    mockThesisFindUnique.mockResolvedValueOnce(cscoRow());
    const result = await tool().execute({ thesis_id: "t_csco", rationale: "Still the gap.", setup_id: "EPISODIC_PIVOT" });
    expect(mockThesisUpdate.mock.calls[0]?.[0].data.triggers).toBeUndefined();
    expect(result.data).not.toHaveProperty("playbook");
  });

  it("a watch naming another playbook takes no holding lines off: the Writer's save writes a watch's", async () => {
    mockThesisFindUnique.mockResolvedValueOnce(cscoRow({ status: "WATCHING" }));
    const result = await tool().execute({ thesis_id: "t_csco", rationale: "A base now.", setup_id: "BASE_BREAKOUT" });
    expect(mockThesisUpdate.mock.calls[0]?.[0].data.triggers).toBeUndefined();
    expect(result.data).not.toHaveProperty("playbook");
  });
});

/**
 * Hub gap g-switch-close-sale (the owner's yes, Dec 7): a breakout or flag holding carries a sale on a close back
 * under its pivot beside its floor (expert review F2-6). Before, a switch took it off as an agent's edit, which the
 * owner's "Agents can only tighten a stop" (on by default) refused: the stock kept "the breakout failed" under
 * another playbook, and on a switch to a flag the old pivot stood in for the flag's own failure line. The sale on
 * the close leaves with its playbook; the floor never moves.
 */
describe("a holding switched off a breakout, with 'Agents can only tighten a stop' on", () => {
  const BREAKOUT: Trigger[] = [
    CSCO_TRIGGERS[0],
    { id: "pivotClose", action: "EXIT", fireMode: "ASK_NOW", source: "DEFAULT", playbook: "PROPOSAL", predicate: { watch: "price", is: "below", value: 79.8, settings: { close: true } }, rationale: "A close back under the pivot is a failed breakout: sell it before the floor." },
    { id: "clock", action: "REVIEW", source: "DEFAULT", playbook: "FILL", predicate: { watch: "from_date", is: "after", value: 20, variable: "buy" }, rationale: "A breakout that has gone nowhere in a month has failed." },
    CSCO_TRIGGERS[4],
  ] as Trigger[];

  beforeEach(() => {
    mockThesisFindUnique.mockReset();
    mockThesisUpdate.mockReset();
    mockThesisUpdate.mockResolvedValue(cscoRow({ setupId: "BASE_BREAKOUT", triggers: BREAKOUT }));
    mockPositionFindFirst.mockReset();
    mockPositionFindFirst.mockResolvedValue({ avgCost: 80.12 });
    mockWriteThesisUpdate.mockClear();
    mockLoadFillChart.mockReset();
    mockLoadFillChart.mockResolvedValue(CHART);
    mockAccountFindUnique.mockReset();
    mockAccountFindUnique.mockResolvedValue({ agentsOnlyRaiseStops: true });
  });

  it("to a flag: the pivot's close sale comes off, the flag's own goes on at its high, and the floor is unchanged", async () => {
    mockThesisFindUnique.mockResolvedValueOnce(cscoRow({ setupId: "BASE_BREAKOUT", triggers: BREAKOUT }));
    const result = await tool().execute({ thesis_id: "t_csco", rationale: "It is flagging under its high now, not basing.", setup_id: "MOMENTUM_FLAG" });
    expect(result.data?.ok).not.toBe(false);
    const next = saved().triggers!;
    // The floor: the same trigger, the same price, untouched.
    expect(next.find((t) => t.id === "floor")).toEqual(CSCO_TRIGGERS[0]);
    expect(next.filter((t) => t.action === "EXIT" && sentenceOf(t).startsWith("Sell if below $74.40"))).toHaveLength(1);
    expect(next.some((t) => t.id === "pivotClose")).toBe(false);
    const closeSales = next.filter((t) => t.action === "EXIT" && t.id !== "floor").map((t) => sentenceOf(t));
    // The flag's failure line at its high (the 20-day high, $81), not the breakout's $79.80 pivot.
    expect(closeSales).toEqual(["Sell if below $81 · only on the close"]);
    expect(activity().join(" ")).not.toContain("only the owner can remove it");
    expect(activity().join(" ")).toContain("The floor stays: Sell if below $74.40.");
  });

  it("to no playbook: the close sale comes off with the breakout's other lines; the floor and the owner's look stay", async () => {
    mockThesisFindUnique.mockResolvedValueOnce(cscoRow({ setupId: "BASE_BREAKOUT", triggers: BREAKOUT }));
    await tool().execute({ thesis_id: "t_csco", rationale: "No playbook of mine fits it now.", setup_id: "NONE" });
    const next = saved().triggers!;
    expect(next.map((t) => t.id)).toEqual(["floor", "owners"]);
    expect(next.find((t) => t.id === "floor")).toEqual(CSCO_TRIGGERS[0]);
    expect(activity()).toContain("Playbook now none, was Base breakout: 2 lines of the old playbook's came off. The floor stays: Sell if below $74.40.");
  });

  it("an owner's own sale on the close stays through the switch", async () => {
    const owners = { ...BREAKOUT[1], id: "ownersClose", source: "PRINCIPAL" } as Trigger;
    mockThesisFindUnique.mockResolvedValueOnce(cscoRow({ setupId: "BASE_BREAKOUT", triggers: [...BREAKOUT.filter((t) => t.id !== "pivotClose"), owners] }));
    await tool().execute({ thesis_id: "t_csco", rationale: "No playbook of mine fits it now.", setup_id: "NONE" });
    const next = saved().triggers!;
    expect(next.map((t) => t.id)).toEqual(["floor", "owners", "ownersClose"]);
  });
});
