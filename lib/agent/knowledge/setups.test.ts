/**
 * setups.test.ts — the catalog is complete, and its triggers are its
 * templates (./playbook-templates, tested there): no rule a trigger carries
 * is written here in words.
 */

jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { buyAverageOf, playbookTemplates, playbookText } from "./playbooks";
import {
  closestAtrOf,
  floorOf,
  PLACEHOLDERS,
  setupsForAnalyst,
  SETUPS,
  SETUP_IDS,
  getSetup,
  setupIndex,
  templatePlaceholders,
  NONE_CHOSEN,
  triggersReadEventDate,
  type PlaybookWords,
} from "./setups";
// No playbook says what kind it is (Dave, Dec 9): these tests read a playbook's triggers, all Reviews or not.
const looksOnly = (s: (typeof SETUPS)[number]) => s.triggers.every((t) => t.action === "REVIEW");
const TRADE = SETUPS.filter((s) => !looksOnly(s));
const WATCHING = SETUPS.filter(looksOnly);
import { STRATEGY_ARCHETYPES } from "./strategy-archetypes";
import { readKnowledgeLibrary } from "@/lib/agent/tools/read-knowledge-library";
import { createToolContext } from "@/lib/agent/tool-context";

/** The words of every playbook, and nothing else. */
const WORDS = ["name", "about", "qualifies", "howToRead", "rules", "expects"] as const;

describe("the setup catalog", () => {
  it("has the eight trade playbooks and the four watching playbooks, each id once (expert review 1.9b–f deleted five; 1.15 added the sell-off leader; 1.16 the watching playbooks)", () => {
    expect(SETUPS).toHaveLength(12);
    expect(new Set(SETUPS.map((s) => s.id)).size).toBe(12);
    expect(TRADE.map((s) => s.id)).toEqual(["BASE_BREAKOUT", "MOMENTUM_FLAG", "EPISODIC_PIVOT", "PEAD", "MA_PULLBACK", "PRE_CATALYST", "COMPOUNDER_ACCUMULATION", "SECTOR_SELLOFF_LEADER"]);
    expect(WATCHING.map((s) => s.id)).toEqual(["LEADER_WATCH", "REPORT_WATCH", "COMPOUNDER_WATCH", "EVENT_WATCH"]);
    expect(SETUPS.map((s) => s.id)).toEqual([...SETUP_IDS]);
  });

  it.each(SETUPS.map((s) => [s.id, s] as const))("%s has its words filled", (_id, s) => {
    expect(s.words.name.length).toBeGreaterThan(0);
    expect(s.words.about.length).toBeGreaterThan(20);
    expect(s.words.qualifies.length).toBeGreaterThan(0);
    expect(s.words.howToRead.length).toBeGreaterThan(0);
    expect(s.words.rules.length).toBeGreaterThan(0);
    expect(s.triggers.length).toBeGreaterThan(0);
  });

  // The playbook shape (expert review 1.16, piece 1): a playbook is its words and its triggers. Every field that sat
  // beside them (a second summary, a research age, a report window, a confirmation, a chase limit, a sizing
  // sentence, failure signs, a code, the constants at the top of this file) went into a trigger or the words.
  it("is exactly two parts, its words and its triggers: no third part, and no field only one playbook uses", () => {
    for (const s of SETUPS) expect([s.id, Object.keys(s).sort()]).toEqual([s.id, ["id", "triggers", "words"]]);
    expect([...new Set(SETUPS.flatMap((s) => Object.keys(s.words)))].sort()).toEqual([...WORDS].sort());
    // Every field and every field inside one (what a buy expects, the floor trigger's line), by path. A value with two
    // shapes (a chart key or the average's ATR; trading days or days before the event) is one field's value, not two
    // fields; a trigger's condition is the one condition shape every trigger shares (lib/agent/triggers/condition).
    const paths = (o: object, at: string): string[] =>
      Object.entries(o).flatMap(([k, v]) => [`${at}.${k}`, ...(v && typeof v === "object" && !Array.isArray(v) && k !== "predicate" && k !== "line" && k !== "by" && k !== "to" ? paths(v, `${at}.${k}`) : [])]);
    const of = (s: (typeof SETUPS)[number]) => new Set([...paths(s.words, "words"), ...s.triggers.flatMap((t) => paths(t, "trigger"))]);
    const all = new Set(SETUPS.flatMap((s) => [...of(s)]));
    for (const p of all) expect([p, SETUPS.filter((s) => of(s).has(p)).length > 1]).toEqual([p, true]);
    expect([...all].filter((p) => p.split(".").length > 2).sort()).toEqual(["trigger.floor.closestAtr", "trigger.floor.line", "words.expects.by", "words.expects.to"]);
  });

  // Its words are exactly these, on every playbook, and the type has no other (Dave, Dec 9). The guard above checked
  // the union of the words' keys against a list, so a field four playbooks filled (the ways in, 1.16-4) passed once the
  // list was extended with it, and no test asked whether every playbook had it. Now the type itself is checked: a new
  // key on PlaybookWords fails to compile here, and each playbook's words have the five every playbook has, plus what a
  // buy expects, which only a playbook with a buy trigger can price.
  it("its words are exactly a name, what it is, what qualifies, how to read it, its rules and what a buy expects", () => {
    const noOtherKey: [Exclude<keyof PlaybookWords, (typeof WORDS)[number]>] extends [never] ? true : false = true;
    expect(noOtherKey).toBe(true);
    for (const s of SETUPS) {
      const keys = Object.keys(s.words);
      expect([s.id, keys.filter((k) => !(WORDS as readonly string[]).includes(k))]).toEqual([s.id, []]);
      expect([s.id, ["name", "about", "qualifies", "howToRead", "rules"].filter((k) => !keys.includes(k))]).toEqual([s.id, []]);
    }
  });

  it("names a playbook in words only: no code, and the name is what every screen shows", () => {
    for (const s of SETUPS) expect([s.id, /^D\d+$/.test(s.words.name), /\(D\d+\)/.test(JSON.stringify(s.words))]).toEqual([s.id, false, false]);
  });

  it("each floor trigger carries its own chart line and closest distance; no other trigger does", () => {
    for (const s of WATCHING) expect([s.id, s.triggers.filter((t) => t.floor).length]).toEqual([s.id, 0]);
    for (const s of TRADE) {
      const floors = s.triggers.filter((t) => t.floor);
      expect([s.id, floors.length, floors[0]?.action, floors[0]?.writtenOn]).toEqual([s.id, 1, "EXIT", "PROPOSAL"]);
      expect([s.id, floorOf(s) === floors[0].floor, closestAtrOf(s)]).toEqual([s.id, true, 1]);
    }
  });

  // The stop a buy gets when it names none (playbookFloor) is its playbook's chart line in code: the key its words
  // name. The words name no % of their own: the analyst's widest stop holds it (expert review 1.12-1, 1.12-6).
  const KEY_WORDS: Record<string, RegExp> = { "{swingLow}": /swing low/, "{baseLow}": /base's low/, "{gapDayLow}": /gap day's low/, "{reportDayLow}": /report day's low/, "{flagLow}": /flag's low/, "{higherLow}": /higher low/ };
  it("prices the floor only from its own words, and every condition in them is in code", () => {
    const said = SETUPS.flatMap((s) => {
      const words = s.triggers.find((t) => t.action === "EXIT" && JSON.stringify(t.predicate).includes("{sellPrice}"))?.rationale ?? "";
      const f = floorOf(s)?.line;
      if (!f) {
        expect([s.id, Object.values(KEY_WORDS).some((w) => w.test(words))]).toEqual([s.id, false]);
        return [];
      }
      // A floor with no key is one ATR under the average the playbook's buy names (or under the buy when lower).
      if (!("key" in f)) {
        expect([s.id, /^A normal day's move \(1 ATR\) under the average bought, or under the buy if that is lower/.test(words), buyAverageOf(s.triggers)]).toEqual([s.id, true, "sma50"]);
        expect([s.id, /\d+%/.test(words)]).toEqual([s.id, false]);
        return [`${s.id} 1 ATR under the average`];
      }
      expect([s.id, KEY_WORDS[f.key]?.test(words)]).toEqual([s.id, true]);
      expect([s.id, /\d+%/.test(words)]).toEqual([s.id, false]);
      return [`${s.id} ${f.key}`];
    });
    expect(said).toEqual([
      "BASE_BREAKOUT {baseLow}",
      "MOMENTUM_FLAG {flagLow}",
      "EPISODIC_PIVOT {gapDayLow}",
      "PEAD {reportDayLow}",
      "MA_PULLBACK 1 ATR under the average",
      "PRE_CATALYST {swingLow}",
      "COMPOUNDER_ACCUMULATION {swingLow}",
      "SECTOR_SELLOFF_LEADER {higherLow}",
    ]);
  });

  it("every trade playbook writes a buy of its own: no playbook is only a screen (gap g-screen-playbooks)", () => {
    for (const s of TRADE) expect({ id: s.id, buys: s.triggers.some((t) => t.action === "ENTER") }).toEqual({ id: s.id, buys: true });
  });

  it("every placeholder a template uses is defined", () => {
    for (const s of SETUPS) {
      for (const t of s.triggers) for (const p of templatePlaceholders(t.predicate)) expect(Object.keys(PLACEHOLDERS)).toContain(p);
    }
  });

  it("every playbook's setups are real setups, each once", () => {
    const ids = new Set(SETUPS.map((s) => s.id));
    for (const a of STRATEGY_ARCHETYPES) {
      expect({ playbook: a.id, unknown: a.setupIds.filter((id) => !ids.has(id)), once: new Set(a.setupIds).size === a.setupIds.length }).toEqual({ playbook: a.id, unknown: [], once: true });
    }
  });

  it("each playbook's size is its first rule, which every run that trades it reads (g-sizing-ways)", () => {
    expect(getSetup("PRE_CATALYST")?.words.rules[0]).toMatch(/^Buys half the analyst's trade size: the run-up is a bet into a yes-or-no decision/);
    // The gap playbook is half until our own gap buys show an edge (the owner's call, expert review 1.7-10).
    expect(getSetup("EPISODIC_PIVOT")?.words.rules[0]).toBe("Buys half the analyst's trade size until 20 of our own gap buys beat the market: the playbook is still proving itself here");
    expect(getSetup("COMPOUNDER_ACCUMULATION")?.words.rules[0]).toMatch(/^Buys in two equal halves/);
    for (const s of TRADE) expect([s.id, /^(Sized at|Buys half|Buys in two)/.test(s.words.rules[0])]).toEqual([s.id, true]);
  });

  it("the two playbooks that buy on a report say where the buy sits, in their own rules (expert review F1-35)", () => {
    expect(getSetup("EPISODIC_PIVOT")?.words.rules).toContain(
      "The buy sits on the gap day's high, a line the report day drew, and stays there while the stock shows whether the news holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the news to hold",
    );
    expect(getSetup("PEAD")?.words.rules[1]).toBe(
      "The buy sits on the report day's middle, a line the report day drew, and stays there while the stock shows whether the report holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the report to hold",
    );
    for (const s of SETUPS) if (!["EPISODIC_PIVOT", "PEAD"].includes(s.id)) expect([s.id, s.words.rules.some((r) => r.includes("yesterday's close"))]).toEqual([s.id, false]);
  });

  it("an analyst's setups are its own setting, in its order; none chosen = every trade playbook; an unknown id is ignored (DAV-280)", () => {
    expect(setupsForAnalyst(["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"]).map((s) => s.id)).toEqual(["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"]);
    expect(setupsForAnalyst([]).map((s) => s.id)).toEqual([...NONE_CHOSEN]);
    expect(setupsForAnalyst(["LEADER_WATCH", "BASE_BREAKOUT"]).map((s) => s.id)).toEqual(["LEADER_WATCH", "BASE_BREAKOUT"]);
    expect(setupsForAnalyst(["GONE", "PRE_CATALYST"]).map((s) => s.id)).toEqual(["PRE_CATALYST"]);
  });

  it("looks up case-insensitively and indexes all twelve", () => {
    expect(getSetup("base_breakout")?.id).toBe("BASE_BREAKOUT");
    expect(setupIndex()).toHaveLength(12);
  });

  // The watching playbooks (expert review 1.16, piece 4): every trigger asks for a look, and each way in names a trade playbook.
  it("a watching playbook's triggers only ask for a look, on a watch, priced from no chart key", () => {
    for (const s of WATCHING) {
      for (const t of s.triggers) expect([s.id, t.action, t.writtenOn, templatePlaceholders(t.predicate)]).toEqual([s.id, "REVIEW", "WATCH", []]);
    }
  });
  // A way in is a trigger (Dave, Dec 9): a Review whose reason names, by its name, the playbook the stock moves onto.
  it("a Review that is a way in names the playbook it moves onto by that playbook's name", () => {
    const names = SETUPS.map((s) => s.words.name);
    for (const s of WATCHING) {
      const ways = s.triggers.filter((t) => / move it onto /.test(t.rationale));
      expect([s.id, ways.length > 0]).toEqual([s.id, true]);
      for (const t of ways) expect([s.id, t.rationale, names.some((n) => t.rationale.includes(`onto ${n}`))]).toEqual([s.id, t.rationale, true]);
    }
  });

  // No code names one playbook for the event date (Dave, Dec 9): a playbook needs the date when its own triggers read it.
  it("a playbook needs the stock's event date when its triggers read it, the account's triggers where given", () => {
    expect(SETUPS.filter((s) => triggersReadEventDate(s.id)).map((s) => s.id)).toEqual(["PRE_CATALYST", "EVENT_WATCH"]);
    expect(triggersReadEventDate("PRE_CATALYST", [])).toBe(false);
    expect(triggersReadEventDate("BASE_BREAKOUT", SETUPS.find((s) => s.id === "PRE_CATALYST")!.triggers)).toBe(true);
    expect(triggersReadEventDate(null)).toBe(false);
  });

  it("an analyst with no playbooks chosen gets the owner's default list, by id", () => {
    expect(setupsForAnalyst([]).map((s) => s.id)).toEqual([...NONE_CHOSEN]);
    expect(setupsForAnalyst(null).map((s) => s.id)).toEqual([...NONE_CHOSEN]);
  });
});

describe("read_knowledge_library — topic 'setup'", () => {
  type Run = { execute: (a: unknown, o: unknown) => Promise<{ ok: boolean; summary: string; data: Record<string, unknown> }> };
  const tool = readKnowledgeLibrary(createToolContext({ runId: "t", userId: "u" } as never)) as unknown as Run;
  const opts = { toolCallId: "t", messages: [] };

  it("returns the index of twelve", async () => {
    const r = await tool.execute({ topic: "setup" }, opts);
    expect(r.ok).toBe(true);
    expect(r.data.count).toBe(12);
    expect(r.summary).toMatch(/^12 playbooks:/);
  });

  it("returns a full entry: the playbook's one text, the same a run on a stock reads (expert review 1.16-6)", async () => {
    const r = await tool.execute({ topic: "setup", id: "PEAD" }, opts);
    expect(r.data.found).toBe(true);
    const content = String(r.data.content);
    expect(content).toContain("Post-earnings drift (PEAD)");
    expect(content).toBe(playbookText(getSetup("PEAD")!, playbookTemplates(null, "PEAD")));
    expect(content).toContain("What qualifies a buy: Reported 1 to 3 trading days ago");
    expect(content).toContain("Its lines for a stock we watch:\n- W1 · Buy if above {reportDayMid} (the report day's middle) — The report held: above the report day's middle.");
    // A holding's lines are H1, H2…: those that come with the buy, then those written at the fill.
    expect(content).toContain("Its lines for a stock we hold:\n- H1 · Sell if below {sellPrice} (the sell price) — ");
    // No trim and no look of its own after the buy (review 1.6): the floor, then the kept 7-day clock.
    expect(content).not.toMatch(/Trim|Review 60 trading days after the buy/);
    expect(content).not.toContain('"predicate"');
    expect(content).not.toMatch(/^(Stop|Target|Trail|Time|  Condition):/m);
  });

  it("names the available setups on an unknown id", async () => {
    const r = await tool.execute({ topic: "setup", id: "NOPE" }, opts);
    expect(r.data.found).toBe(false);
    expect(String(r.data.hint)).toContain("BASE_BREAKOUT");
  });
});

describe("the pullback and the drift (HPE 2026-09-15)", () => {
  // CPA 2026-11-20: a buy that fired mid-drop was passed and stayed used up through the turn. The turn is in the trigger.
  it("the pullback's buy is the day it turns up off a rising average, and its words name only what the fire can check", () => {
    const buy = getSetup("MA_PULLBACK")!.triggers.find((t) => t.action === "ENTER")!;
    expect(buy.predicate).toEqual({
      match: "all",
      conditions: [
        { watch: "move", is: "near", value: 2, variable: "sma50" },
        { watch: "price", is: "above", variable: "sma200" },
        { watch: "move", is: "above", value: 1, variable: "prev_close" },
      ],
    });
    expect(getSetup("MA_PULLBACK")!.words.howToRead[0]).toBe("The 50-day still rising, and the pullback on below-average volume");
  });

  it("PEAD's window is in its words: what qualifies", () => {
    expect(getSetup("PEAD")!.words.qualifies[0]).toMatch(/^Reported 1 to 3 trading days ago/);
    // Past the window the stock goes to the pullback playbook: its watch clock's own reason.
    expect(getSetup("PEAD")!.triggers.find((t) => t.writtenOn === "WATCH" && t.action === "REVIEW")!.rationale).toContain("re-writes the stock on the pullback playbook");
  });
});

// One home for what a buy expects: its `expects`, shown as its own line on the Settings sheet and the Thesis tab. What
// it is never says it again in other words (Dave, Dec 9: the sheet showed the number twice, in two wordings).
describe("what a buy expects has one home", () => {
  it.each(SETUPS.filter((s) => s.words.expects).map((s) => [s.id, s] as const))("%s: what it is doesn't restate it", (_id, s) => {
    const { to, by } = s.words.expects!;
    expect(s.words.about).not.toMatch(/\bexpects?\b/i);
    if (typeof to !== "string") expect(s.words.about).not.toContain(`${to.pct}%`);
    if ("tradingDays" in by) expect(s.words.about).not.toContain(`${by.tradingDays} trading days`);
  });
});
