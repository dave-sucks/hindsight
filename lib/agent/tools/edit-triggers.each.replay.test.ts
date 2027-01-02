/**
 * Each trigger in a call is read on its own: one that doesn't fit is refused alone, in a line, and the rest land.
 * The calls are the Writer's on SPCX and ANT, Dec 26, 2026 (runs cmy52oa4j000108l2yoe9fun2 and
 * cmy52oct7000508l2tnmilowk), their reasons replaced. Each was refused whole then, with an error of 2,300 to 7,800
 * characters: SPCX's Stop watching line fit the first time and landed on the fourth call.
 */
import type { z } from "zod";
import { replayTool, thesisRow, agentConfigRow, accountRow, triggerSentences, REPLAY_ANALYST_ID, type Row } from "@/lib/replay";
import { splitRefused } from "@/lib/agent/triggers/each";
import { turnCalls } from "@/lib/agent/yardstick/turn-calls";
import type { Trigger } from "@/lib/agent/triggers/types";

const CHART = {
  price: 153.2,
  gaps: [],
  range: { high20: 161.87, low20: 126.88, high52w: 161.87, low52w: 126.88, pctBelow52wHigh: 5.4, pctAbove52wLow: 20.7 },
  swings: { lastHigh: { price: 161.87, date: "2026-12-21" }, lastLow: { price: 126.88, date: "2026-12-07" } },
};
const ctxFor = (ticker: string) => ({ runMode: "THESIS_WRITER", analystId: REPLAY_ANALYST_ID, runStock: { ticker, thesisId: "w", triggerId: "" } });

async function schemaOf(ctx: object): Promise<z.ZodTypeAny> {
  let schema!: z.ZodTypeAny;
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    const { editTriggers } = await import("./edit-triggers");
    schema = (editTriggers({ runId: "r", userId: "u", accountId: "a", ...ctx } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;
  });
  return schema;
}

async function call(ticker: string, triggers: unknown[], args: Record<string, unknown>) {
  const ctx = ctxFor(ticker);
  const r = await replayTool("edit-triggers", "editTriggers", {
    seed: {
      thesis: [thesisRow({ id: "w", ticker, status: "WATCHING", direction: "LONG", setupId: null, analystId: REPLAY_ANALYST_ID, triggers } as Partial<Row>)],
      agentConfig: [agentConfigRow()],
      account: [accountRow()],
    },
    args: (await schemaOf(ctx)).parse(args) as Record<string, unknown>,
    ctx,
    quotes: { [ticker]: CHART.price },
    mocks: { "@/lib/proposals/fill-chart": () => ({ loadFillChart: async () => CHART }) },
  });
  return { r, ops: (r.result.data?.trigger_ops ?? []) as Array<{ op: string; id: string; ok: boolean; text: string; reason?: string }>, says: triggerSentences(r.db.store.thesis[0]) };
}

const STOP = { action: "STOP_WATCHING", condition: { watch: "price", is: "below", value: "swingLow", settings: { close: true } }, reason: "The recovery failed." };
const review = (condition: object) => ({ action: "REVIEW", condition, fire_mode: "NEXT_MORNING", reason: "The pullback we wait for." });
const DAD5: Trigger = { id: "dad5", action: "ENTER", source: "AGENT", fireMode: "ASK_NOW", predicate: { watch: "volume", value: 1.5 }, rationale: "Volume." } as unknown as Trigger;

describe("SPCX: a Stop watching line that fits lands beside a Review that doesn't", () => {
  it.each([
    ["a typed price", { watch: "price", is: "below", value: 135, settings: { close: true } }, "a run never types a price"],
    ["15% below the 52-week high", { watch: "move", is: "below", value: 15, variable: "high52", settings: { at: "price", close: true } }, 'takes only `is: "near"`'],
    ["a price near the 50-day", { watch: "price", is: "near", value: "sma50" }, "For price, `is` is wrong"],
  ])("%s", async (_what, condition, why) => {
    const { r, ops, says } = await call("SPCX", [], { add: [STOP, review(condition)] });
    expect(says).toEqual(["Stop watching if below $126.88 · only on the close"]);
    expect(ops.map((o) => o.ok)).toEqual([false, true]);
    expect(ops[0]).toMatchObject({ op: "add", text: 'Added: Review ("The pullback we wait for.")', reason: expect.stringContaining(why) });
    // The agent reads it in the reply: one line, not the SDK's dump of every form a trigger can take.
    expect(String(r.result.summary)).toContain(`Refused: ${ops[0].text} — ${ops[0].reason}`);
    expect(ops[0].reason!.length).toBeLessThan(700);
    expect(ops[0].reason).not.toContain("playbook_trigger");
  });
});

describe("ANT: two of a call's adds don't fit, the third and the removal land", () => {
  it("the look near the 20-day goes on and the volume-only buy comes off", async () => {
    const { ops, says } = await call("ANT", [DAD5], {
      add: [
        review({ watch: "move", is: "near", value: 5, variable: "sma20" }),
        { ...STOP, condition: { watch: "move", is: "below", value: 20, variable: "high20", settings: { at: "peak" } } },
        { action: "ENTER", condition: { match: "all", conditions: [{ watch: "move", is: "above", value: 5, variable: "sma20" }, { watch: "volume", value: 1.5 }] }, reason: "The bounce." },
      ],
      remove: [{ id: "dad5", reason: "Volume alone says nothing." }],
    });
    expect(says).toEqual(["Review if within 5% of the 20-day average"]);
    expect(ops.filter((o) => !o.ok).map((o) => o.text)).toEqual(['Added: Stop watching ("The recovery failed.")', 'Added: Buy ("The bounce.")']);
  });

  it("three typed prices: nothing goes on, and the reply says so with each one's fix", async () => {
    const price = (value: number) => review({ watch: "price", is: "below", value });
    const { r, ops, says } = await call("ANT", [DAD5], { add: [price(146.5), price(140), price(135.12)] });
    expect(says).toEqual(["Buy if on 1.5× normal volume or more"]);
    expect(ops.map((o) => [o.ok, o.reason?.includes("a run never types a price")])).toEqual([[false, true], [false, true], [false, true]]);
    expect(r.refused).toBe(true);
    expect(String(r.result.summary)).toMatch(/^No trigger change: /);
  });
});

describe("what can't be read at all still names the item", () => {
  const split = async (args: object, ctx: object = ctxFor("SPCX")) => splitRefused((await schemaOf(ctx)).parse(args) as never);

  it("an add that is no object, an unknown action, a playbook reference that isn't text", async () => {
    const { refused } = await split({ add: ["W1", { action: "HOLD", condition: { watch: "gap", value: 4 }, reason: "x" }, { playbook_trigger: 3 }] });
    expect(refused.map((o) => o.text)).toEqual(["Added: a trigger", 'Added: a trigger ("x")', "Added: a trigger"]);
    expect(refused[1].reason).toMatch(/^action: /);
  });

  it("an edit and a removal by their ids", async () => {
    const { refused } = await split({ edit: [{ id: "a1", value: "sma50", reason: "r" }, { reason: "r" }], remove: [{ id: "a2" }] });
    expect(refused.map((o) => [o.op, o.id, o.text])).toEqual([["edit", "a1", "Edit trigger a1"], ["edit", "", "Edit trigger with no id"], ["remove", "a2", "Remove trigger a2"]]);
  });

  it("the owner's chat the same way", async () => {
    const { add, refused } = await split({ thesis_id: "w", add: [review({ watch: "price", is: "below", value: 135 }), review({ watch: "move", is: "below", value: 8 })] }, { runMode: "PRINCIPAL_CHAT" });
    expect(add).toHaveLength(1);
    expect(refused).toHaveLength(1);
  });

  it("a `refused` copied from an earlier call doesn't refuse this one", async () => {
    const { edit, refused } = await split({ edit: [{ id: "a1", value: "{swingLow}", reason: "r", refused: "condition: …" }] });
    expect(edit).toHaveLength(1);
    expect(refused).toEqual([]);
  });
});

it("a scored run counts a trigger refused inside a call as it counted the call", async () => {
  const input = (await schemaOf(ctxFor("SPCX"))).parse({ add: [STOP, review({ watch: "price", is: "below", value: 135 })] });
  const { calls, invalid } = turnCalls([{ toolName: "edit_triggers", input }, { toolName: "write_note", input: { note: "n" } }, { toolName: "add", input: {}, invalid: true, error: new Error("no ticker") }]);
  expect(calls.map((c) => c.toolName)).toEqual(["edit_triggers", "write_note"]);
  expect((calls[0].input as { add: unknown[] }).add).toHaveLength(1);
  expect(invalid.map((i) => i.tool)).toEqual(["edit_triggers", "add"]);
});
