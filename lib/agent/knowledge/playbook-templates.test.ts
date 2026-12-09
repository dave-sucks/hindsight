/**
 * The playbook seed is the spec's tables (docs/plans/PLAYBOOK_TRIGGERS.md):
 * every template, read as the trigger sentence the pill and the agents read,
 * is a row of its playbook's table, and every row is a template. A "Kept"
 * holding row is the watch's line staying through the fill; a kept clock is
 * also a fill template, so a holding gets its playbook's clock.
 */

jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { readFileSync } from "fs";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import { PLAYBOOK_TEMPLATES, type Template, type WrittenOn } from "./playbook-templates";
import { fillValue, holdingLineOps, holdingLinesOff, playbookText, playbookRefs, playbookSwitchLine, playbookTemplates, playbookWatchTriggers, pricedTemplate, templateSchema, templateSentence } from "./playbooks";
import { PLACEHOLDERS, SETUPS, playbookTitle, templatePlaceholders, type Placeholder } from "./setups";
import type { PriceStructure } from "@/lib/market-data/price-structure";
import type { Trigger } from "@/lib/agent/triggers/types";
import { triggerInputSchema } from "@/lib/agent/triggers/schema";
import { lineStates } from "@/lib/agent/triggers/distance";

const SPEC = readFileSync("docs/plans/PLAYBOOK_TRIGGERS.md", "utf8");

/** The letters each table names its chart levels by. */
const LETTERS: Record<string, Record<string, string>> = {
  PRE_CATALYST: { "{pivot}": "$P", "{pivotChase}": "$C", "{high20}": "$H", "{swingLow}": "$L", "{sellPrice}": "$S", "{priorHigh}": "$H" },
  BASE_BREAKOUT: { "{pivot}": "$P", "{pivotChase}": "$C", "{pivotExpected}": "$E", "{baseLow}": "$L", "{sellPrice}": "$S" },
  MA_PULLBACK: { "{sellPrice}": "$S", "{priorHigh}": "$H" },
  PEAD: { "{reportDayMid}": "$M", "{reportDayLow}": "$L", "{sellPrice}": "$S" },
  EPISODIC_PIVOT: { "{gapDayHigh}": "$H", "{gapDayMid}": "$M", "{gapDayLow}": "$L", "{sellPrice}": "$L" },
  COMPOUNDER_ACCUMULATION: { "{pivot}": "$P", "{pivotChase}": "$C", "{sellPrice}": "$S" },
};

/** The spec's English and the app's sentence, said one way: its notes and commas off, its sessions the trading days stored. */
const said = (s: string) =>
  s
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/, only if .*$/, "")
    .replace(/ · only on the close/g, " on the close")
    .replace(/(\d+) sessions/g, "$1 trading days")
    .replace(/, (and|or) /g, " $1 ")
    .replace(/, /g, " and ");

function rendered(id: string, t: Template): string {
  let text = sentenceOf(t as unknown as Trigger);
  for (const [mark, letter] of Object.entries(LETTERS[id])) text = text.replaceAll(mark, letter);
  return said(text);
}

/** The spec's rows for one playbook, as [written on, sentence]. */
function specRows(id: string): Array<[WrittenOn, string]> {
  const section = SPEC.split("\n### ").find((s) => s.includes(`(\`${id}\`)`))!;
  const rows = (header: string) =>
    section
      .split(`| ${header} |`)[1]
      .split("\n\n")[0]
      .split("\n")
      .filter((l) => l.startsWith("| ") && !l.startsWith("|---"))
      .map((l) => l.split("|").map((c) => c.trim()).filter(Boolean));
  const watch = rows("On a watch").filter(([text]) => !text.startsWith("None")).map(([text]) => ["WATCH", said(text)] as [WrittenOn, string]);
  const holding = rows("On a holding").flatMap(([text, how, from]): Array<[WrittenOn, string]> => {
    const at = from ?? how;
    if (at === "Proposal") return [["PROPOSAL", said(text)]];
    if (at === "Template") return [["FILL", said(text)]];
    // Kept: the watch triggers come off at the fill, so a clock is written again at the fill and any other kept trigger comes with the buy.
    return text.startsWith("Review every") ? [["FILL", said(text)]] : [["PROPOSAL", said(text)]];
  });
  return [...watch, ...holding];
}

const USED = Object.keys(LETTERS);

describe("the seed is the spec's tables, row for row", () => {
  for (const id of USED) {
    it(`${id}: every template reads as a row of its table, and every row is a template`, () => {
      const mine = PLAYBOOK_TEMPLATES[id as keyof typeof PLAYBOOK_TEMPLATES].map((t) => [t.writtenOn, rendered(id, t)]);
      expect(mine.sort()).toEqual(specRows(id).sort());
    });
  }

  it("a gap's middle is a Review on the holding only, and comes with the buy (review 1.7)", () => {
    const ep = PLAYBOOK_TEMPLATES.EPISODIC_PIVOT;
    expect(ep.filter((t) => t.writtenOn === "WATCH").map((t) => rendered("EPISODIC_PIVOT", t))).not.toContain("Review if below $M on the close");
    expect(ep.filter((t) => t.writtenOn === "PROPOSAL").map((t) => rendered("EPISODIC_PIVOT", t))).toContain("Review if below $M on the close");
  });

  it("reads the way the pill does: a chart level by its name", () => {
    expect(PLAYBOOK_TEMPLATES.BASE_BREAKOUT.map((t) => sentenceOf(t as unknown as Trigger))).toEqual([
      "Buy if above {pivot} and on 1.5× normal volume or more and below {pivotChase}",
      "Review every 7 days",
      "Review every 7 days",
      "Stop watching if below {baseLow} · only on the close",
      "Sell if below {sellPrice}",
      "Sell if below {pivot} · only on the close",
      "Trim 33% if above {pivotExpected}",
      "Review 20 trading days after the buy",
    ]);
  });
});

describe("the template shape", () => {
  it("every seeded template, all eight playbooks, passes the one schema", () => {
    for (const s of SETUPS) for (const t of s.triggers) expect({ id: s.id, ok: templateSchema.safeParse(t).success }).toEqual({ id: s.id, ok: true });
    expect(SETUPS.filter((s) => s.triggers.length === 0).map((s) => s.id)).toEqual([]);
  });

  it("refuses a fill template that names a chart level: the run fills that with the buy proposal", () => {
    const r = templateSchema.safeParse({ action: "EXIT", predicate: { watch: "price", is: "below", value: "{swingLow}" }, rationale: "x", writtenOn: "FILL" });
    expect(r.success ? null : r.error.issues[0].message).toMatch(/A fill template is written as listed/);
  });

  it("refuses a name that isn't a chart level, a sale on a watch, and a number out of range", () => {
    const refusal = (t: object) => {
      const r = templateSchema.safeParse({ rationale: "x", ...t });
      return r.success ? null : r.error.issues[0].message;
    };
    expect(refusal({ action: "ENTER", predicate: { watch: "price", is: "above", value: "{moon}" }, writtenOn: "WATCH" })).toMatch(/isn't a chart level/);
    expect(refusal({ action: "EXIT", predicate: { watch: "price", is: "below", value: "{swingLow}" }, writtenOn: "WATCH" })).toMatch(/Stop watching/);
    expect(refusal({ action: "REVIEW", predicate: { watch: "volume", value: 99 }, writtenOn: "FILL" })).toMatch(/Volume/);
  });
});

describe("an account's playbooks", () => {
  it("unseeded is the catalog; seeded is the account's own list, an empty one included", () => {
    expect(playbookTemplates(null, "PEAD")).toBe(PLAYBOOK_TEMPLATES.PEAD);
    expect(playbookTemplates({ playbooks: {}, playbooksSeededAt: null }, "PEAD")).toBe(PLAYBOOK_TEMPLATES.PEAD);
    expect(playbookTemplates({ playbooks: {}, playbooksSeededAt: new Date() }, "PEAD")).toEqual([]);
    const mine = [{ action: "REVIEW", predicate: { watch: "repeat", value: 14 }, rationale: "Every two weeks.", writtenOn: "FILL" }];
    expect(playbookTemplates({ playbooks: { PEAD: [...mine, { action: "REVIEW", predicate: { kind: "OLD" }, rationale: "x", writtenOn: "FILL" }] }, playbooksSeededAt: new Date() }, "PEAD")).toEqual(mine);
  });

  it("switching a holding's playbook writes the new one's lines but its floor, priced; one whose kind the stock has is kept and named", () => {
    let n = 0;
    const has: Trigger = { id: "clock", predicate: { watch: "repeat", value: 14 }, action: "REVIEW", rationale: "Every two weeks." };
    const { ops, notWritten: kept } = holdingLineOps(PLAYBOOK_TEMPLATES.COMPOUNDER_ACCUMULATION, [has], { chart: null, buy: 100, sale: 90 }, () => `t${++n}`);
    expect(ops.map((o) => (o.op === "add" ? `${o.trigger.playbook}: ${sentenceOf(o.trigger)}` : o.op))).toEqual([
      "FILL: Review 42 trading days after the buy",
      "FILL: Add if up 7% from what we paid and within 10% of the 52-week high",
    ]);
    expect(kept).toEqual([{ op: "kept", id: "clock", text: "Kept Review every 14 days; the playbook's Review every 30 days not written" }]);
  });

  it("a switch takes off the old playbook's holding lines, never the floor or the owner's", () => {
    const floor: Trigger = { id: "floor", predicate: { watch: "price", is: "below", value: 90 }, action: "EXIT", rationale: "Under the base.", playbook: "PROPOSAL" };
    const look: Trigger = { id: "look", predicate: { watch: "repeat", value: 30 }, action: "REVIEW", rationale: "A month.", playbook: "FILL" };
    const mine: Trigger = { id: "mine", predicate: { watch: "repeat", value: 7 }, action: "REVIEW", rationale: "Weekly.", playbook: "FILL", source: "PRINCIPAL" };
    const own: Trigger = { id: "own", predicate: { watch: "price", is: "above", value: 130 }, action: "REVIEW", rationale: "A Review at $130." };
    expect(holdingLinesOff([floor, look, mine, own], "LONG").map((t) => t.id)).toEqual(["look"]);
  });

  it("the switch says itself in one line, the floor included", () => {
    expect(playbookSwitchLine({ from: "EPISODIC_PIVOT", to: "BASE_BREAKOUT", off: 2, on: 3, floor: "Sell if below $90" })).toMatch(/^Playbook now .+, was .+: 2 lines of the old playbook's came off; 3 lines of .+'s went on\. The floor stays: Sell if below \$90\.$/);
    expect(playbookSwitchLine({ from: "BASE_BREAKOUT", to: null, off: 1, on: 0, floor: null })).toMatch(/^No playbook now, was .+: 1 line of the old playbook's came off\. The stock has no floor\.$/);
  });
});

/**
 * A holding trigger's number comes from a template's own fields, never from
 * its reason's prose: a fallback is a placeholder.
 */
describe("the triggers that come with the buy, priced from the chart and the buy", () => {
  /** A chart with every number a placeholder reads. */
  const FULL: PriceStructure = {
    price: 100, base: { pivot: 105, low: 90 }, range: { high20: 106, low20: 92, high52w: 120, low52w: 70 },
    swings: { lastHigh: { price: 112, date: "2026-11-01" }, lastLow: { price: 93, date: "2026-11-06" } },
    flush: { low: { price: 88, date: "2026-10-20" }, higherLow: { price: 93, date: "2026-11-06" } },
    gaps: [{ date: "2026-11-03", direction: "UP", pct: 6, volumeRatio: 2, low: 95, mid: 97, high: 99 }],
    reportDay: { reportDate: "2026-11-02", hour: "amc", date: "2026-11-03", pct: 7, openPct: 6, spyPct: -1, volumeRatio: 2.4, low: 95, mid: 97, high: 99, sessionsAgo: 2 },
  } as unknown as PriceStructure;
  const isTheSale = (t: Template) => t.action === "EXIT" && templatePlaceholders(t.predicate).includes("{sellPrice}");
  const written = SETUPS.flatMap((s) => s.triggers.filter((t) => t.writtenOn === "PROPOSAL" && !isTheSale(t)).map((t) => [s.id, t] as const));

  it("every placeholder a template may name resolves from PLACEHOLDERS alone", () => {
    for (const name of Object.keys(PLACEHOLDERS) as Placeholder[]) expect([name, typeof fillValue(name, { chart: FULL, buy: 100, sale: 95 })]).toEqual([name, "number"]);
    for (const [id, t] of written) for (const m of templatePlaceholders(t.predicate)) expect([id, m, Object.hasOwn(PLACEHOLDERS, m)]).toEqual([id, m, true]);
  });

  it("no fallback lives only in a reason: an 'else' is a placeholder that carries it", () => {
    for (const [id, t] of written) if (/\belse\b/.test(t.rationale)) expect([id, templatePlaceholders(t.predicate)]).toEqual([id, ["{priorHighOrTwiceRisk}"]]);
  });

  // AAPL 2026-11-13: buy $359.36, sale $325.33, the chart's last swing high $351.73 (under the buy).
  const AAPL = { chart: { ...FULL, swings: { lastHigh: { price: 351.73, date: "2026-10-23" }, lastLow: { price: 325.33, date: "2026-11-03" } } } as PriceStructure, buy: 359.36, sale: 325.33 };
  /** A playbook's holding triggers that come with the buy, each priced as edit_triggers prices its reference, or the keys it lacks. */
  const priced = (templates: Template[], at: typeof AAPL | (Omit<typeof AAPL, "chart"> & { chart: null })) =>
    playbookRefs(templates)
      .filter((r) => r.template.writtenOn === "PROPOSAL" && !isTheSale(r.template))
      .map((r) => {
        const p = pricedTemplate(r.template, at);
        return "missing" in p ? `${r.ref}: no ${p.missing.join(", ")}` : `${r.ref}: ${sentenceOf(p.trigger as Trigger)}`;
      });

  it("BASE_BREAKOUT: the sale on a close back under the pivot, and a third off at 20% above it (review 1.3)", () => {
    expect(priced(PLAYBOOK_TEMPLATES.BASE_BREAKOUT, { chart: FULL, buy: 106, sale: 97.52 })).toEqual(["H2: Sell if below $105 · only on the close", "H3: Trim 33% if above $126"]);
  });

  it("BASE_BREAKOUT with no chart: no pivot, so neither has a number", () => {
    expect(priced(PLAYBOOK_TEMPLATES.BASE_BREAKOUT, { ...AAPL, chart: null })).toEqual(["H2: no {pivot}", "H3: no {pivotExpected}"]);
  });

  it("MA_PULLBACK with no prior high above the buy: the Trim has no number", () => {
    expect(priced(PLAYBOOK_TEMPLATES.MA_PULLBACK, AAPL)).toEqual(["H2: no {priorHigh}"]);
  });
});

describe("a playbook's buy reads during the day", () => {
  const closeOnly = (p: unknown): boolean => {
    const c = p as { settings?: { close?: boolean }; conditions?: unknown[] };
    return c.settings?.close === true || (c.conditions ?? []).some(closeOnly);
  };
  // #1100: a buy reads during the day. A playbook whose buy is a close (the leader after a sector sell-off, expert review 1.15:
  // an intraday reclaim in a sell-off that fails by the bell is the trap) says so in what it is, which every run reads
  // (expert review 1.16, Dec 9: how it's bought is the plan, the first words of what it is).
  it("a buy waits for the close only where what its playbook is says it is bought on the close, and its reason says so", () => {
    const buys = SETUPS.flatMap((s) => s.triggers.filter((t) => t.action === "ENTER").map((t) => ({ id: s.id, t, saysClose: /^Buy\b[^.]*\bon the close\b/.test(s.words.about) })));
    expect(buys.length).toBeGreaterThan(0);
    expect(buys.filter((b) => closeOnly(b.t.predicate) !== b.saysClose).map((b) => b.id)).toEqual([]);
    expect(buys.filter((b) => /\bclose\b/i.test(b.t.rationale) !== closeOnly(b.t.predicate)).map((b) => b.id)).toEqual([]);
  });
  it("a sale or a Stop watching with a volume test reads on the close", () => {
    const reads = (p: unknown, watch: string): boolean => {
      const c = p as { watch?: string; conditions?: unknown[] };
      return c.watch === watch || (c.conditions ?? []).some((x) => reads(x, watch));
    };
    const ends = Object.values(PLAYBOOK_TEMPLATES).flat().filter((t) => (t.action === "EXIT" || t.action === "STOP_WATCHING") && reads(t.predicate, "volume"));
    expect(ends.length).toBeGreaterThan(0);
    expect(ends.filter((t) => !closeOnly(t.predicate))).toEqual([]);
  });
  it("the breakout keeps its chase limit, and the watch's Stop watching still waits for the close", () => {
    const list = PLAYBOOK_TEMPLATES.BASE_BREAKOUT;
    expect(JSON.stringify(list.find((t) => t.action === "ENTER")!.predicate)).toContain("{pivotChase}");
    expect(closeOnly(list.find((t) => t.action === "STOP_WATCHING")!.predicate)).toBe(true);
  });
});

describe("the gap keys read the newest gap up (review 0.3, change 2)", () => {
  // KEYS, Nov 2026: the newest gap on the chart was Nov 16's gap down; the PEAD buy was priced off it.
  const chart = {
    swings: {},
    range: {},
    gaps: [
      { date: "2026-11-16", direction: "DOWN", pct: -4, volumeRatio: 1.4, low: 278, mid: 281, high: 284.99 },
      { date: "2026-11-10", direction: "UP", pct: 5, volumeRatio: 2.2, low: 250, mid: 255, high: 260 },
    ],
  } as unknown as PriceStructure;
  it("skips a gap down for the gap up behind it", () => {
    const at = { chart, buy: null, sale: null };
    expect([fillValue("{gapDayHigh}", at), fillValue("{gapDayMid}", at), fillValue("{gapDayLow}", at)]).toEqual([260, 255, 250]);
  });
  it("has no number when every gap is down", () => {
    expect(fillValue("{gapDayMid}", { chart: { swings: {}, range: {}, gaps: [chart.gaps[0]] } as unknown as PriceStructure, buy: null, sale: null })).toBeUndefined();
  });
});

describe("a playbook's one text is the same shape for every playbook (Dave, Dec 9)", () => {
  const templates = (id: string) => PLAYBOOK_TEMPLATES[id as keyof typeof PLAYBOOK_TEMPLATES] ?? [];

  it("a playbook whose triggers are all Reviews names in their reasons the playbook each moves onto; no other playbook's buy or floor is printed", () => {
    for (const s of SETUPS.filter((x) => x.triggers.every((t) => t.action === "REVIEW"))) {
      const text = playbookText(s, templates(s.id));
      expect(text).toContain(" move it onto ");
      expect([s.id, /Its buy:|Its floor:|The ways in/.test(text)]).toEqual([s.id, false]);
    }
  });

  it("every playbook's words come under the same labels", () => {
    for (const s of SETUPS) {
      const labels = playbookText(s, templates(s.id)).split("\n").map((l) => /^(What it expects|What qualifies a buy|How to read it|Its rules):/.exec(l)?.[1]).filter(Boolean);
      expect([s.id, labels.filter((l) => l !== "What it expects")]).toEqual([s.id, ["What qualifies a buy", "How to read it", "Its rules"]]);
    }
  });
});

describe("a playbook's triggers with no chart key", () => {
  it.each(SETUPS.map((s) => [s.id] as const))("%s: each watch trigger with no chart key is written with no chart, and saves as a stock's trigger", (id) => {
    const templates = SETUPS.find((s) => s.id === id)!.triggers.filter((t) => t.writtenOn === "WATCH" && !JSON.stringify(t.predicate).includes("{"));
    const { triggers, notWritten } = playbookWatchTriggers(templates, null, "2027-01-21");
    expect(notWritten).toEqual([]);
    expect(triggers).toHaveLength(templates.length);
    for (const t of triggers) expect([id, t.predicate, triggerInputSchema.safeParse(t).success]).toEqual([id, t.predicate, true]);
  });

  it("the event watch's dip draws its line 10% under the 20-day high", () => {
    const ctx = { latestQuote: { price: 94, changePct: 1.5 }, indicators: { high20: 105, high52w: 120, sma: { 20: 100, 50: 98, 150: 95, 200: 90 }, closes: [100] }, street: null, position: null, thesis: { direction: "LONG" } };
    const states = lineStates(PLAYBOOK_TEMPLATES.EVENT_WATCH[2].predicate as never, ctx as never);
    expect(states.map((s) => Number(s.low.toFixed(2)))).toContain(94.5);
  });
});
