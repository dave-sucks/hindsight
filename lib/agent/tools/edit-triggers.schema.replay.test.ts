/**
 * edit_triggers' schema as each caller is sent it (docs/plans/TOOLS.md PR 5): unions are `anyOf` only, so OpenAI's
 * strict mode can read it, and a call the model made before the schema was cut parses to the same ops after.
 *
 * A wrapper around a named part (`.optional()` on the On fire choice, the transform on the condition) rendered as
 * `allOf: [{ $ref }]`, which strict mode refuses ("'allOf' is not permitted", checked on OpenAI's token-count
 * endpoint, Dec 10 2026). The calls below are production calls from Dec 1–9, 2026, each by the run that made it, with
 * their ids and reasons replaced; their levels and tickers are as sent. All 66 calls of those days parsed to the
 * same ops under the old and the new schema (58 saved, 8 refused with the same words).
 */
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { zodSchema } from "ai";
import type { z } from "zod";
import { editTriggers } from "./edit-triggers";
import { splitRefused } from "@/lib/agent/triggers/each";

const stock = { runStock: { ticker: "X", thesisId: "t", triggerId: "" } };
const CALLERS: Record<string, object> = {
  "the morning run": { runMode: "MORNING_PLAN" },
  "a trigger run": { runMode: "INTRADAY_TACTICAL", ...stock },
  "After the buy": { runMode: "AFTER_BUY", ...stock },
  "the Writer": { runMode: "THESIS_WRITER", ...stock },
  "the chat": { runMode: "PRINCIPAL_CHAT" },
};
const schemaFor = (ctx: object) => (editTriggers({ runId: "r", userId: "u", accountId: "a", ...ctx } as never) as unknown as { inputSchema: z.ZodTypeAny }).inputSchema;

/** Every place in a JSON schema strict mode can't read: a composition other than anyOf, a $ref with a sibling, an open object. */
function strictProblems(s: unknown, path = "$"): string[] {
  if (!s || typeof s !== "object") return [];
  if (Array.isArray(s)) return s.flatMap((x, i) => strictProblems(x, `${path}[${i}]`));
  const o = s as Record<string, unknown>;
  const own = [
    ...["allOf", "oneOf", "not"].filter((k) => k in o).map((k) => `${path}: ${k}`),
    ...(typeof o.$ref === "string" && Object.keys(o).length > 1 ? [`${path}: $ref beside ${Object.keys(o).filter((k) => k !== "$ref").join(", ")}`] : []),
    ...(o.type === "object" && o.additionalProperties !== false ? [`${path}: an open object`] : []),
  ];
  return [...own, ...Object.entries(o).flatMap(([k, v]) => strictProblems(v, `${path}.${k}`))];
}

describe("edit_triggers' schema, as each caller is sent it", () => {
  it.each(Object.entries(CALLERS))("%s: anyOf only, every $ref alone, every object closed", (_who, ctx) => {
    const json = zodSchema(schemaFor(ctx) as never).jsonSchema;
    expect(strictProblems(json)).toEqual([]);
    expect(JSON.stringify(json)).toContain('"anyOf"');
  });

  it("defines the condition, the group, the action and who acts once each", () => {
    const json = JSON.stringify(zodSchema(schemaFor(CALLERS["a trigger run"]) as never).jsonSchema);
    for (const name of ["Condition", "AllOf", "Action", "FireMode"]) expect(json.split(`"${name}":{`).length - 1).toBe(1);
  });
});

describe("production calls of Dec 1–9 parse to the ops they made", () => {
  const parse = (who: string, input: unknown) => schemaFor(CALLERS[who]).parse(input);
  const refused = (who: string, input: unknown) => splitRefused(parse(who, input) as never).refused;

  it("a trigger run's price moved to a line's key, sent under the old names", () => {
    expect(parse("a trigger run", { edit: [{ id: "a1", rationale: "Only on a pullback to the rising support.", price: "{sma50}" }] })).toEqual({
      edit: [{ id: "a1", price: "{sma50}", rationale: "Only on a pullback to the rising support." }],
    });
  });

  it("a trigger run's playbook lines by their references", () => {
    expect(parse("a trigger run", { add: [{ playbook_trigger: "W3", rationale: "The confirmation the watch is missing." }, { playbook_trigger: "W4" }] })).toEqual({
      add: [{ playbook_trigger: "W3", rationale: "The confirmation the watch is missing." }, { playbook_trigger: "W4" }],
    });
  });

  it("the Writer's buy on two conditions that must all hold, in the new names", () => {
    const input = {
      add: [{
        action: "ENTER",
        condition: { match: "all", conditions: [{ watch: "move", is: "near", value: 2, variable: "sma50" }, { watch: "trend", is: "above", value: "sma50" }] },
        fire_mode: "ASK_NOW",
        reason: "A pullback to the rising 50-day.",
      }],
    };
    expect(parse("the Writer", input)).toEqual({
      add: [{
        action: "ENTER",
        predicate: { match: "all", conditions: [{ watch: "move", is: "near", value: 2, variable: "sma50" }, { watch: "trend", is: "above", variable: "sma50" }] },
        rationale: "A pullback to the rising 50-day.",
        fireMode: "ASK_NOW",
      }],
    });
  });

  it("the Writer's end of a watch on a close under a chart key", () => {
    expect(parse("the Writer", { add: [{ action: "STOP_WATCHING", predicate: { watch: "price", is: "below", settings: { close: true }, value: "{swingLow}" }, rationale: "The base breaks." }] })).toEqual({
      add: [{ action: "STOP_WATCHING", predicate: { watch: "price", is: "below", value: "{swingLow}", settings: { close: true } }, rationale: "The base breaks." }],
    });
  });

  it("the morning run's floor by id, moved to a key with its action, and the playbook alone", () => {
    expect(parse("the morning run", { thesis_id: "t1", edit: [{ id: "f1a6", condition: { watch: "price", is: "below", value: "{gapDayLow}" }, action: "EXIT", rationale: "Under the gap day's low." }] })).toEqual({
      thesis_id: "t1",
      edit: [{ id: "f1a6", condition: { watch: "price", is: "below", value: "{gapDayLow}" }, action: "EXIT", rationale: "Under the gap day's low." }],
    });
    expect(parse("the morning run", { thesis_id: "t2", setup_id: "BASE_BREAKOUT" })).toEqual({ thesis_id: "t2", setup_id: "BASE_BREAKOUT" });
  });

  it("the chat's end of a watch at the owner's typed price", () => {
    expect(parse("the chat", { thesis_id: "t3", add: [{ predicate: { watch: "price", is: "below", settings: { close: true }, value: 575 }, action: "STOP_WATCHING", rationale: "New lows, not a repair." }] })).toEqual({
      thesis_id: "t3",
      add: [{ predicate: { watch: "price", is: "below", value: 575, settings: { close: true } }, action: "STOP_WATCHING", rationale: "New lows, not a repair." }],
    });
  });

  // The three calls of Dec 16-21 refused for a key's name without its braces, their reasons replaced.
  it("a chart key's name without its braces is the key: the morning run's add, the Writer's add and edits", () => {
    expect(parse("the morning run", { thesis_id: "t5", add: [{ condition: { match: "all", conditions: [{ watch: "price", is: "above", value: "reportDayMid" }, { watch: "volume", value: 1.5 }] }, action: "ENTER", reason: "Over the report day's middle on volume." }] })).toEqual({
      thesis_id: "t5",
      add: [{ predicate: { match: "all", conditions: [{ watch: "price", is: "above", value: "{reportDayMid}" }, { watch: "volume", value: 1.5 }] }, action: "ENTER", rationale: "Over the report day's middle on volume." }],
    });
    expect(parse("the Writer", { edit: [{ id: "cd54", condition: { watch: "price", is: "below", settings: { close: true }, value: "baseLow" }, reason: "The base breaks." }] })).toEqual({
      edit: [{ id: "cd54", condition: { watch: "price", is: "below", value: "{baseLow}", settings: { close: true } }, rationale: "The base breaks." }],
    });
    expect(parse("the Writer", { add: [{ action: "REVIEW", condition: { watch: "price", is: "below", settings: { close: false }, value: "higherLow" }, reason: "Under the higher low." }], edit: [{ id: "a1", value: "swingLow", reason: "Under the swing low." }] })).toEqual({
      add: [{ action: "REVIEW", predicate: { watch: "price", is: "below", value: "{higherLow}", settings: { close: false } }, rationale: "Under the higher low." }],
      edit: [{ id: "a1", price: "{swingLow}", rationale: "Under the swing low." }],
    });
  });

  it("a name that is also a line stays the line, and a name that is neither is refused", () => {
    const add = (value: string) => ({ thesis_id: "t6", add: [{ condition: { watch: "price", is: "above", value }, action: "REVIEW", reason: "A new high." }] });
    expect(parse("the morning run", add("high20"))).toEqual({ thesis_id: "t6", add: [{ predicate: { watch: "price", is: "above", variable: "high20" }, action: "REVIEW", rationale: "A new high." }] });
    // The 52-week low is a key and no line a price reads, so its bare name can only be the key.
    expect(parse("the morning run", add("low52"))).toEqual({ thesis_id: "t6", add: [{ predicate: { watch: "price", is: "above", value: "{low52}" }, action: "REVIEW", rationale: "A new high." }] });
    for (const value of ["price", "gapHigh"]) expect(refused("the morning run", add(value))).toHaveLength(1);
    expect(refused("the morning run", { thesis_id: "t6", edit: [{ id: "a1", value: "high20", reason: "A new high." }] })).toHaveLength(1);
  });

  it("an agent run's typed price is refused as before, naming the fix", () => {
    const r = refused("the morning run", { thesis_id: "t4", add: [{ predicate: { watch: "price", is: "above", value: 313.49 }, action: "REVIEW", rationale: "Back above the swing high." }] });
    expect(r.map((o) => o.reason)).toEqual([expect.stringMatching(/^condition: For price, a run never types a price: write a chart key/)]);
  });
});
