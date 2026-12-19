/**
 * The condition shape against every condition stored in production.
 *
 * The fixture is every distinct (condition, action) stored on 2026-10-04 and
 * 2026-10-05 (491, behind 913 triggers: thesis triggers live and retired,
 * analyst rules, account rules), in the shape since the cutover. To refresh
 * it, add the rows this returns that aren't there yet, and never remove one:
 *
 *   select trig->'predicate', trig->>'action', count(*) from (
 *     select x as trig from "Thesis", jsonb_array_elements(triggers) x
 *     union all select x from "AgentConfig", jsonb_array_elements(triggers) x
 *     union all select x from "Account", jsonb_array_elements(triggers) x
 *   ) t group by 1, 2;
 *
 * What it proves: every stored condition is in the shape (only a condition
 * removed in August is not), passes the save, and reads in the form's words
 * with no blanks; and the catalog is the pattern: one entry per measure, and
 * no code outside an entry branches on a measure.
 */

import fs from "fs";
import path from "path";
import stored from "./__fixtures__/stored-triggers.json";
import type { TriggerAction } from "../types";
import {
  MEASURES,
  TRIGGER_TYPES,
  conditionProblem,
  pillParts,
  rowLabel,
  sentenceOf,
  shapeOf,
  triggerText,
  variableOptions,
  whenValid,
  withVariable,
  type Condition,
  type When,
} from ".";

type Row = { action: TriggerAction; predicate: unknown; scopes: string[]; count: number };
const rows = (stored as unknown as { rows: Row[] }).rows;

describe("every stored condition", () => {
  // 2026-11-17: the one "or" rule (a filing 8.01 or 7.01) is stored as its two parts.
  it("covers the book: 492 distinct conditions behind 914 triggers", () => {
    expect(rows.length).toBe(492);
    expect(rows.reduce((a, r) => a + r.count, 0)).toBe(914);
  });

  // RSI and the earnings result were deleted in expert review 1.2 (6 and 7); in production on Dec 4 they sat on retired and passed
  // theses only, and the migration 20261204210000_trigger_measures_1_2 removes them. This snapshot is older.
  const deleted = (p: unknown) => /"watch":"(rsi|surprise)"/.test(JSON.stringify(p));

  it("is in the shape, except the one condition removed in August, on retired theses only, and the two measures deleted in December", () => {
    const removed = rows.filter((r) => shapeOf(r.predicate) == null && !deleted(r.predicate));
    expect(removed).toHaveLength(1);
    expect(removed.every((r) => r.scopes.every((s) => s === "retired"))).toBe(true);
  });

  it("passes the save", () => {
    const refused = rows.filter((r) => shapeOf(r.predicate) != null && !whenValid(r.predicate)).map((r) => r.predicate);
    expect(refused).toEqual([]);
  });

  it("reads in the form's words, with no blanks", () => {
    for (const r of rows) {
      const w = shapeOf(r.predicate);
      if (!w) continue;
      expect(triggerText(r.action, w)).not.toMatch(/undefined|NaN|null|  /);
      for (const part of pillParts(w)) {
        expect(part.label).toMatch(/^[a-z]/);
        expect(part.value ?? "").not.toMatch(/undefined|NaN/);
      }
    }
  });
});

describe("what people read: the form's words, direction · value", () => {
  it.each([
    ["EXIT", { watch: "price", is: "below", value: 248 }, "Sell if below $248"],
    ["EXIT", { watch: "move", is: "below", value: 25, variable: "peak" }, "Sell if down 25% from the high since we bought"],
    ["REVIEW", { watch: "price", is: "below", variable: "sma200" }, "Review if below the 200-day average"],
    ["ADD", { watch: "move", is: "below", value: 7, variable: "prev_close" }, "Add if down 7% from yesterday's close"],
    ["ENTER", { watch: "move", is: "near", value: 2, variable: "sma50" }, "Buy if within 2% of the 50-day average"],
    ["REVIEW", { watch: "move", is: "above", value: 15, variable: "entry" }, "Review if up 15% from what we paid"],
    ["ENTER", { watch: "price", is: "above", value: 183, settings: { close: true } }, "Buy if above $183 · only on the close"],
    ["REVIEW", { watch: "repeat", value: 30 }, "Review every 30 days"],
    ["EXIT", { watch: "from_date", is: "after", value: 60, variable: "buy" }, "Sell 60 trading days after the buy"],
    ["REVIEW", { watch: "report", is: "before", value: 5 }, "Review if within 5 days before earnings"],
    ["REVIEW", { watch: "report", is: "after", value: 0 }, "Review if on the report's first trading day"],
    ["REVIEW", { watch: "filing", variable: "tier:MATERIAL" }, "Review if it files something material with the SEC"],
    ["REVIEW", { watch: "strength", value: 0, settings: { window: "6M" } }, "Review if ahead of the S&P by 0 points or more over 6 months"],
  ] as [TriggerAction, When, string][])("%s %j", (action, w, expected) => {
    expect(triggerText(action, w)).toBe(expected);
  });

  it("a watch's line is its own action: Stop watching, whatever the stock's state; a sale is always Sell", () => {
    expect(triggerText("STOP_WATCHING", { watch: "price", is: "below", value: 225, settings: { close: true } })).toBe("Stop watching if below $225 · only on the close");
    expect(triggerText("EXIT", { watch: "price", is: "below", value: 225 })).toBe("Sell if below $225");
    // A repeat takes any action, and says it: the clock's sentence is its action's word.
    expect(triggerText("REVIEW", { watch: "repeat", value: 30 })).toBe("Review every 30 days");
    expect(triggerText("EXIT", { watch: "repeat", value: 30 })).toBe("Sell every 30 days");
  });

  it("an \"and\" whose every part waits for the close says so once, at the end; one where only some wait says it on each", () => {
    // LUXE's buy read "· only on the close" three times.
    const near: Condition = { watch: "move", is: "near", value: 2, variable: "sma50", settings: { close: true } };
    const over: Condition = { watch: "price", is: "above", variable: "sma50", settings: { close: true } };
    const luxe: When = { match: "all", conditions: [near, over, { watch: "move", is: "above", value: 1, variable: "prev_close", settings: { close: true } }] };
    expect(triggerText("ENTER", luxe)).toBe("Buy if within 2% of the 50-day average and above the 50-day average and up 1% from yesterday's close · only on the close");
    const some: When = { match: "all", conditions: [{ watch: "price", is: "below", variable: "sma50", settings: { close: true } }, { watch: "volume", value: 1.5 }, { watch: "move", is: "below", value: 1, variable: "prev_close" }] };
    expect(triggerText("EXIT", some)).toBe("Sell if below the 50-day average · only on the close and on 1.5× normal volume or more and down 1% from yesterday's close");
    const twoOfThree: When = { match: "all", conditions: [near, over, { watch: "move", is: "above", value: 1, variable: "prev_close" }] };
    expect(triggerText("ENTER", twoOfThree)).toBe("Buy if within 2% of the 50-day average · only on the close and above the 50-day average · only on the close and up 1% from yesterday's close");
  });

  it("a row of trim pills says \"Trim\": the pill's own \"50% if\" finishes the sentence", () => {
    expect(rowLabel("TRIM")).toBe("Trim");
    expect(rowLabel("EXIT")).toBe("Sell if");
    expect(rowLabel("STOP_WATCHING")).toBe("Stop watching if");
  });

  it("a pill leaves off only a % move's usual reference, yesterday's close; the popover and the sentence keep it", () => {
    const day: When = { watch: "move", is: "above", value: 6, variable: "prev_close" };
    expect(pillParts(day, true)).toEqual([{ label: "up", value: "6%" }]);
    expect(pillParts(day)).toEqual([{ label: "up", value: "6% from yesterday's close" }]);
    expect(triggerText("REVIEW", day)).toBe("Review if up 6% from yesterday's close");
    // Every other reference changes what the number means, so the pill says it, by its short name.
    expect(pillParts({ watch: "move", is: "below", value: 6, variable: "peak" }, true)).toEqual([{ label: "down", value: "6% from high" }]);
    expect(pillParts({ watch: "from_date", is: "before", value: 10, variable: "event" }, true)).toEqual([{ label: "before", value: "10 days from event" }]);
  });

  it("the pill says each trigger in its shortest words; the popover and every sentence an agent reads say it whole (the owner, 2026-12-18)", () => {
    const pill = (c: Condition) => pillParts(c, true).map((p) => `${p.label} · ${p.value ?? ""}${p.close ? " (close)" : ""}`).join(" and ");
    const cases: [Condition, string][] = [
      [{ watch: "price", is: "above", variable: "sma50", settings: { close: true } }, "above · 50d avg (close)"],
      [{ watch: "price", is: "below", variable: "prev_close" }, "below · prev close"],
      [{ watch: "price", is: "below", variable: "high52" }, "below · 52w high"],
      [{ watch: "price", is: "above", variable: "street_avg" }, "above · Street avg"],
      [{ watch: "price", is: "below", value: 710 }, "below · $710"],
      [{ watch: "move", is: "above", value: 1, variable: "entry" }, "up · 1% from entry"],
      [{ watch: "move", is: "below", value: 20, variable: "peak" }, "down · 20% from high"],
      [{ watch: "move", is: "near", value: 2, variable: "sma50" }, "within · 2% of 50d avg"],
      [{ watch: "move", is: "below", value: 5, variable: "close_5d" }, "down · 5% from 5d ago"],
      [{ watch: "move", is: "above", value: 10, variable: "entry", settings: { at: "peak" } }, "was up · 10% from entry"],
      [{ watch: "market", is: "below", value: 2 }, "S&P down · 2%"],
      [{ watch: "market_turn", value: 8 }, "S&P back over 20d avg · after 8% drop"],
      [{ watch: "volume", value: 1.5 }, "on · 1.5× avg volume"],
      [{ watch: "strength", value: 10, settings: { window: "1M" } }, "ahead of S&P · 10 pts · 1M"],
      [{ watch: "gap", value: 4 }, "gapped up · 4%"],
      [{ watch: "trend", is: "above", variable: "sma200" }, "rising · 200d avg"],
      [{ watch: "higher_low", value: 3 }, "higher low · 3% over 60d low"],
      [{ watch: "fund", is: "above", variable: "sma20", settings: { close: true } }, "group above · 20d avg (close)"],
      [{ watch: "group_move", is: "below", value: 4 }, "behind group · 4 pts"],
      [{ watch: "report", is: "before", value: 1 }, "before earnings · 1 day"],
      [{ watch: "filing", variable: "tier:MATERIAL" }, "files · material"],
      [{ watch: "filing", variable: "item:5.02" }, "files · 8-K 5.02"],
      [{ watch: "insiders", value: 3, settings: { days: 90 } }, "insiders buying · 3+ · 90d"],
      [{ watch: "note" }, "on · high note"],
      [{ watch: "repeat", value: 7 }, "every · 7 days"],
      [{ watch: "from_date", is: "after", value: 5, variable: "buy" }, "after · 5 days from buy"],
      [{ watch: "from_date", is: "after", value: 30, variable: "buy", settings: { until: 60 } }, "after · 30–60 days from buy"],
      [{ watch: "from_date", is: "before", value: 70, variable: "event", settings: { until: 21 } }, "before · 21–70 days from event"],
      [{ watch: "from_date", is: "on", settings: { date: "2027-01-15" } }, "on · Jan 15, 2027"],
    ];
    expect(cases.map(([c]) => pill(c))).toEqual(cases.map(([, said]) => said));
    // The popover and the sentences keep every word.
    expect(pillParts({ watch: "volume", value: 1.5 })).toEqual([{ label: "on", value: "1.5× normal volume or more" }]);
    expect(pillParts({ watch: "price", is: "above", variable: "sma50", settings: { close: true } })).toEqual([{ label: "above", value: "50-day average · only on the close" }]);
    expect(sentenceOf({ action: "EXIT", predicate: { match: "all", conditions: [{ watch: "move", is: "below", value: 20, variable: "peak" }, { watch: "move", is: "above", value: 1, variable: "entry" }] } })).toBe(
      "Sell if down 20% from the high since we bought and up 1% from what we paid",
    );
  });

  it("volume, strength and a gap read the way a trader says them (expert review 1.2-3): the form, the pill and the sentence", () => {
    expect(pillParts({ watch: "volume", value: 2 })).toEqual([{ label: "on", value: "2× normal volume or more" }]);
    expect(pillParts({ watch: "gap", value: 4 })).toEqual([{ label: "gapped up", value: "4% or more" }]);
    expect(pillParts({ watch: "strength", value: 5 })).toEqual([{ label: "ahead of the S&P by", value: "5 points or more" }]);
    expect(triggerText("REVIEW", { watch: "volume", value: 2 })).toBe("Review if on 2× normal volume or more");
    expect(triggerText("REVIEW", { watch: "gap", value: 4 })).toBe("Review if gapped up 4% or more");
    expect(triggerText("REVIEW", { watch: "strength", value: 5 })).toBe("Review if ahead of the S&P by 5 points or more over 3 months");
    // A head count stays "at least": "above 3 insiders" would read as four.
    expect(pillParts({ watch: "insiders", value: 3 })).toEqual([{ label: "at least", value: "3 insiders buying" }]);
    expect(triggerText("REVIEW", { watch: "insiders", value: 3 })).toBe("Review if at least 3 insiders buying");
  });
});

describe("the catalog", () => {
  /** A sample number for each measure, the way a person would fill it in. */
  const SAMPLE: Record<string, number> = { price: 248, move: 7, volume: 1.5, strength: 0, gap: 4, group_move: 4, report: 3, insiders: 3, repeat: 30, from_date: 60, higher_low: 3 };

  it("has one entry per measure, each in one type of the Add trigger menu, but the account's own (the market's move and its turn)", () => {
    const listed = TRIGGER_TYPES.flatMap((t) => t.measures.map((m) => m.id));
    expect([...listed, "market", "market_turn"].sort()).toEqual(Object.keys(MEASURES).sort());
    for (const [id, m] of Object.entries(MEASURES)) {
      expect(m.id).toBe(id);
      expect(m.fresh().watch).toBe(id);
      // Two or more choices, or one word: the form draws either as the same select.
      expect(m.buttons ? m.buttons.length > 1 && !m.word : !!m.word).toBe(true);
    }
  });

  for (const type of TRIGGER_TYPES) {
    for (const m of type.measures) {
      it(`${type.label} · ${m.label}: a filled-in condition saves`, () => {
        const c: Condition = { ...m.fresh(), ...(m.value.none ? {} : { value: SAMPLE[m.id] }) };
        const level = m.id === "price" ? "THESIS" : "ACCOUNT";
        expect(conditionProblem(c, { level, held: true })).toBeNull();
        expect(whenValid(c)).toBe(true);
      });
    }
  }

  it("has no switch, and nothing outside a measure's entry names a measure", () => {
    const dir = __dirname;
    const files = [
      ...fs.readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")),
      ...fs.readdirSync(path.join(dir, "measures")).map((f) => path.join("measures", f)),
    ];
    for (const f of files) {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      expect({ f, switches: src.match(/switch \(/g)?.length ?? 0 }).toEqual({ f, switches: 0 });
      if (!f.startsWith("measures")) expect({ f, named: src.match(/\.watch === "/g)?.length ?? 0 }).toEqual({ f, named: 0 });
    }
  });

  it("says what to fix instead of changing the form", () => {
    expect(conditionProblem({ watch: "move", is: "below", value: 7 }, { level: "THESIS", held: true })).toBe(
      "Choose what the % is measured from.",
    );
    expect(conditionProblem({ watch: "price", is: "below", value: 248 }, { level: "ANALYST", held: true })).toMatch(
      /typed price can't apply to every stock/,
    );
    expect(conditionProblem({ watch: "move", is: "below", value: 25, variable: "peak" }, { level: "THESIS", held: false })).toMatch(
      /only once we own the stock/,
    );
    expect(conditionProblem({ watch: "from_date", is: "before", value: 10, variable: "buy" }, { level: "THESIS", held: true })).toBe(
      "The buy is already in the past. Pick After.",
    );
    expect(conditionProblem({ watch: "price", is: "below", variable: "high52" }, { level: "THESIS", held: true })).toMatch(
      /52-week high doesn't work with Below/,
    );
  });

  it("offers only the variables that save with the button", () => {
    const ids = (c: Condition, held = true) => variableOptions(c, { level: "THESIS", held }).map((o) => o.id);
    // Our entry, on a stock we hold (expert review 1.11-4: "now below what we paid").
    expect(ids({ watch: "price", is: "below" })).toEqual(["entry", "sma20", "sma50", "sma150", "sma200"]);
    expect(ids({ watch: "price", is: "below" }, false)).toEqual(["sma20", "sma50", "sma150", "sma200"]);
    // The Street's targets are reached from below only (2026-11-04).
    expect(ids({ watch: "price", is: "above" })).toEqual(["entry", "sma20", "sma50", "sma150", "sma200", "high20", "high52", "street_avg", "street_high", "street_low"]);
    expect(ids({ watch: "move", is: "below", value: 5 })).toEqual(["prev_close", "close_5d", "close_20d", "entry", "peak", "high20"]);
    expect(ids({ watch: "move", is: "below", value: 5 }, false)).toEqual(["prev_close", "close_5d", "close_20d", "high20"]);
    expect(ids({ watch: "from_date", is: "before", value: 5 })).toEqual(["event"]);
  });

  it("a stored trail still carrying a deleted key says only its number", () => {
    const trail: Condition = { watch: "move", is: "below", value: 25, variable: "peak", settings: { startOnceUpPct: 20, widenAtr: 3 } };
    expect(triggerText("EXIT", trail)).toBe("Sell if down 25% from the high since we bought");
    expect(withVariable(trail, "prev_close")).toMatchObject({ variable: "prev_close" });
  });
});
