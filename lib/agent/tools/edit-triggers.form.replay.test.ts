/**
 * The one condition form (expert review F2-1) and the shared field names (F2-2), through the whole tool: what a
 * trigger run sends, parsed by edit_triggers' own schema, saved by the real save. Every measure an agent's trigger
 * can use is writable in the form; a wrong one comes back naming the fix; an old field name still reads.
 *
 * PANW's chart as edit-triggers.condition.replay.test.ts has it, on a stock we watch.
 */
import type { z } from "zod";
import { replayTool, thesisRow, agentConfigRow, accountRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import { STOCK_MEASURES } from "@/lib/agent/triggers/condition/catalog";
import type { Trigger } from "@/lib/agent/triggers/types";

const PANW_CHART = {
  price: 359.42,
  base: null,
  gaps: [],
  range: { high20: 406.88, low20: 301.28, high52w: 432.33, low52w: 139.57, pctBelow52wHigh: 16.2, pctAbove52wLow: 159.6 },
  swings: { lastHigh: { price: 406.88, date: "2026-10-28" }, lastLow: { price: 312.12, date: "2026-11-05" } },
};
const THESIS = "panw_watch";
const TRIGGER_RUN = { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "PANW", thesisId: THESIS, triggerId: "" } };
const BUY: Trigger = { id: "buy1", action: "ENTER", source: "AGENT", fireMode: "ASK_NOW", predicate: { watch: "price", is: "below", value: 330 }, rationale: "Back to the base." } as unknown as Trigger;

async function schemaOf(): Promise<z.ZodTypeAny> {
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const { editTriggers } = await import("./edit-triggers");
    schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", ...TRIGGER_RUN } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  return schema;
}

async function call(args: Record<string, unknown>) {
  const parsed = (await schemaOf()).safeParse(args);
  if (!parsed.success) return { refused: parsed.error.issues.map((i) => i.message).join(" "), r: null };
  const r = await replayTool("edit-triggers", "editTriggers", {
    seed: {
      thesis: [thesisRow({ id: THESIS, ticker: "PANW", status: "WATCHING", direction: "LONG", setupId: null, analystId: REPLAY_ANALYST_ID, triggers: [BUY] } as Partial<Row>)],
      agentConfig: [agentConfigRow({ autoStopPct: 10 })],
      account: [accountRow()],
    },
    args: parsed.data as Record<string, unknown>,
    ctx: TRIGGER_RUN,
    quotes: { PANW: 359.42 },
    mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => PANW_CHART }) },
  });
  return { refused: null, r };
}
const stored = (r: NonNullable<Awaited<ReturnType<typeof call>>["r"]>) => r.db.store.thesis.find((t) => t.id === THESIS)!.triggers as Trigger[];
const ops = (r: NonNullable<Awaited<ReturnType<typeof call>>["r"]>) => (r.result.data?.trigger_ops ?? []) as Array<{ op: string; id: string; ok: boolean; reason?: string }>;

/** One valid condition per measure, as a model fills the form, and what the save stores. */
const EACH: Record<string, { sent: object; saved: object }> = {
  price: { sent: { watch: "price", is: "above", value: "{high20}", settings: { close: true } }, saved: { watch: "price", is: "above", value: 406.88, settings: { close: true } } },
  move: { sent: { watch: "move", is: "near", value: 2, variable: "sma50" }, saved: { watch: "move", is: "near", value: 2, variable: "sma50" } },
  volume: { sent: { watch: "volume", value: 2 }, saved: { watch: "volume", value: 2 } },
  strength: { sent: { watch: "strength", value: 5, settings: { window: "3M" } }, saved: { watch: "strength", value: 5, settings: { window: "3M" } } },
  gap: { sent: { watch: "gap", value: 4 }, saved: { watch: "gap", value: 4 } },
  trend: { sent: { watch: "trend", is: "above", value: "sma50" }, saved: { watch: "trend", is: "above", variable: "sma50" } },
  higher_low: { sent: { watch: "higher_low", value: 3 }, saved: { watch: "higher_low", value: 3 } },
  fund: { sent: { watch: "fund", is: "above", value: "sma50" }, saved: { watch: "fund", is: "above", variable: "sma50" } },
  group_move: { sent: { watch: "group_move", is: "below", value: 4 }, saved: { watch: "group_move", is: "below", value: 4 } },
  report: { sent: { watch: "report", is: "before", value: 3 }, saved: { watch: "report", is: "before", value: 3 } },
  filing: { sent: { watch: "filing", value: "item 5.02" }, saved: { watch: "filing", variable: "item:5.02" } },
  insiders: { sent: { watch: "insiders", value: 2, settings: { days: 90 } }, saved: { watch: "insiders", value: 2, settings: { days: 90 } } },
  note: { sent: { watch: "note" }, saved: { watch: "note" } },
  repeat: { sent: { watch: "repeat", value: 30 }, saved: { watch: "repeat", value: 30 } },
  from_date: { sent: { watch: "from_date", is: "on", settings: { date: "2027-03-01" } }, saved: { watch: "from_date", is: "on", settings: { date: "2027-03-01" } } },
};

describe("every measure is writable in the one form", () => {
  it("covers each measure a stock's trigger can use", () => {
    expect(Object.keys(EACH).sort()).toEqual(STOCK_MEASURES.map((m) => m.id).sort());
  });

  for (const [watch, { sent, saved }] of Object.entries(EACH)) {
    it(`${watch}: sent as the form, saved as the trigger it says`, async () => {
      const { refused, r } = await call({ add: [{ condition: sent, action: "REVIEW", reason: `A look on ${watch}.` }] });
      expect(refused).toBeNull();
      expect(r!.crashed).toBe(false);
      expect(ops(r!)).toEqual([expect.objectContaining({ op: "add", ok: true })]);
      const added = stored(r!).find((t) => t.id !== "buy1")!;
      expect({ watch, predicate: added.predicate, rationale: added.rationale, action: added.action }).toEqual({ watch, predicate: saved, rationale: `A look on ${watch}.`, action: "REVIEW" });
    });
  }
});

describe("a wrong condition comes back naming the fix", () => {
  it("a missing unit: a move with no line it is measured from", async () => {
    const { refused } = await call({ add: [{ condition: { watch: "move", is: "below", value: 8 }, action: "REVIEW", reason: "Down 8%." }] });
    expect(refused).toContain("For move, `variable` is missing");
    expect(refused).toContain('"prev_close"');
  });

  it("a value on a measure that takes none", async () => {
    const { refused } = await call({ add: [{ condition: { watch: "note", value: 3 }, action: "REVIEW", reason: "A high note." }] });
    expect(refused).toContain("note takes no `value`; leave it out. It takes: the Market Reviewer's high-impact news note on the stock; nothing more.");
  });

  it("an unknown chart key, with the keys there are, and nothing saved", async () => {
    const { refused, r } = await call({ add: [{ condition: { watch: "price", is: "above", value: "{fooHigh}" }, action: "ENTER", reason: "Through the high." }] });
    expect(refused).toBeNull();
    const [op] = ops(r!);
    expect(op.ok).toBe(false);
    expect(op.reason).toContain("{fooHigh} isn't a key. The keys are {pivot}");
    expect(stored(r!).map((t) => t.id)).toEqual(["buy1"]);
  });
});

describe("adding and changing share their names, and the old names still read", () => {
  it("an add sent with the old names saves as the new", async () => {
    const { refused, r } = await call({ add: [{ predicate: { watch: "gap", value: 4 }, action: "REVIEW", fireMode: "NEXT_MORNING", rationale: "A gap up: read why." }] });
    expect(refused).toBeNull();
    const added = stored(r!).find((t) => t.id !== "buy1")!;
    expect(added).toMatchObject({ predicate: { watch: "gap", value: 4 }, fireMode: "NEXT_MORNING", rationale: "A gap up: read why." });
  });

  it("an edit's new price is a chart key in value, with its reason", async () => {
    const { refused, r } = await call({ edit: [{ id: "buy1", value: "{swingLow}", reason: "The last swing low is the base now." }] });
    expect(refused).toBeNull();
    expect(ops(r!)).toEqual([expect.objectContaining({ op: "edit", ok: true })]);
    expect(stored(r!).find((t) => t.id === "buy1")).toMatchObject({ predicate: { watch: "price", is: "below", value: 312.12 }, rationale: "The last swing low is the base now." });
  });

  it("an edit sent with the old names (price, rationale, fireMode) reads the same", async () => {
    const { refused, r } = await call({ edit: [{ id: "buy1", price: "{swingLow}", rationale: "The last swing low is the base now.", fireMode: "ASK_NOW" }] });
    expect(refused).toBeNull();
    expect(stored(r!).find((t) => t.id === "buy1")).toMatchObject({ predicate: { value: 312.12 }, rationale: "The last swing low is the base now." });
  });

  it("a typed price on a price trigger comes back with the fix", async () => {
    const { r } = await call({ edit: [{ id: "buy1", value: 320, reason: "Lower." }] });
    const [op] = ops(r!);
    expect(op.ok).toBe(false);
    expect(op.reason).toContain("A price is a chart key: send it in `value`");
  });

  // The second read of #1319: the old `price: 320` changed nothing and said "wording updated".
  it("the old `price` with a typed number is read as a price, and refused with the same fix", async () => {
    const { r } = await call({ edit: [{ id: "buy1", price: 320, reason: "Lower." }] });
    const [op] = ops(r!);
    expect(op.ok).toBe(false);
    expect(op.reason).toContain("A price is a chart key: send it in `value`");
    expect(stored(r!).find((t) => t.id === "buy1")!.rationale).not.toBe("Lower.");
  });

  it("an edit's value that is neither a number nor a chart key says to send a new condition", async () => {
    const { refused } = await call({ edit: [{ id: "buy1", value: "sma50", reason: "The 50-day." }] });
    expect(refused).toContain('`value` takes a new number or a chart key ({swingLow}); "sma50" is neither. To put the trigger on a line (sma50), send a new `condition`.');
  });

  it("a harmless above on volume, beside a good add, lands both", async () => {
    const { refused, r } = await call({
      add: [
        { condition: { watch: "volume", is: "above", value: 2 }, action: "REVIEW", reason: "Heavy volume." },
        { condition: { watch: "gap", value: 4 }, action: "REVIEW", reason: "A gap up." },
      ],
    });
    expect(refused).toBeNull();
    expect(ops(r!).map((o) => o.ok)).toEqual([true, true]);
    expect(stored(r!).map((t) => t.predicate)).toEqual(expect.arrayContaining([{ watch: "volume", value: 2 }, { watch: "gap", value: 4 }]));
  });
});
