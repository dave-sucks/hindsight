/**
 * update-thesis-trigger-run.replay.test.ts — the trigger run's closing save
 * (Roadmap step 10), end to end: the four failed runs' first calls, as the
 * SDK hands them to its note (write_note), and the price its trigger edit
 * (edit_triggers) reads for itself.
 */
import { generateText, stepCountIs, tool } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import fixture from "@/lib/agent/__fixtures__/close-out-restated-2026-10-08.json";
import { replayTool, thesisRow, positionRow, thesisUpdateRow, type Replay, type Row } from "@/lib/replay";
import type { z } from "zod";

/** A trigger run on the fixture's stock: its thesis and the trigger that fired are code's. */
const tactical = (thesisId: string, triggerId: string, ticker: string) => ({ runMode: "INTRADAY_TACTICAL", runStock: { thesisId, triggerId, ticker } });
/** A restated close-out as the note it is now: the old call's rationale is the note. */
// A look's schema now requires its verdict (ER-237); these Oct 7–8 runs predate verdicts (the first saved one is Nov 3) and saved no note, so they are sent with UNCHANGED.
const asNote = (call: Record<string, unknown>) => ({ verdict: "UNCHANGED", ...call, note: call.rationale });
const written = (db: { store: Record<string, Row[]> }) => (db.store.thesisUpdate ?? []).filter((u) => u.type !== "TRIGGER_FIRED");

/** The trigger run's real note schema, read without a database. */
async function triggerRunSchema(): Promise<z.ZodTypeAny> {
  let schema: z.ZodTypeAny | undefined;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const { writeNoteTool } = await import("./write-note");
    schema = (writeNoteTool({ runId: "r", userId: "u", accountId: "a", runMode: "INTRADAY_TACTICAL", runStock: { thesisId: "t", triggerId: "tr", ticker: "X" } } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  return schema!;
}

/** What the SDK hands the note: the call parsed by its schema, the fields it lacks (change_status among them) stripped. */
async function asTheSdkHandsIt(call: Record<string, unknown>): Promise<Record<string, unknown>> {
  return (await triggerRunSchema()).parse(asNote(call)) as Record<string, unknown>;
}

const seedFor = (ticker: "ASML" | "NVDA" | "CEG" | "MU") => {
  const fx = fixture[ticker];
  const thesis = thesisRow({ ...(fx.thesis as Row) });
  return {
    thesis: [thesis],
    position: [positionRow({ symbol: ticker, ...fx.position })],
    thesisUpdate: [thesisUpdateRow({ id: "fire", thesisId: thesis.id, type: "TRIGGER_FIRED", triggerId: fx.call.trigger_id, runId: null, timestamp: new Date(Date.now() - 60_000), priceAtTime: fx.price })],
  };
};

describe("sent verbatim, a real call lands on the first try", () => {
  it("NVDA: its change_status WATCHING is not a field of the note, so the call lands once with the note", async () => {
    const fx = fixture.NVDA;
    // Saved before a review needed its verdict (2026-11-19): sent with UNCHANGED.
    const verbatim = { verdict: "UNCHANGED", ...asNote(fx.call as Record<string, unknown>) };
    const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
    const call = (n: number, input: unknown) => ({ content: [{ type: "tool-call", toolCallId: `c${n}`, toolName: "write_note", input: JSON.stringify(input) }], finishReason: { unified: "tool-calls", raw: undefined }, usage, warnings: [] });
    let turn = 0;
    const model = new MockLanguageModelV3({
      doGenerate: async () => {
        turn++;
        return turn === 1 ? call(1, verbatim) : { content: [{ type: "text", text: "done" }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    } as never);
    const saves: Replay[] = [];
    const out = await generateText({
      model,
      prompt: "close out",
      tools: {
        write_note: tool({
          inputSchema: (await triggerRunSchema()) as never,
          execute: async (input: Record<string, unknown>) => {
            const r = await replayTool("write-note", "writeNoteTool", { seed: seedFor("NVDA"), args: input, ctx: tactical(fx.call.thesis_id, fx.call.trigger_id, "NVDA"), quotes: { NVDA: fx.price } });
            saves.push(r);
            return r.result;
          },
        }),
      },
      stopWhen: stepCountIs(3),
    });
    expect(out.steps[0].content.filter((p) => p.type === "tool-error")).toEqual([]);
    expect(saves).toHaveLength(1);
    expect(saves[0].db.store.thesis[0]).toMatchObject({ status: "HOLDING" });
    expect(written(saves[0].db)).toEqual([expect.objectContaining({ rationale: fx.call.rationale })]);
  });
});

describe("the four failed runs' first calls, through the trigger run's note", () => {
  for (const ticker of ["ASML", "NVDA", "CEG", "MU"] as const) {
    const fx = fixture[ticker];
    it(`${ticker}: the note lands and nothing is refused`, async () => {
      const r = await replayTool("write-note", "writeNoteTool", {
        seed: seedFor(ticker),
        args: { verdict: "UNCHANGED", ...(await asTheSdkHandsIt(fx.call as Record<string, unknown>)) },
        ctx: tactical(fx.call.thesis_id, fx.call.trigger_id, ticker),
        quotes: { [ticker]: fx.price },
      });
      expect(r.crashed).toBe(false);
      expect(r.refused).toBe(false);
      const rows = written(r.db);
      expect(rows).toHaveLength(1);
      expect(rows[0].rationale).toBe(fx.call.rationale);
      expect(r.result.data?.refused_fields).toBeUndefined();
      expect(r.db.store.thesis[0]).toMatchObject({ status: "HOLDING", direction: "LONG", horizon: fx.thesis.horizon });
    });
  }
});

describe("the price the trigger run's trigger edit reads for itself", () => {
  const watch = () =>
    thesisRow({
      id: "t_w", ticker: "AAA", status: "WATCHING", direction: "LONG", entryPrice: 100, targetPrice: 140, stopLoss: 90,
      triggers: [
        { id: "buy", action: "ENTER", source: "AGENT", predicate: { watch: "price", is: "below", value: 100 }, rationale: "Buy the pullback to $100." },
        { id: "tgt", action: "REVIEW", source: "AGENT", predicate: { watch: "price", is: "above", value: 140 }, rationale: "Target $140." },
        { id: "flr", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: "below", value: 90 }, rationale: "Floor $90." },
      ],
    });
  const fire = (priceAtTime: number | null) =>
    thesisUpdateRow({ id: "fire", thesisId: "t_w", type: "TRIGGER_FIRED", triggerId: "buy", runId: null, timestamp: new Date(Date.now() - 60_000), priceAtTime });
  // A trigger run prices from the chart (review 4.2, call D): the buy moves to the 20-day high, $96 on this chart.
  const moveTheBuy = { edit: [{ id: "buy", price: "{high20}", rationale: "Reclaim of the $96 shelf." }] };
  const CHART = { price: 94, base: null, gaps: [], range: { high20: 96, low20: 88, high52w: 150, low52w: 60, pctBelow52wHigh: 37, pctAbove52wLow: 57 }, swings: { lastHigh: null, lastLow: null } };
  const chart = { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => CHART }) };

  it("no quote: the buy keeps its side as it moves to the chart's price", async () => {
    const r = await replayTool("edit-triggers", "editTriggers", { seed: { thesis: [watch()], thesisUpdate: [fire(94)] }, args: moveTheBuy, ctx: tactical("t_w", "buy", "AAA"), quotes: {}, mocks: chart });
    expect(r.result.data?.trigger_ops).toEqual([expect.objectContaining({ id: "buy", ok: true })]);
    const buy = (r.db.store.thesis[0].triggers as Array<{ id: string; predicate: { is: string; value: number } }>).find((t) => t.id === "buy");
    expect(buy?.predicate).toMatchObject({ is: "below", value: 96 });
  });

  it("no quote and no fire price: the buy still moves on its own side", async () => {
    const r = await replayTool("edit-triggers", "editTriggers", { seed: { thesis: [watch()], thesisUpdate: [fire(null)] }, args: moveTheBuy, ctx: tactical("t_w", "buy", "AAA"), quotes: {}, mocks: chart });
    expect(r.result.data?.trigger_ops).toEqual([expect.objectContaining({ id: "buy", ok: true })]);
    const buy = (r.db.store.thesis[0].triggers as Array<{ id: string; predicate: { is: string; value: number } }>).find((t) => t.id === "buy");
    expect(buy?.predicate).toMatchObject({ is: "below", value: 96 });
  });
});
