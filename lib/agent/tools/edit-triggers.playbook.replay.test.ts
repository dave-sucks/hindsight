/**
 * edit_triggers takes a playbook trigger by its reference (W1, H2) and a
 * chart key in an agent's own trigger ({gapDayHigh}); code writes today's
 * number for both from the chart (T1, 2026-11-19).
 *
 * SNDK on EPISODIC_PIVOT, a stock we watch, on its chart of 2026-11-03 as the
 * PEAD Specialist's Writer was shown it (scripts/hero-cases/sndk-writer-watch):
 * price $1,126.52; the newest gap that day, up 3.0%, low $1,100.53, middle
 * $1,126.86, high $1,153.19; no base. The call goes through the tool's own
 * input schema, as the SDK parses a model's call, then the real save.
 */
import { SELL_ON_A_WATCH } from "@/lib/agent/triggers/condition/actions";
import type { z } from "zod";
import { replayTool, thesisRow, positionRow, openingOrderRow, agentConfigRow, accountRow, triggerSentences, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import type { Trigger } from "@/lib/agent/triggers/types";
import { splitRefused } from "@/lib/agent/triggers/each";

const SNDK_CHART = {
  price: 1126.52,
  base: null,
  gaps: [{ date: "2026-11-03", direction: "UP", pct: 3.0, low: 1100.53, mid: 1126.86, high: 1153.19 }],
  // Read as SNDK's report day too (expert review 1.6: the drift's keys are the report day's).
  reportDay: { reportDate: "2026-11-02", hour: "amc", date: "2026-11-03", pct: 3.5, openPct: 3.0, spyPct: -0.2, volumeRatio: 2.4, low: 1100.53, mid: 1126.86, high: 1153.19, sessionsAgo: 2 },
  range: { high20: 1733.28, low20: 1067.4, high52w: 2354.39, low52w: 183, pctBelow52wHigh: 52.2, pctAbove52wLow: 515.6 },
  swings: { lastHigh: { price: 1909.48, date: "2026-09-22" }, lastLow: { price: 1659.02, date: "2026-09-28" } },
};
const THESIS = "sndk_watch";

async function edit(args: Record<string, unknown>, row: Partial<Row> = {}, chart: object = SNDK_CHART) {
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const { editTriggers } = await import("./edit-triggers");
    schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", runMode: "RESEARCH_RUN" } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  return replayTool("edit-triggers", "editTriggers", {
    seed: {
      thesis: [thesisRow({ id: THESIS, ticker: "SNDK", status: "WATCHING", direction: "LONG", setupId: "EPISODIC_PIVOT", analystId: REPLAY_ANALYST_ID, triggers: [], ...row })],
      agentConfig: [agentConfigRow()],
      account: [accountRow()],
    },
    args: schema.parse({ thesis_id: THESIS, ...args }) as Record<string, unknown>,
    ctx: { runMode: "RESEARCH_RUN", analystId: REPLAY_ANALYST_ID },
    quotes: { SNDK: 1126.52 },
    mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => chart }) },
  });
}
const stored = (r: Awaited<ReturnType<typeof edit>>) => r.db.store.thesis.find((t) => t.id === THESIS)!;
const ops = (r: Awaited<ReturnType<typeof edit>>) => ((r.result.data?.trigger_ops ?? []) as Array<{ ok: boolean; text: string; reason?: string }>);

describe("a playbook trigger by its reference", () => {
  it("W2, the episodic pivot's buy, is priced from the gap day's high to 5% past it and marked the playbook's", async () => {
    const r = await edit({ add: [{ playbook_trigger: "W2" }] });
    expect(r.refused).toBe(false);
    expect(triggerSentences(stored(r))).toEqual(["Buy if above $1153.19 and below $1210.85"]);
    expect((stored(r).triggers as Trigger[])[0]).toMatchObject({ action: "ENTER", playbook: "WATCH", rationale: "The gap day's high, and at most 5% past it." });
    // One Activity line, as every edit.
    const lines = r.db.store.thesisUpdate.flatMap((u) => ((u.fieldChanges as { triggerOps?: { to: Array<{ text: string }> } })?.triggerOps?.to ?? []).map((o) => o.text));
    expect(lines).toEqual(["Added: Buy if above $1153.19 and below $1210.85"]);
  });

  it("a reference the playbook doesn't have is refused with its references", async () => {
    const r = await edit({ add: [{ playbook_trigger: "W9" }] });
    expect(ops(r)[0].reason).toMatch(/has no W9: its triggers are W1, W2, W3, W4, H1, H2, H3, H4/);
    expect(stored(r).triggers).toEqual([]);
  });

  // The general rule (Dave, Dec 9): only what's impossible on this stock is refused, never which list a trigger is on.
  it("a sale on a stock we only watch is refused by the general rule: no shares to sell", async () => {
    const r = await edit({ add: [{ playbook_trigger: "H1" }] });
    expect(ops(r)[0].reason).toBe(SELL_ON_A_WATCH);
  });

  it("a Review from the holding's list goes on a watch: a Review is possible on any stock", async () => {
    const r = await edit({ add: [{ playbook_trigger: "H2" }] });
    expect((stored(r).triggers as Array<{ action: string }>).map((t) => t.action)).toEqual(["REVIEW"]);
  });

  it("on a stock with no playbook it is refused, with what to do instead", async () => {
    const r = await edit({ add: [{ playbook_trigger: "W1" }] }, { setupId: null });
    expect(ops(r)[0].reason).toMatch(/'s playbook is none\. Name one with setup_id, or write the trigger yourself\./);
  });

  it("the same call may name the playbook it reads from: naming it on a watch writes its watch lines (expert review 1.16-5)", async () => {
    const r = await edit({ setup_id: "PEAD", add: [{ playbook_trigger: "W1" }] }, { setupId: null });
    expect(triggerSentences(stored(r))).toEqual(["Buy if above $1126.86 and within 3 trading days after the report's first trading day", "Review every 7 days", "Stop watching if below $1100.53 · only on the close"]);
  });
});

describe("a chart key in an agent's own trigger", () => {
  const review = (value: string) => ({ action: "REVIEW", predicate: { watch: "price", is: "below", value, settings: { close: true } }, rationale: "Under the gap day's low the gap has failed; look again." });

  it("{gapDayLow} is written as today's number, $1,100.53", async () => {
    const r = await edit({ add: [review("{gapDayLow}")] });
    expect(r.refused).toBe(false);
    expect(triggerSentences(stored(r))).toEqual(["Review if below $1100.53 · only on the close"]);
    expect((stored(r).triggers as Trigger[])[0].playbook).toBeUndefined();
  });

  it("a key the chart can't give today is refused with the reason", async () => {
    const r = await edit({ add: [review("{pivot}")] });
    expect(ops(r)[0].reason).toBe("Not written: {pivot}: the chart has no base. Use another key or a line (sma20, sma50, high20), or leave it.");
    expect(stored(r).triggers).toEqual([]);
  });

  it("an unknown key is refused, naming the valid ones", async () => {
    const r = await edit({ add: [review("{gapHigh}")] });
    expect(ops(r)[0].reason).toMatch(/^\{gapHigh\} isn't a key\. The keys are \{pivot\}, \{pivotChase\}, .*\{sellPrice\}\.$/);
  });

  it("a live line stays a line: below the 50-day average is read at every check", async () => {
    const r = await edit({ add: [{ action: "REVIEW", predicate: { watch: "price", is: "below", value: "sma50" }, rationale: "Below the 50-day the trend has turned." }] });
    expect(triggerSentences(stored(r))).toEqual(["Review if below the 50-day average"]);
  });

  it("a refused add leaves the rest of the call to land", async () => {
    const r = await edit({ add: [review("{pivot}"), { playbook_trigger: "W2" }] });
    expect(ops(r).map((o) => o.ok)).toEqual([false, true]);
    expect(triggerSentences(stored(r))).toEqual(["Buy if above $1153.19 and below $1210.85"]);
  });
});

describe("the Writer and the Holding refresh price from the chart: a price is a key or a line, never a typed number", () => {
  const writerCtx = { runMode: "THESIS_WRITER", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "SNDK", thesisId: THESIS, triggerId: "" } };
  let writerSchema!: z.ZodTypeAny;
  beforeAll(async () => {
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
      const { editTriggers } = await import("./edit-triggers");
      writerSchema = (editTriggers({ runId: "r", userId: "u", accountId: "a", ...writerCtx } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
    });
  });
  const price = (value: unknown) => ({ add: [{ action: "REVIEW", predicate: { watch: "price", is: "below", value }, rationale: "r" }] });

  it("its schema takes a key or a line for a price, and no number; a % move keeps its number", () => {
    const refused = (call: unknown) => splitRefused(writerSchema.parse(call) as never).refused;
    expect(refused(price(1100.53))[0].reason).toContain("a run never types a price");
    expect(refused(price("{gapDayLow}"))).toEqual([]);
    expect(refused(price("sma50"))).toEqual([]);
    expect(refused({ add: [{ action: "REVIEW", predicate: { watch: "move", is: "near", value: 2, variable: "sma50" }, rationale: "r" }] })).toEqual([]);
    // A typed number on an edit reaches the tool, which refuses it on a price with the fix (below), never dropped silently.
    expect(writerSchema.safeParse({ edit: [{ id: "x", level: 148 }] }).data).toEqual({ edit: [{ id: "x", level: 148 }] });
  });

  const floorRow = { status: "HOLDING", triggers: [{ id: "floor", action: "EXIT", predicate: { watch: "price", is: "below", value: 1000 }, rationale: "The floor." }] };
  async function writerEdit(edit: unknown[]) {
    return replayTool("edit-triggers", "editTriggers", {
      seed: { thesis: [thesisRow({ id: THESIS, ticker: "SNDK", direction: "LONG", setupId: "EPISODIC_PIVOT", analystId: REPLAY_ANALYST_ID, ...floorRow })], agentConfig: [agentConfigRow()], account: [accountRow()] },
      args: writerSchema.parse({ edit }) as Record<string, unknown>,
      ctx: writerCtx,
      quotes: { SNDK: 1126.52 },
      mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => SNDK_CHART }) },
    });
  }

  it("an edit moves the floor to a key: the gap day's low, $1,100.53", async () => {
    const r = await writerEdit([{ id: "floor", price: "{gapDayLow}", rationale: "Under the gap day's low the gap failed." }]);
    expect(triggerSentences(stored(r))).toEqual(["Sell if below $1100.53"]);
  });

  it("a typed price on the floor comes back with the key fix, and a % sent to the floor is refused for its unit; the floor stays", async () => {
    const typed = await writerEdit([{ id: "floor", value: 1050, rationale: "A typed price." }]);
    expect(ops(typed)[0].reason).toMatch(/^A price is a chart key/);
    expect(triggerSentences(stored(typed))).toEqual(["Sell if below $1000"]);
    const r = await writerEdit([{ id: "floor", pct: 1050, rationale: "A typed price." }]);
    expect(ops(r)[0].reason).toMatch(/^This trigger's number isn't a %/);
    expect(triggerSentences(stored(r))).toEqual(["Sell if below $1000"]);
  });
});

describe("After the buy prices from the chart as the Writer does", () => {
  it("its edit_triggers takes a key or a line for a price, never a typed number", async () => {
    let schema!: z.ZodTypeAny;
    await jest.isolateModulesAsync(async () => {
      jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
      const { editTriggers } = await import("./edit-triggers");
      schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", runMode: "AFTER_BUY", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "SNDK", thesisId: THESIS, triggerId: "" } } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
    });
    const price = (value: unknown) => ({ add: [{ action: "REVIEW", predicate: { watch: "price", is: "below", value }, rationale: "r" }] });
    const refused = (call: unknown) => splitRefused(schema.parse(call) as never).refused;
    expect(refused(price(1100.53))[0].reason).toContain("a run never types a price");
    expect(refused(price("{swingLow}"))).toEqual([]);
    expect(refused({ add: [{ playbook_trigger: "H2" }] })).toEqual([]);
  });
});

describe("After the buy and the floor that came with the buy: the rule every agent has, no block of its own", () => {
  const afterBuyCtx = { runMode: "AFTER_BUY", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "SNDK", thesisId: THESIS, triggerId: "" } };
  const holding = { status: "HOLDING", triggers: [
    { id: "floor", action: "EXIT", predicate: { watch: "price", is: "below", value: 1000 }, rationale: "Under the gap day's low.", source: "AGENT" },
    { id: "clock", action: "REVIEW", predicate: { watch: "repeat", value: 30 }, rationale: "A monthly look.", source: "AGENT" },
  ] };
  const SNDK_POSITION = positionRow({ symbol: "SNDK", analystId: REPLAY_ANALYST_ID, status: "OPEN", avgCost: 1126.52, quantity: 5 });
  async function afterBuyEdit(args: Record<string, unknown>) {
    return replayTool("edit-triggers", "editTriggers", {
      seed: { thesis: [thesisRow({ id: THESIS, ticker: "SNDK", direction: "LONG", setupId: "EPISODIC_PIVOT", analystId: REPLAY_ANALYST_ID, ...holding })], agentConfig: [agentConfigRow()], account: [accountRow()], position: [SNDK_POSITION], order: [openingOrderRow(SNDK_POSITION, THESIS)] },
      args,
      ctx: afterBuyCtx,
      quotes: { SNDK: 1126.52 },
      mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => SNDK_CHART }) },
    });
  }

  // Expert review 5.6 (4.2-10): no block of its own. Its instructions leave the floor; the rule every agent has
  // (only the owner lowers or removes a floor, the ratchet) still holds.
  it("it may raise the floor, as any agent may: an edit to the gap day's low, $1,100.53, lands", async () => {
    const r = await afterBuyEdit({ edit: [{ id: "floor", price: "{gapDayLow}", rationale: "Under the gap day." }, { id: "clock", days: 21, rationale: "Three weeks to the report." }] });
    expect(ops(r).every((o) => o.ok)).toBe(true);
    expect(triggerSentences(stored(r)).sort()).toEqual(["Review every 21 days", "Sell if below $1100.53"]);
  });

  it("removing or lowering the floor is refused by the owner's rule, and the rest of the call lands", async () => {
    const r = await afterBuyEdit({ edit: [{ id: "clock", days: 21, rationale: "Three weeks to the report." }], remove: [{ id: "floor", reason: "Restating it." }] });
    expect(ops(r).filter((o) => !o.ok)).toHaveLength(1);
    expect(triggerSentences(stored(r)).sort()).toEqual(["Review every 21 days", "Sell if below $1000"]);
    const lower = await afterBuyEdit({ add: [{ action: "EXIT", predicate: { watch: "price", is: "below", value: "{low52}" }, rationale: "The year's low." }] });
    expect(ops(lower)[0]).toMatchObject({ ok: false });
    expect(triggerSentences(stored(lower))).toContain("Sell if below $1000");
  });
});

// The second read of #1320: a holding that keeps a playbook line under another action (CSCO's pivot look, written
// before the breakout's close under the pivot became a sale) has that line: H2 is not added beside it.
describe("a playbook line already on the stock under another action", () => {
  const look: Trigger = { id: "look1234", action: "REVIEW", fireMode: "ASK_NOW", source: "DEFAULT", playbook: "PROPOSAL", predicate: { watch: "price", is: "below", value: 1105, settings: { close: true } }, rationale: "A close back under the pivot." };
  const floor: Trigger = { id: "floor123", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: "below", value: 1050 }, rationale: "The base's low." };
  const based = { ...SNDK_CHART, base: { pivot: 1110, low: 1060 } };

  it("H2, the close under the pivot, is refused and named as the review the stock has", async () => {
    const r = await edit({ add: [{ playbook_trigger: "H2" }] }, { status: "HOLDING", setupId: "BASE_BREAKOUT", triggers: [floor, look] }, based);
    expect(ops(r)[0]).toMatchObject({ ok: false });
    expect(ops(r)[0].reason).toContain('already has H2 as "Review if below $1105 · only on the close": that is this line');
    expect((stored(r).triggers as Trigger[]).map((t) => t.id)).toEqual(["floor123", "look1234"]);
  });
});
