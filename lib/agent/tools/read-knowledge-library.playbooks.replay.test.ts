/**
 * The playbooks the builder reads carry no stops, targets, sizes or shorts.
 *
 * The live PEAD Specialist's strategy (production, 2026-10-27) still says
 * "Stop at -8% from entry or a reversal candle with volume." — copied word
 * for word from the earnings-drift playbook, and wrong against the account's
 * 6% rules. The setups, the settings and the account own those numbers now;
 * a playbook that restates them hands every new analyst a strategy that
 * argues with its own sell rules.
 */

import { replayTool } from "@/lib/replay";
import { BUILDER_SYSTEM_PROMPT } from "@/lib/agent/modes";
import { editorConfigSchema as configSchema } from "@/lib/agent/tools/suggest-config";

const LIVE_PEAD_STOP = "Stop at -8% from entry or a reversal candle with volume.";

async function read(args: Record<string, unknown>) {
  const { result } = await replayTool("read-knowledge-library", "readKnowledgeLibrary", { args });
  return result.data as { index?: Array<{ id: string }>; content?: string };
}

it("the earnings-drift playbook no longer hands out the stop the live PEAD copied", async () => {
  const { content } = await read({ topic: "archetype", id: "EARNINGS_DRIFT" });
  expect(content).not.toContain(LIVE_PEAD_STOP);
  expect(content).toContain("Direction: Long");
  expect(content).toContain("long only");
});

it("a playbook says what it comes with: the playbooks by name and id, slots and fence suggest_config fills in", async () => {
  const { SETUPS, setupsForAnalyst: none } = jest.requireActual<typeof import("@/lib/agent/knowledge/setups")>("@/lib/agent/knowledge/setups");
  const titled = (ids: string[]) => ids.map((id) => SETUPS.find((s) => s.id === id)!).map((s) => `${s.words.name} (${s.id})`).join(", ");
  const { content } = await read({ topic: "archetype", id: "EARNINGS_DRIFT" });
  expect(content).toContain(`playbooks: ${titled(["PEAD", "EPISODIC_PIVOT", "MA_PULLBACK"])} (the first is its signature)`);
  // None chosen: the eight such an analyst trades, named the same way (ER-150 final review, item 10: it said "the whole catalog").
  const value = (await read({ topic: "archetype", id: "DEEP_VALUE" })).content!;
  expect(value).toContain(`playbooks: ${titled(none([]).map((s) => s.id))}\n`);
  expect(value).not.toContain("the whole catalog");
  expect(content).toContain("stocks held at once: 6");
  expect(content).toContain("market cap: $200,000,000–any (the sectors are the owner's choice)");
  expect(content).not.toContain("Universe hints");
});

it("no playbook restates a stop, target, size or short, and none needs options data or a same-day close", async () => {
  const { index } = await read({ topic: "archetype" });
  expect(index!.map((a) => a.id)).not.toEqual(expect.arrayContaining(["UNUSUAL_OPTIONS"]));
  expect(index!.map((a) => a.id)).not.toEqual(expect.arrayContaining(["INTRADAY_MOMENTUM_SCALPER"]));
  for (const { id } of index!) {
    const { content } = await read({ topic: "archetype", id });
    expect({ id, content }).toMatchObject({ content: expect.stringContaining("Direction: Long") });
    for (const said of [/\bStop\b/, /Target:/, /Position size/, /of portfolio/, /\bsize down\b/, /for shorts/, /flatten/, /Hold durations:.*Day/]) {
      expect({ id, said: said.source, found: said.test(content!) }).toMatchObject({ found: false });
    }
  }
});

it("the builder asks no direction and offers no paper-era sizes or stops", () => {
  for (const said of ["LONG / SHORT / BOTH", "$500 learning", "stop philosophy", "BUILDER CONFIG DEFAULTS", "DAY / SWING / POSITION"]) {
    expect({ said, found: BUILDER_SYSTEM_PROMPT.includes(said) }).toMatchObject({ found: false });
  }
});

it("a same-day hold no longer throws away the watchlist", () => {
  const cfg = configSchema.parse({
    name: "x", analystPrompt: "x", directionBias: "LONG", sectors: [], tradeSize: 5000, maxOpenPositions: 5,
    watchlist: [{ symbol: "NVDA", reason: "named by the owner" }],
  });
  expect(cfg.watchlist).toEqual([{ symbol: "NVDA", reason: "named by the owner" }]);
});

it("a situation is read by its name on the stock's row, in any case, or by its code", async () => {
  const { situationText } = jest.requireActual<typeof import("@/lib/agent/situation-skills")>("@/lib/agent/situation-skills");
  const byName = await read({ topic: "situation", id: "Possible sell" });
  expect(byName.content).toBe(situationText("SALE_FIRED", null));
  expect((await read({ topic: "situation", id: "possible sell" })).content).toBe(byName.content);
  expect((await read({ topic: "situation", id: "SALE_FIRED" })).content).toBe(byName.content);
  // A name it doesn't know gets the list.
  const unknown = await read({ topic: "situation", id: "Nothing like it" });
  expect(unknown.content).toBeUndefined();
  expect(unknown.index?.length).toBeGreaterThan(5);
});

describe("the model reads an entry once, as its one text (ER-150)", () => {
  it("the library has no playbook topic: a playbook is get_playbooks' (ER-189)", async () => {
    const { loaded } = await replayTool("read-knowledge-library", "readKnowledgeLibrary", { args: { topic: "archetype" } });
    type Made = { description?: string; inputSchema: { safeParse: (v: unknown) => { success: boolean } } };
    const make = (loaded as { readKnowledgeLibrary: (c: unknown) => Made }).readKnowledgeLibrary;
    for (const runMode of ["PRINCIPAL_CHAT", "BUILDER"]) {
      const tool = make({ runId: "r", userId: "u", accountId: "a", runMode });
      expect([runMode, tool.inputSchema.safeParse({ topic: "setup" }).success]).toEqual([runMode, false]);
      expect([runMode, /playbook/i.test(tool.description ?? "")]).toEqual([runMode, false]);
    }
  });

  it("the builder's archetype list carries each one's tagline, which it offers the owner as the choice (ER-150)", async () => {
    const { archetypeIndex } = jest.requireActual<typeof import("@/lib/agent/knowledge/strategy-archetypes")>("@/lib/agent/knowledge/strategy-archetypes");
    const { modelSaw } = await replayTool("read-knowledge-library", "readKnowledgeLibrary", { args: { topic: "archetype" } });
    expect(modelSaw).toBe(archetypeIndex().map((a) => `- ${a.name} (${a.id}): ${a.tagline}`).join("\n"));
    expect(BUILDER_SYSTEM_PROMPT).toContain("its tagline from the index");
  });

  it("a list is the one table on the run page, a row per entry by its name, the same entries the model reads as lines with their ids (ER-150 review)", async () => {
    const { archetypeIndex } = jest.requireActual<typeof import("@/lib/agent/knowledge/strategy-archetypes")>("@/lib/agent/knowledge/strategy-archetypes");
    const { result } = await replayTool("read-knowledge-library", "readKnowledgeLibrary", { args: { topic: "archetype" } });
    const [table] = (result.data as { items: Array<{ kind: string; columns: string[]; rows: Array<{ cells: string[] }> }> }).items;
    expect(table.kind).toBe("table");
    expect(table.columns).toEqual(["Archetype", "What it is"]);
    // The page names an entry by its name; the id is the model's (its line).
    expect(table.rows.map((r) => r.cells)).toEqual(archetypeIndex().map((a) => [a.name, a.tagline]));
    const situations = await replayTool("read-knowledge-library", "readKnowledgeLibrary", { args: { topic: "situation" } });
    expect((situations.result.data as { items: Array<{ columns: string[] }> }).items[0].columns).toEqual(["Situation"]);
  });

  it("an id it doesn't know says so, then lists the ones it does", async () => {
    const { modelSaw } = await replayTool("read-knowledge-library", "readKnowledgeLibrary", { args: { topic: "situation", id: "Nothing like it" } });
    expect(String(modelSaw).split("\n")[0]).toBe("Unknown situation: Nothing like it");
  });
});
