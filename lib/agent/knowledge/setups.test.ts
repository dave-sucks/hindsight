/**
 * setups.test.ts — the catalog is complete, and its triggers are its
 * templates (./playbook-templates, tested there): no rule a trigger carries
 * is written here in words.
 */

jest.mock("@/lib/prisma", () => ({ prisma: {} }));

import { buyAverageOf } from "./playbooks";
import {
  PLACEHOLDERS,
  setupsForAnalyst,
  SETUPS,
  SETUP_IDS,
  getSetup,
  setupIndex,
  templatePlaceholders,
} from "./setups";
import { STRATEGY_ARCHETYPES } from "./strategy-archetypes";
import { readKnowledgeLibrary } from "@/lib/agent/tools/read-knowledge-library";
import { createToolContext } from "@/lib/agent/tool-context";

describe("the setup catalog", () => {
  it("has the eight playbook setups, each code once (D6, D7, D9, D10 and D12 were deleted, expert review 1.9b–f; D14 added, 1.15)", () => {
    expect(SETUPS).toHaveLength(8);
    expect(SETUPS.map((s) => s.code)).toEqual(["D1", "D2", "D3", "D4", "D5", "D8", "D11", "D14"]);
    expect(new Set(SETUPS.map((s) => s.id)).size).toBe(8);
    expect(SETUPS.map((s) => s.id)).toEqual([...SETUP_IDS]);
  });

  it.each(SETUPS.map((s) => [s.id, s] as const))("%s has every field filled", (_id, s) => {
    expect(s.name.length).toBeGreaterThan(0);
    expect(s.summary.length).toBeGreaterThan(20);
    expect(s.researchAgeDays).toBeGreaterThan(0);
    expect(s.preconditions.length).toBeGreaterThan(0);
    expect(s.entry.confirmation.length).toBeGreaterThan(0);
    expect(s.sale.minAtr).toBeGreaterThan(0);
    expect(s.sizing.length).toBeGreaterThan(0);
    expect(s.failureSigns.length).toBeGreaterThan(0);
    expect(Array.isArray(s.triggers)).toBe(true);
  });

  it("carries no trigger rule in words: the sell price, the Trim, the trail and the time limit are its templates", () => {
    for (const s of SETUPS) {
      expect(Object.keys(s).filter((k) => ["stop", "target", "trail", "time", "manage"].includes(k))).toEqual([]);
      expect("template" in s.entry || "text" in s.entry).toBe(false);
      // No % cap of its own: how wide a stop goes is the analyst's widest stop (expert review 1.12-6).
      expect(Object.keys(s.sale).filter((k) => k !== "floor")).toEqual(["minAtr"]);
    }
  });

  // The stop a buy gets when it names none (playbookFloor) is its playbook's chart line in code: the key its words
  // name. The words name no % of their own: the analyst's widest stop holds it (expert review 1.12-1, 1.12-6).
  const KEY_WORDS: Record<string, RegExp> = { "{swingLow}": /swing low/, "{baseLow}": /base's low/, "{gapDayLow}": /gap day's low/, "{reportDayLow}": /report day's low/, "{flagLow}": /flag's low/, "{higherLow}": /higher low/ };
  it("prices the floor only from its own words, and every condition in them is in code", () => {
    const said = SETUPS.flatMap((s) => {
      const words = s.triggers.find((t) => t.action === "EXIT" && JSON.stringify(t.predicate).includes("{sellPrice}"))?.rationale ?? "";
      const f = s.sale.floor;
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

  it("every playbook writes a buy of its own: no playbook is only a screen (gap g-screen-playbooks)", () => {
    for (const s of SETUPS) expect({ id: s.id, buys: s.triggers.some((t) => t.action === "ENTER") }).toEqual({ id: s.id, buys: true });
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

  it("the playbooks that buy half say so in their rules, which every run that trades them reads (g-sizing-ways)", () => {
    expect(getSetup("PRE_CATALYST")?.rules?.[0]).toBe("Buys half: the run-up is a bet into a yes-or-no decision");
    // The gap playbook is half until our own gap buys show an edge (the owner's call, expert review 1.7-10).
    expect(getSetup("EPISODIC_PIVOT")?.rules?.[0]).toBe("Buys half until 20 of our own gap buys beat the market: the playbook is still proving itself here");
    expect(getSetup("COMPOUNDER_ACCUMULATION")?.rules?.[0]).toMatch(/^Buys in two halves/);
  });

  it("the two playbooks that buy on a report say where the buy sits, in their own rules (expert review F1-35)", () => {
    expect(getSetup("EPISODIC_PIVOT")?.rules).toContain(
      "The buy sits on the gap day's high, a line the report day drew, and stays there while the stock shows whether the news holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the news to hold",
    );
    expect(getSetup("PEAD")?.rules?.[0]).toBe(
      "The buy sits on the report day's middle, a line the report day drew, and stays there while the stock shows whether the report holds; a % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move, not for the report to hold",
    );
    for (const s of SETUPS) if (!["EPISODIC_PIVOT", "PEAD"].includes(s.id)) expect([s.id, (s.rules ?? []).some((r) => r.includes("yesterday's close"))]).toEqual([s.id, false]);
  });

  it("an analyst's setups are its own setting, in its order; none chosen = the whole catalog; an unknown id is ignored (DAV-280)", () => {
    expect(setupsForAnalyst(["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"]).map((s) => s.id)).toEqual(["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"]);
    expect(setupsForAnalyst([]).map((s) => s.id)).toEqual(SETUPS.map((s) => s.id));
    expect(setupsForAnalyst(["GONE", "PRE_CATALYST"]).map((s) => s.id)).toEqual(["PRE_CATALYST"]);
  });

  it("looks up case-insensitively and indexes all eight", () => {
    expect(getSetup("base_breakout")?.code).toBe("D1");
    expect(setupIndex()).toHaveLength(8);
  });
});

describe("read_knowledge_library — topic 'setup'", () => {
  type Run = { execute: (a: unknown, o: unknown) => Promise<{ ok: boolean; summary: string; data: Record<string, unknown> }> };
  const tool = readKnowledgeLibrary(createToolContext({ runId: "t", userId: "u" } as never)) as unknown as Run;
  const opts = { toolCallId: "t", messages: [] };

  it("returns the index of eight", async () => {
    const r = await tool.execute({ topic: "setup" }, opts);
    expect(r.ok).toBe(true);
    expect(r.data.count).toBe(8);
    expect(r.summary).toMatch(/^8 playbooks:/);
  });

  it("returns a full entry with readable content: the playbook's words, then its triggers", async () => {
    const r = await tool.execute({ topic: "setup", id: "PEAD" }, opts);
    expect(r.data.found).toBe(true);
    const content = String(r.data.content);
    expect(content).toContain("Post-earnings drift (D4)");
    expect(content).toContain("The playbook's watch triggers:\n- W1 · Buy if above {reportDayMid} (the report day's middle) — The report held: above the report day's middle.");
    // A holding's triggers are H1, H2…: those that come with the buy, then those written at the fill.
    expect(content).toContain("The triggers that come with the buy:\n- H1 · Sell if below {sellPrice} (the sell price) — ");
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
  it("the pullback's buy is the day it turns up off a rising average, and its confirmation names only what the fire can check", () => {
    const buy = getSetup("MA_PULLBACK")!.triggers.find((t) => t.action === "ENTER")!;
    expect(buy.predicate).toEqual({
      match: "all",
      conditions: [
        { watch: "move", is: "near", value: 2, variable: "sma50" },
        { watch: "price", is: "above", variable: "sma200" },
        { watch: "move", is: "above", value: 1, variable: "prev_close" },
      ],
    });
    expect(getSetup("MA_PULLBACK")!.entry.confirmation).toEqual(["The 50-day still rising", "The pullback came on below-average volume"]);
  });

  it("PEAD carries its window as data, and only PEAD does", () => {
    expect(getSetup("PEAD")!.entry.windowDays).toEqual([1, 3]);
    // Past the window the stock goes to the pullback playbook: its watch clock's own reason.
    expect(getSetup("PEAD")!.triggers.find((t) => t.writtenOn === "WATCH" && t.action === "REVIEW")!.rationale).toContain("re-writes the stock on the pullback playbook");
    expect(SETUPS.filter((s) => s.entry.windowDays).map((s) => s.id)).toEqual(["PEAD"]);
  });
});
