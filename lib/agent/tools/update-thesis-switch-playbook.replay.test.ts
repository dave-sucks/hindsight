/**
 * A holding that no longer fits its playbook is switched to the one it fits (g-who-moves, g-csco-wrong-playbook):
 * the save that names another playbook takes the old playbook's lines for a holding off, puts the new one's on,
 * priced from today's chart, our cost and the floor, keeps the floor and the owner's own lines, and says it in one
 * Activity line.
 *
 * Replay: CSCO, bought Dec 3, 2026 on a breakout but filed as an episodic pivot (a gap), so it was held with the gap
 * playbook's lines: a look on a close under the gap day's middle (12% under the buy), a 5-day check and a trim
 * after 5 days. Before this change nothing took those off: naming the breakout playbook on a holding wrote only its
 * fill-time lines beside the gap's.
 */

const mockThesisFindUnique = jest.fn();
const mockThesisUpdate = jest.fn();
const mockPositionFindFirst = jest.fn();
const mockWriteThesisUpdate = jest.fn().mockResolvedValue(undefined);
const mockLoadFillChart = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: {
    thesis: { findUnique: mockThesisFindUnique, update: mockThesisUpdate },
    position: { findFirst: mockPositionFindFirst },
    thesisUpdate: { findFirst: jest.fn().mockResolvedValue(null) },
    account: { findUnique: jest.fn().mockResolvedValue(null) },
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
import { getSetup } from "@/lib/agent/knowledge/setups";
import type { Trigger } from "@/lib/agent/triggers/types";

/** CSCO's holding lines from the gap playbook, as the fill and After the buy wrote them; one look of the owner's. */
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
      "PROPOSAL: Review if below $79.80 · only on the close",
      // A third at what the buy expects: 20% over the $79.80 pivot.
      "PROPOSAL: Trim 33% if above $95.76",
      "FILL: Review every 7 days",
      "FILL: Review 20 trading days after the buy",
    ]);

    const lines = activity();
    expect(lines).toContain("Playbook now Base breakout, was Episodic pivot / earnings gap: 3 lines of the old playbook's came off; 4 lines of Base breakout's went on. The floor stays: Sell if below $74.40.");

    // The reply gives the new playbook as a stock we hold reads it: After the buy read it only as a buy line
    // (second review of expert review F1-29). Its rules, then its lines for a holding, each marked on the stock.
    const playbook = String(result.data.playbook);
    const breakout = getSetup("BASE_BREAKOUT")!;
    expect(playbook.split("\n").slice(0, 3)).toEqual(["## $CSCO's playbook", `Base breakout (BASE_BREAKOUT): ${breakout.summary}`, `Its rules: ${breakout.rules!.join("; ")}`]);
    expect(playbook).toContain("Its lines for a stock we hold");
    expect(playbook).toMatch(/- H\d · .*On the stock/);
    expect(playbook).not.toContain("Needs:");
  });

  it("naming NONE takes the old playbook's holding lines off and puts nothing on; the floor stays", async () => {
    mockThesisFindUnique.mockResolvedValueOnce(cscoRow());
    const result = await tool().execute({ thesis_id: "t_csco", rationale: "No playbook of mine fits it now.", setup_id: "NONE" });
    const next = saved().triggers!;
    expect(next.map((t) => t.id)).toEqual(["floor", "owners"]);
    expect(activity()).toContain("No playbook now, was Episodic pivot / earnings gap: 3 lines of the old playbook's came off. The floor stays: Sell if below $74.40.");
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
