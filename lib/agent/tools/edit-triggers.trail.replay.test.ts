/**
 * A trail off the high, through edit_triggers as a trigger run sends it (expert review F3, g-trail-refused).
 * NVDA, Sep 16 2026: the owner declined the 8% trail's sale and asked for the triggers to be adjusted; the run
 * added a 10% trail off the high since we bought and took the 8% and 12% ones off. That call fits the tool; the
 * save keeps the 8% trail, since a wider trail is a lower floor and only the owner lowers one (the owner's setting,
 * ops.ts). In the scored case a second call in the same turn failed the tool's own check with the % move's whole
 * description and nothing about what was wrong in it. "peak" names two things there: the line a trail falls from
 * (`variable`) and when a gain is read (`settings.at`). The refusal now says which field it was and the fix.
 */
import type { z } from "zod";
import { replayTool, thesisRow, positionRow, openingOrderRow, agentConfigRow, accountRow, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import type { Trigger } from "@/lib/agent/triggers/types";
import { splitRefused } from "@/lib/agent/triggers/each";

const THESIS = "nvda_holding";
const NVDA_POSITION = positionRow({ symbol: "NVDA", avgCost: 214.1, quantity: 20, initialQty: 20, environment: "LIVE" });
const TRIGGER_RUN = { runMode: "INTRADAY_TACTICAL", analystId: REPLAY_ANALYST_ID, runStock: { ticker: "NVDA", thesisId: THESIS, triggerId: "e9a27456" } };
const HELD: Trigger[] = [
  { id: "e9a27456", action: "EXIT", source: "AGENT", fireMode: "ASK_NOW", predicate: { watch: "move", is: "below", value: 8, variable: "peak" }, rationale: "Give back 8% from the high." },
  { id: "f5521234", action: "EXIT", source: "AGENT", fireMode: "ASK_NOW", predicate: { watch: "move", is: "below", value: 12, variable: "peak" }, rationale: "Give back 12% from the high." },
  { id: "floor", action: "EXIT", source: "AGENT", fireMode: "ASK_NOW", predicate: { watch: "price", is: "below", value: 200.15 }, rationale: "The report-day low." },
] as unknown as Trigger[];

async function schemaOf(): Promise<z.ZodTypeAny> {
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const { editTriggers } = await import("./edit-triggers");
    schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", ...TRIGGER_RUN } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  return schema;
}

async function run(args: Record<string, unknown>) {
  const schema = await schemaOf();
  return replayTool("edit-triggers", "editTriggers", {
    seed: {
      thesis: [thesisRow({ id: THESIS, ticker: "NVDA", status: "HOLDING", direction: "LONG", setupId: null, analystId: REPLAY_ANALYST_ID, triggers: HELD } as Partial<Row>)],
      position: [NVDA_POSITION],
      // Its opening order names the thesis: the one link from a position to its thesis.
      order: [openingOrderRow(NVDA_POSITION, THESIS)],
      agentConfig: [agentConfigRow({})],
      account: [accountRow()],
    },
    args: schema.parse(args) as Record<string, unknown>,
    ctx: TRIGGER_RUN,
    quotes: { NVDA: 212.21 },
  });
}

const TRAIL = { watch: "move", is: "below", value: 10, variable: "peak" };

describe("a trail off the high, as the NVDA run sent it", () => {
  it("the call fits; the 12% trail comes off, the 8% stays because a wider trail is a lower floor, the owner's to set, and the 10% stacks beside it (Dec 9)", async () => {
    const r = await run({
      add: [{ action: "EXIT", predicate: TRAIL, rationale: "Revisit an exit only if it gives back 10% from the high since we bought.", fireMode: "ASK_NOW" }],
      remove: [{ id: "e9a2", reason: "The owner declined the 8% sale and asked for the triggers to be adjusted." }, { id: "f552", reason: "Replaced by the one revised trail." }],
    });
    expect(r.crashed).toBe(false);
    const triggers = r.db.store.thesis.find((t) => t.id === THESIS)!.triggers as Trigger[];
    expect(triggers.map((t) => t.id).filter((id) => id !== "e9a27456" && id !== "floor")).toHaveLength(1);
    expect(triggers.map((t) => (t.predicate as { value?: number }).value).sort((x, y) => (x ?? 0) - (y ?? 0))).toEqual([8, 10, 200.15]);
    expect(String(r.result.summary)).toContain("only the owner lowers a floor on a stock we own");
  });

  it("an edit of the 8% trail to 10% by its condition fits the tool; the save refuses it and says why", async () => {
    const r = await run({ edit: [{ id: "e9a2", condition: TRAIL, reason: "The owner asked for room: 10% off the high." }] });
    expect(r.crashed).toBe(false);
    const t = (r.db.store.thesis.find((x) => x.id === THESIS)!.triggers as Trigger[]).find((x) => x.id === "e9a27456")!;
    expect(t.predicate).toMatchObject({ ...TRAIL, value: 8 });
    expect(String(r.result.summary)).toMatch(/Refused: Sell if down 8% from the high since we bought → Sell if down 10% from the high since we bought — /);
  });
});

describe("a % move that doesn't fit says which field and the fix, on an edit and an add alike", () => {
  const refusal = async (condition: Record<string, unknown>) => {
    const schema = await schemaOf();
    const out: string[] = [];
    for (const args of [{ edit: [{ id: "e9a2", condition, reason: "r" }] }, { add: [{ action: "EXIT", condition, reason: "r" }] }]) {
      const { refused } = splitRefused(schema.parse(args) as never);
      expect(refused).toHaveLength(1);
      out.push(refused[0].reason!);
    }
    return out;
  };

  it("'the high since we bought' sent as settings.at", async () => {
    for (const m of await refusal({ ...TRAIL, settings: { at: "peak" } })) {
      expect(m).toMatch(/^(condition: )?`settings\.at: "peak"` reads our best gain since the buy/);
      expect(m).toContain('a fall from the high since we bought is `variable: "peak"` with `is: "below"` and no `settings.at`');
    }
  });

  it("up from the high since we bought", async () => {
    for (const m of await refusal({ ...TRAIL, is: "above" })) expect(m).toMatch(/From the high since we bought \(`variable: "peak"`\) a move is only down: `is: "below"`, not `is: "above"`/);
  });

  it("within, from what we paid", async () => {
    for (const m of await refusal({ ...TRAIL, is: "near", variable: "entry" })) expect(m).toMatch(/`is: "near"` is within an average or the 52-week high; from `variable: "entry"`/);
  });

  // Fable's read of #1330: two likely wrong shapes, and each fix saves as written.
  it("'the high since we bought' sent as settings.at with no variable gets the field sentence first, not 'variable is missing'", async () => {
    for (const m of await refusal({ watch: "move", is: "below", value: 10, settings: { at: "peak" } })) {
      expect(m).toMatch(/`settings\.at: "peak"` reads our best gain since the buy/);
      expect(m).not.toMatch(/is missing/);
    }
  });

  it.each(["sma20", "sma50", "sma150", "sma200", "high52"])("down or up from %s says those lines take only near, and names the trail", async (line) => {
    for (const is of ["below", "above"]) {
      for (const m of await refusal({ watch: "move", is, value: 10, variable: line })) {
        expect(m).toMatch(/^(condition: )?An average or the 52-week high takes only `is: "near"` \(within that % of it\); a fall from the high since we bought is `variable: "peak"` with `is: "below"`\./);
      }
    }
  });

  it.each(["high20", "low20", "street_avg"])("within %s names only what within takes, never above or below from it", async (line) => {
    for (const m of await refusal({ watch: "move", is: "near", value: 3, variable: line })) {
      expect(m).toMatch(/`is: "near"` is within an average \(sma20, sma50, sma150, sma200\) or the 52-week high \(high52\)\./);
      expect(m).not.toMatch(/a move is `is: "above"`/);
    }
  });

  it("within an average with no number says the number is missing, not that the line is wrong", async () => {
    for (const m of await refusal({ watch: "move", is: "near", variable: "sma50" })) expect(m).not.toMatch(/`is: "near"` is within/);
  });

  it("the high since we bought with no direction never says 'undefined'", async () => {
    for (const m of await refusal({ watch: "move", value: 10, variable: "peak" })) expect(m).not.toMatch(/undefined/);
  });

  it.each([
    ["a trail off the high", { watch: "move", is: "below", value: 10, variable: "peak" }],
    ["within the 50-day average", { watch: "move", is: "near", value: 3, variable: "sma50" }],
    ["up from yesterday's close", { watch: "move", is: "above", value: 5, variable: "prev_close" }],
    ["our best gain since the buy", { watch: "move", is: "above", value: 20, variable: "entry", settings: { at: "peak" } }],
  ])("each fix a refusal names saves as written: %s", async (_name, condition) => {
    const r = await run({ add: [{ action: "TRIM", condition, reason: "r", fireMode: "ASK_NOW" }] });
    expect(r.crashed).toBe(false);
    const triggers = r.db.store.thesis.find((t) => t.id === THESIS)!.triggers as Trigger[];
    expect(triggers.find((t) => t.action === "TRIM")?.predicate ?? String(r.result.summary)).toEqual(condition);
  });

  it("our best gain since the buy, read as written, is no refusal", async () => {
    const schema = await schemaOf();
    expect(schema.safeParse({ add: [{ action: "TRIM", condition: { watch: "move", is: "above", value: 20, variable: "entry", settings: { at: "peak" } }, reason: "r" }] }).success).toBe(true);
  });
});

describe("the owner's form keeps its own words (F3)", () => {
  it("a % move that doesn't fit shows the measure's plain sentence, no field names", () => {
    const { conditionProblem } = jest.requireActual("@/lib/agent/triggers/condition") as typeof import("@/lib/agent/triggers/condition");
    const p = conditionProblem({ watch: "move", is: "below", value: 10, variable: "prev_close", settings: { at: "peak" } } as never, { level: "THESIS", held: true } as never);
    expect(p).toMatch(/^A % move is within an average/);
    expect(p).not.toMatch(/`/);
  });

  it("down from yesterday's close isn't offered 'At the high since we bought'; up from what we paid is", () => {
    const { settingOptions, settingDefs } = jest.requireActual("@/lib/agent/triggers/condition") as typeof import("@/lib/agent/triggers/condition");
    const down = { watch: "move", is: "below", value: 10, variable: "prev_close" } as never;
    const at = settingDefs(down).find((s) => s.key === "at")!;
    expect(settingOptions(down, at).map((o) => o.value)).toEqual(["price"]);
    const up = { watch: "move", is: "above", value: 20, variable: "entry" } as never;
    expect(settingOptions(up, at).map((o) => o.value)).toEqual(["price", "peak"]);
  });
});
