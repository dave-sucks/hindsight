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
  it("has the eight playbook setups, each code once (D6, D7, D10 and D12 were deleted, expert review 1.9c–f)", () => {
    expect(SETUPS).toHaveLength(8);
    expect(SETUPS.map((s) => s.code)).toEqual(["D1", "D2", "D3", "D4", "D5", "D8", "D9", "D11"]);
    expect(new Set(SETUPS.map((s) => s.id)).size).toBe(8);
    expect(SETUPS.map((s) => s.id)).toEqual([...SETUP_IDS]);
  });

  it.each(SETUPS.map((s) => [s.id, s] as const))("%s has every field filled", (_id, s) => {
    expect(s.name.length).toBeGreaterThan(0);
    expect(s.summary.length).toBeGreaterThan(20);
    expect(s.horizons.length).toBeGreaterThan(0);
    expect(s.preconditions.length).toBeGreaterThan(0);
    expect(s.entry.confirmation.length + (s.entry.entryVia?.length ?? 0)).toBeGreaterThan(0);
    expect(s.sale.minAtr).toBeGreaterThan(0);
    expect(s.riskMultiplier).toBeGreaterThan(0);
    expect(s.sizing.length).toBeGreaterThan(0);
    expect(s.failureSigns.length).toBeGreaterThan(0);
    expect(Array.isArray(s.triggers)).toBe(true);
  });

  it("carries no trigger rule in words: the sell price, the Trim, the trail and the time limit are its templates", () => {
    for (const s of SETUPS) {
      expect(Object.keys(s).filter((k) => ["stop", "target", "trail", "time", "manage"].includes(k))).toEqual([]);
      expect("template" in s.entry || "text" in s.entry).toBe(false);
      expect(Object.keys(s.sale).filter((k) => k !== "floor" && k !== "maxPctOn")).toEqual(["maxPct", "minAtr"]);
    }
  });

  // The floor a buy gets when it names none (playbookFloor) is its floor's words in code: the key they name, the
  // most % they allow, the other level they take when it is higher. Each is pinned to the words, and each condition
  // in words with a key is in code.
  const KEY_WORDS: Record<string, RegExp> = { "{swingLow}": /swing low/, "{baseLow}": /base's low/, "{gapDayLow}": /gap day's low/, "{reportDayLow}": /report day's low/, "{flagLow}": /flag's low/ };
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
        expect([s.id, /^1 ATR under the average bought, or under the buy if that is lower/.test(words), buyAverageOf(s.triggers)]).toEqual([s.id, true, "sma50"]);
        const most = words.match(/at most (\d+)%/);
        expect([s.id, f.maxPct ?? null]).toEqual([s.id, most ? Number(most[1]) : null]);
        return [`${s.id} 1 ATR under the average${f.maxPct != null ? ` at most ${f.maxPct}%` : ""}`];
      }
      expect([s.id, KEY_WORDS[f.key]?.test(words)]).toEqual([s.id, true]);
      const max = words.match(/(?:never more than|at most) (\d+)%/);
      expect([s.id, f.maxPct ?? null]).toEqual([s.id, max ? Number(max[1]) : null]);
      const pctOr = words.match(/or (\d+)% under the buy, whichever is higher/);
      expect([s.id, f.orHigher ?? null]).toEqual([s.id, pctOr ? { pctUnder: Number(pctOr[1]) } : null]);
      return [`${s.id} ${f.key}${f.maxPct != null ? ` at most ${f.maxPct}%` : ""}${f.orHigher ? ` or ${JSON.stringify(f.orHigher)}` : ""}`];
    });
    expect(said).toEqual([
      'BASE_BREAKOUT {baseLow} or {"pctUnder":8}',
      'MOMENTUM_FLAG {flagLow} or {"pctUnder":8}',
      "EPISODIC_PIVOT {gapDayLow}",
      'PEAD {reportDayLow} or {"pctUnder":8}',
      "MA_PULLBACK 1 ATR under the average at most 8%",
      "PRE_CATALYST {swingLow}",
      "COMPOUNDER_ACCUMULATION {swingLow} at most 15%",
    ]);
  });

  it("every SCREEN names the ENTRY setups it is entered through", () => {
    for (const s of SETUPS.filter((x) => x.role === "SCREEN")) {
      expect(s.entry.entryVia?.length).toBeGreaterThan(0);
      for (const via of s.entry.entryVia ?? []) expect(getSetup(via)?.role).toBe("ENTRY");
    }
  });

  it("every placeholder a template uses is defined", () => {
    for (const s of SETUPS) {
      for (const t of s.triggers) for (const p of templatePlaceholders(t.predicate)) expect(Object.keys(PLACEHOLDERS)).toContain(p);
    }
  });

  it("every screen a playbook lists has a setup it enters through in the same list", () => {
    const byId = new Map(SETUPS.map((s) => [s.id, s]));
    for (const a of STRATEGY_ARCHETYPES) {
      const stranded = a.setupIds.filter((id) => byId.get(id)?.role === "SCREEN" && !byId.get(id)!.entry.entryVia?.some((via) => a.setupIds.includes(via)));
      expect({ playbook: a.id, stranded }).toEqual({ playbook: a.id, stranded: [] });
    }
  });

  it("every playbook's setups are real setups, each once", () => {
    const ids = new Set(SETUPS.map((s) => s.id));
    for (const a of STRATEGY_ARCHETYPES) {
      expect({ playbook: a.id, unknown: a.setupIds.filter((id) => !ids.has(id)), once: new Set(a.setupIds).size === a.setupIds.length }).toEqual({ playbook: a.id, unknown: [], once: true });
    }
  });

  it("binary catalysts risk half (DAV-245 ruling 2)", () => {
    expect(getSetup("PRE_CATALYST")?.riskMultiplier).toBe(0.5);
    // The gap playbook is half until our own gap buys show an edge (the owner's call, expert review 1.7-10).
    expect(getSetup("EPISODIC_PIVOT")?.riskMultiplier).toBe(0.5);
    for (const s of SETUPS.filter((x) => x.id !== "PRE_CATALYST" && x.id !== "EPISODIC_PIVOT")) expect(s.riskMultiplier).toBe(1);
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
    expect(content).not.toMatch(/Trim|Review 60 days after the buy/);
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
