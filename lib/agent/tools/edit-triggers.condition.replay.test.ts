/**
 * An edit can change a trigger's condition (g-edit-condition, Dec 3 2026). The
 * owner asked why an agent can't add a condition, such as volume, to a buy it
 * already has; there was no reason. The edit takes a new condition in the add's
 * shape, priced by code from the chart when it names a key, and goes through
 * the save's edit op: the same id, a fresh fire, every refusal.
 *
 * PANW's chart and holding as edit-triggers.trade-now.replay.test.ts has them
 * (Nov 19): an add above its old high, $406.88, on the last swing high.
 */
import type { z } from "zod";
import { replayTool, thesisRow, positionRow, openingOrderRow, agentConfigRow, accountRow, triggerSentences, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import type { Trigger } from "@/lib/agent/triggers/types";

const PANW_CHART = {
  price: 359.42,
  base: null,
  gaps: [],
  range: { high20: 406.88, low20: 301.28, high52w: 432.33, low52w: 139.57, pctBelow52wHigh: 16.2, pctAbove52wLow: 159.6 },
  swings: { lastHigh: { price: 406.88, date: "2026-10-28" }, lastLow: { price: 312.12, date: "2026-11-05" } },
};
const THESIS = "panw_holding";
const PANW_POSITION = positionRow({ symbol: "PANW", avgCost: 357.4625, quantity: 15, initialQty: 15, environment: "LIVE" });
const TRIGGER_RUN = { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "PANW", thesisId: THESIS, triggerId: "" } };
const HELD: Trigger[] = [
  { id: "floor", action: "EXIT", source: "PRINCIPAL", fireMode: "ASK_NOW", predicate: { watch: "price", is: "below", value: 336.01 }, rationale: "Sell if below $336.01. You set this." },
  { id: "add", action: "ADD", source: "AGENT", fireMode: "ASK_NOW", predicate: { watch: "price", is: "above", value: 406.88, settings: { close: true } }, rationale: "Back through its old high." },
] as unknown as Trigger[];

async function edit(args: Record<string, unknown>) {
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const { editTriggers } = await import("./edit-triggers");
    schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", ...TRIGGER_RUN } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  return replayTool("edit-triggers", "editTriggers", {
    seed: {
      thesis: [thesisRow({ id: THESIS, ticker: "PANW", status: "HOLDING", direction: "LONG", setupId: null, analystId: REPLAY_ANALYST_ID, triggers: HELD } as Partial<Row>)],
      position: [PANW_POSITION],
      // Its opening order names the thesis: the one link from a position to its thesis.
      order: [openingOrderRow(PANW_POSITION, THESIS)],
      agentConfig: [agentConfigRow({ autoStopPct: 10 })],
      account: [accountRow()],
    },
    args: schema.parse(args) as Record<string, unknown>,
    ctx: TRIGGER_RUN,
    quotes: { PANW: 359.42 },
    mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => PANW_CHART }) },
  });
}
const stored = (r: Awaited<ReturnType<typeof edit>>) => r.db.store.thesis.find((t) => t.id === THESIS)!.triggers as Trigger[];
const ops = (r: Awaited<ReturnType<typeof edit>>) => (r.result.data?.trigger_ops ?? []) as Array<{ op: string; id: string; ok: boolean; text: string; reason?: string; saved?: string }>;

describe("an agent adds volume to the add it has, by id", () => {
  const condition = { match: "all", conditions: [{ watch: "price", is: "above", value: "{priorHigh}", settings: { close: true } }, { watch: "volume", value: 1.5 }] };

  it("the add keeps its id, code prices the key, and the reply says what it now reads", async () => {
    const r = await edit({ edit: [{ id: "add", condition, rationale: "Back through its old high on heavy volume: the buyers are back." }] });
    expect(r.crashed).toBe(false);
    const op = ops(r)[0];
    expect(op).toMatchObject({ op: "edit", id: "add", ok: true });
    const add = stored(r).find((t) => t.id === "add")!;
    expect(add.action).toBe("ADD");
    expect(add.predicate).toMatchObject({ match: "all", conditions: [{ watch: "price", is: "above", value: 406.88 }, { watch: "volume", value: 1.5 }] });
    expect(op.text).toContain("→");
    expect(op.saved).toContain("Back through its old high on heavy volume");
    expect(triggerSentences({ triggers: stored(r) } as never)).toContain("Sell if below $336.01");
  });

  it("a typed price in a run's new condition is refused: a price is a chart key or a line", async () => {
    const r = await edit({ edit: [{ id: "add", condition: { watch: "price", is: "above", value: 410 }, rationale: "x" }] });
    expect(ops(r)).toEqual([expect.objectContaining({ op: "edit", id: "add", ok: false, reason: expect.stringContaining("a run never types a price") })]);
    expect(stored(r)).toEqual(HELD);
  });
});
