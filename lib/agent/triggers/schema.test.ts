/**
 * schema.test.ts — the read path must never lose a whole ladder.
 *
 * On 2026-08-16, GD / ASML / ETN each carried a time-based review rung
 * with a cooldown of 144 / 144 / 292 against the schema's max of 90. Array
 * validation is all-or-nothing, so ALL 8 / 8 / 6 of their rungs — entry
 * triggers included — were discarded on every read. No error, no alert.
 */

import { zodSchema } from "ai";
import { MEASURES, waitsForClose } from "./condition";
import { STOCK_MEASURES } from "./condition/catalog";
import { editNumber, parseTriggersResilient, predicateInputSchema, triggerEditSchema, triggerActionSchema, triggerPredicateSchema, triggersArraySchema } from "./schema";

const good = {
  id: "t1",
  predicate: { watch: "price", is: "below", value: 64 },
  action: "EXIT",
  rationale: "hard stop",
};
/** A rung stored with the wait (cooldownDays, 292 days: the shape that once discarded whole ladders), deleted 2026-11-17. */
const badCooldown = {
  id: "t2",
  predicate: { watch: "repeat", value: 180 },
  action: "REVIEW",
  rationale: "hygiene",
  cooldownDays: 292,
};
const unrepairable = {
  id: "t3",
  predicate: { kind: "NOT_A_PREDICATE" },
  action: "EXIT",
  rationale: "nonsense",
};

describe("parseTriggersResilient", () => {
  it("a rung stored with the deleted wait is kept, the wait dropped", () => {
    const r = parseTriggersResilient([good, badCooldown]);
    expect(r.triggers).toHaveLength(2);
    expect(r.dropped).toBe(0);
    expect(r.triggers[1]).not.toHaveProperty("cooldownDays");
  });

  it("drops only the unrepairable rung and keeps the rest", () => {
    const err = jest.spyOn(console, "error").mockImplementation(() => {});
    const r = parseTriggersResilient([good, unrepairable, badCooldown]);
    expect(r.triggers.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(r.dropped).toBe(1);
    err.mockRestore();
  });

  it("leaves a clean ladder untouched", () => {
    const r = parseTriggersResilient([good]);
    expect(r).toMatchObject({ dropped: 0 });
    expect(r.triggers).toHaveLength(1);
  });

  it("treats null / non-array as no triggers, not corruption", () => {
    for (const raw of [null, undefined, "nope", 42]) {
      expect(parseTriggersResilient(raw).triggers).toEqual([]);
    }
  });
});

describe("review clock keeps its counting-from choice through the schema", () => {
  it("'sell 30 trading days after the buy' survives the parse as a count from the buy — on main it came back as a review clock", () => {
    const parsed = triggerPredicateSchema.parse({ watch: "from_date", is: "after", value: 30, variable: "buy" });
    expect(parsed).toEqual({ watch: "from_date", is: "after", value: 30, variable: "buy" });
    const before = triggerPredicateSchema.parse({ watch: "from_date", is: "before", value: 3, variable: "event" });
    expect(before).toEqual({ watch: "from_date", is: "before", value: 3, variable: "event" });
  });
  it("a plain review clock parses as before", () => {
    expect(triggerPredicateSchema.parse({ watch: "repeat", value: 7 })).toEqual({ watch: "repeat", value: 7 });
  });
});

describe("the condition a model writes", () => {
  // The SDK writes a record as an object that allows no keys, so a model
  // reading the tool definition could never say "on the close".
  it("lists every setting it can send, and keeps the one it sent", () => {
    const schema = predicateInputSchema();
    const json = JSON.stringify(zodSchema(schema as never).jsonSchema);
    for (const key of ["close", "at", "window", "days", "until"]) expect(json).toContain(`"${key}":`);
    // Deleted: an agent has no field to write them in.
    for (const key of ["startOnceUpPct", "widenAtr", "fastWinnerPct", "fastWinnerDays", "withinDays", "fromDay"]) expect(json).not.toContain(`"${key}"`);
    expect(schema.parse({ watch: "price", is: "above", value: 183, settings: { close: true } })).toEqual({ watch: "price", is: "above", value: 183, settings: { close: true } });
  });

  // Expert review F2-1: one form for every measure, with one line each from the catalog, where the model had
  // a branch per measure (7,031 characters of definitions on every trigger run).
  type Form = { definitions: { Condition: { description: string; properties: Record<string, { enum?: string[]; properties?: Record<string, unknown> }> } } };
  const formOf = (opts: object) => zodSchema(predicateInputSchema(opts) as never).jsonSchema as unknown as Form;
  const OPTS = [{}, { keys: true }, { keys: true, noTypedPrices: true }];

  it("is one form, defined once, with every field any measure takes", () => {
    const json = JSON.stringify(formOf({}));
    expect(json.split('"Condition":{').length - 1).toBe(1);
    const form = formOf({}).definitions.Condition;
    expect(Object.keys(form.properties)).toEqual(["watch", "is", "value", "variable", "settings"]);
    expect(form.properties.watch.enum).toEqual(STOCK_MEASURES.map((m) => m.id));
    expect(Object.keys(form.properties.settings.properties ?? {}).sort()).toEqual(["at", "close", "date", "days", "until", "window"]);
  });

  it("gives every measure one line, from the catalog, for every caller", () => {
    for (const opts of OPTS) {
      const said = formOf(opts).definitions.Condition.description;
      for (const m of STOCK_MEASURES) {
        expect({ watch: m.id, takes: Boolean(m.takes) }).toEqual({ watch: m.id, takes: true });
        expect(said).toContain(`- ${m.id}: ${m.takes}`);
      }
    }
  });

  // PANW 2026-11-19: After the buy wrote "Add if below $406.88" for a break back through its old high, because
  // `is` said nothing. Each measure's line names every direction it takes and every setting it reads.
  it("names, in each measure's line, every direction and setting it takes", () => {
    for (const m of STOCK_MEASURES) {
      for (const b of m.buttons ?? []) expect({ watch: m.id, is: b.is, named: m.takes!.includes(b.is) }).toEqual({ watch: m.id, is: b.is, named: true });
      for (const d of m.settings ?? []) expect({ watch: m.id, setting: d.key, named: m.takes!.includes(`settings.${d.key}`) }).toEqual({ watch: m.id, setting: d.key, named: true });
    }
  });

  it("says a price's value as each caller takes it", () => {
    const said = (opts: object) => formOf(opts).definitions.Condition.description;
    expect(said({})).toContain("A price's value is a $ price or a line.");
    expect(said({ keys: true })).toContain("A price's value is a $ price, a line or a chart key.");
    expect(said({ keys: true, noTypedPrices: true })).toContain("A price's value is a line or a chart key, never a typed price.");
  });

  it("names each measure's own lines, and no line no measure reads", () => {
    const said = formOf({ keys: true }).definitions.Condition.description;
    expect(said).not.toContain("The lines:");
    expect(said).toContain("- move: ");
    expect(said.split("\n").find((l) => l.startsWith("- move: "))).toContain("Lines: prev_close");
    expect(said.split("\n").find((l) => l.startsWith("- price: "))).toContain("Lines: entry (what we paid), sma20");
    expect(said).not.toMatch(/low20|low52/);
  });

  // 2026-12-07, expert review F3 (g-trail-refused): +about 280, `variable` and `settings.at` say what they hold.
  it("stays under 3,700 characters, where the branches were 7,031", () => {
    for (const opts of OPTS) expect(JSON.stringify(formOf(opts).definitions).length).toBeLessThan(3_700);
  });

  // Expert review F1-1: the note measure's branch asked for a `value` from an empty list, so no agent could write the trigger its guide says it can.
  it("the Market Reviewer's high note takes nothing more than its name, for every caller", () => {
    for (const opts of OPTS) expect(predicateInputSchema(opts).parse({ watch: "note" })).toEqual({ watch: "note" });
  });

  describe("a wrong condition comes back naming the fix", () => {
    const refusal = (c: unknown) => {
      const r = predicateInputSchema({ keys: true }).safeParse(c);
      return r.success ? null : r.error.issues.map((i) => i.message).join(" ");
    };
    it("a move with nothing it is measured from", () => {
      const said = refusal({ watch: "move", is: "below", value: 8 });
      expect(said).toContain("For move, `variable` is missing");
      expect(said).toContain('"peak"');
    });
    it("a value on a measure that takes none", () => {
      expect(refusal({ watch: "note", value: 3 })).toBe("note takes no `value`; leave it out. It takes: " + MEASURES.note.takes);
      expect(refusal({ match: "all", conditions: [{ watch: "price", is: "above", value: "{pivot}" }, { watch: "note", value: 3 }] })).toContain("note takes no `value`");
    });
    it("a direction on a measure that has none: below on volume read as above before", () => {
      expect(refusal({ watch: "volume", is: "below", value: 0.5 })).toBe(
        'volume takes no `is` (it reads its number or more, so "below" can\'t be said); leave it out. It takes: ' + MEASURES.volume.takes,
      );
    });
    // The second read of #1319: "above" on a measure with no direction says what it means, and saved on main.
    it("above on a measure with no direction is dropped, alone and in a group", () => {
      const read = (c: object) => predicateInputSchema({ keys: true }).parse(c);
      for (const watch of ["volume", "gap", "strength", "higher_low", "insiders"]) expect(read({ watch, is: "above", value: 2 })).toEqual({ watch, value: 2 });
      expect(read({ match: "all", conditions: [{ watch: "price", is: "above", value: "{pivot}" }, { watch: "volume", is: "above", value: 1.5 }] })).toEqual({
        match: "all",
        conditions: [{ watch: "price", is: "above", value: "{pivot}" }, { watch: "volume", value: 1.5 }],
      });
    });
    it("a run that types a price is told to write a chart key or a line", () => {
      const r = predicateInputSchema({ keys: true, noTypedPrices: true }).safeParse({ watch: "price", is: "below", value: 320 });
      const said = r.success ? "" : r.error.issues.map((i) => i.message).join(" ");
      expect(said).toContain("a run never types a price: write a chart key");
      expect(said).toContain("Its lines: entry, sma20");
    });
    it("a line the measure can't read comes back with its own lines", () => {
      expect(refusal({ watch: "move", is: "below", value: 5, variable: "sma100" })).toBe(
        'For move, "sma100" isn\'t a line it reads. Its lines: prev_close, close_5d, close_20d, entry, peak, sma20, sma50, sma150, sma200, high20, high52.',
      );
      expect(refusal({ watch: "price", is: "below", value: "sma100" })).toContain('For price, "sma100" is neither a line nor a chart key');
    });
    it("an old kind, with the list of measures", () => {
      expect(refusal({ kind: "PRICE_BELOW", value: 3 })).toContain("watch one of: price, move");
    });
  });

  it("reads a line or a filing by its name, any case", () => {
    const read = (c: object) => predicateInputSchema({ keys: true }).parse(c);
    expect(read({ watch: "filing", value: "item 5.02" })).toEqual({ watch: "filing", variable: "item:5.02" });
    expect(read({ watch: "filing", value: "form S-3" })).toEqual({ watch: "filing", variable: "form:S-3" });
    expect(read({ watch: "filing", value: "anything material" })).toEqual({ watch: "filing", variable: "tier:MATERIAL" });
    expect(read({ watch: "filing", value: "a red flag" })).toEqual({ watch: "filing", variable: "tier:RED" });
    expect(read({ watch: "filing", value: "tier:RED" })).toEqual({ watch: "filing", variable: "tier:RED" });
    expect(read({ watch: "price", is: "below", value: "SMA50" })).toEqual({ watch: "price", is: "below", variable: "sma50" });
    expect(read({ watch: "move", is: "below", value: 8, variable: "Peak" })).toEqual({ watch: "move", is: "below", value: 8, variable: "peak" });
  });
});

describe("a setting the measure doesn't take is dropped at the gate", () => {
  // Reproduced in review: a measure carrying a `close` it doesn't declare passed both schemas, so
  // the close pass picked it up while its reader ignores `close`. (A % move declares it since expert review 1.2-2; volume doesn't.)
  const undeclared = { watch: "volume", value: 2, settings: { close: true } };

  it("the save gate stores the volume without it, and the close pass doesn't pick it up", () => {
    const stored = triggerPredicateSchema.parse(undeclared);
    expect(stored).toEqual({ watch: "volume", value: 2 });
    expect(waitsForClose(stored)).toBe(false);
  });

  it("the condition a model writes drops it too, and keeps what the measure declares", () => {
    expect(predicateInputSchema().parse(undeclared)).toEqual({ watch: "volume", value: 2 });
    const trail = { watch: "move", is: "below", value: 12, variable: "peak", settings: { startOnceUpPct: 10, widenAtr: 3, close: true } };
    expect(predicateInputSchema().parse(trail)).toEqual({ watch: "move", is: "below", value: 12, variable: "peak", settings: { close: true } });
    const closeBuy = { watch: "price", is: "above", value: 183, settings: { close: true } };
    expect(triggerPredicateSchema.parse(closeBuy)).toEqual(closeBuy);
  });

  it("inside a group too", () => {
    const group = { match: "all", conditions: [undeclared, { watch: "volume", value: 1.5, settings: { window: "3M" } }] };
    expect(triggerPredicateSchema.parse(group)).toEqual({ match: "all", conditions: [{ watch: "volume", value: 2 }, { watch: "volume", value: 1.5 }] });
  });
});

describe("the actions a trigger can take", () => {
  // No stored trigger ever carried MOVE_STOP (production, 2026-10-06: 0 of 943
  // theses, every analyst, every account). A stop moves by editing the floor.
  it("are buy, add, trim, sell, stop watching and review; there is no stop-move action", () => {
    expect(triggerActionSchema.options).toEqual(["REVIEW", "EXIT", "ENTER", "ADD", "TRIM", "STOP_WATCHING"]);
    expect(triggerActionSchema.safeParse("MOVE_STOP").success).toBe(false);
    // The old set-the-plan-down verb is not read as a sale any more: the 2026-11-16 migration stored its one row as STOP_WATCHING.
    expect(triggerActionSchema.safeParse("DEMOTE").success).toBe(false);
  });
});

// The third read of #1319: an old `price` keeps the unit it promised, so it never sets a volume multiple or a %.
describe("an edit's old `price`", () => {
  const read = (e: object) => triggerEditSchema(predicateInputSchema({ keys: true }), { keys: true }).parse({ id: "t1", ...e });
  it("a number is a price (`level`), a chart key is a key, and `value` stays the trigger's own unit", () => {
    expect(read({ price: 320 })).toEqual({ id: "t1", level: 320 });
    expect(read({ price: "320" })).toEqual({ id: "t1", level: 320 });
    expect(read({ price: "{swingLow}" })).toEqual({ id: "t1", price: "{swingLow}" });
    expect(read({ value: 2 })).toEqual({ id: "t1", value: 2 });
    expect(editNumber(read({ price: 320 }) as never)).toEqual({ value: 320, unit: "level" });
  });
});
