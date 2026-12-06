/**
 * trigger-run-reads-the-row.replay.test.ts — the trigger run reads its stock
 * the way every door reads it (step 10, docs/plans/AGENT_ARCHITECTURE.md
 * §11.6): get_theses on the ticker, the short row with the setup's decision
 * lines, the fire as the lead situation; the full row one call away. Before
 * step 10 it read the stock a second way, through its own THESIS, THE SETUP
 * and DEEP-RESEARCH EXCERPT blocks and a ladder of its own.
 *
 * Two production fires (lib/agent/__fixtures__/trigger-run-reads-2026-10.json):
 * DOCU 2026-09-28, the pullback buy at $67 on a watched stock; NVDA
 * 2026-10-08, the $236 floor on a held stock. Each goes through the real
 * get_theses execute at the moment of the fire, then the trigger run's own
 * `stockFromRead` and its prompt builder.
 */
import { PLAYBOOK_TEMPLATES } from "@/lib/agent/knowledge/playbook-templates";
import { playbookTriggerText } from "@/lib/agent/knowledge/playbooks";
import raw from "@/lib/agent/__fixtures__/trigger-run-reads-2026-10.json";
import { replayTool, thesisRow, positionRow, agentConfigRow, REPLAY_ANALYST_ID } from "@/lib/replay";
import { stockFromRead } from "@/lib/agent/system-prompts/intraday-tactical";
import { triggerRunSent } from "@/lib/agent/__fixtures__/trigger-run-sent";
import { playbookChecks } from "@/lib/agent/analyst-brief";
import { getSetup } from "@/lib/agent/knowledge/setups";
import { situationText } from "@/lib/agent/situation-skills";
import { rowForModel } from "@/lib/agent/row-for-model";
import type { Trigger } from "@/lib/agent/triggers/types";

type Fire = { now: string; price: number; thesis: Record<string, unknown> & { id: string; ticker: string; triggers: Trigger[] }; fire: { triggerId: string; at: string; price: number; summary: string }; position?: Record<string, unknown>; answer?: Record<string, unknown> };
const fx = raw as unknown as { analyst: { name: string; setupIds: string[]; maxOpenPositions: number }; docu: Fire; nvda: Fire };

/** What the trigger run's row has none of: the history, and the research sections no row sends. */
const FULL_ONLY = ["history", "recentCatalysts", "fundamentals", "latestEarnings", "catalystsAndEvents", "analystConsensus", "insiderTechnical", "researchData"];
/** Keys on every fire's row; the cases and the research summary come only when a read asks for the research (ROW_FIELDS). */
const STANDING_KEYS = ["stock", "id", "situations", "triggers", "playbook_checks", "research"];
const REVIEW_ONLY = ["bull_case", "bear_case", "snapshot"];
const shortRow = (row: Record<string, unknown>, saved: Record<string, unknown>, withIt: string[], without: string[]) => {
  for (const k of [...STANDING_KEYS, ...withIt]) expect([k, k in row]).toEqual([k, true]);
  for (const k of [...FULL_ONLY, ...REVIEW_ONLY, ...without]) expect([k, k in row]).toEqual([k, false]);
  expect(row).not.toHaveProperty("setup");
  // Not vacuous: the same read, as a full row, carries the research.
  const full = rowForModel(saved, { research: true, history: true }) as Record<string, unknown>;
  expect(full).toHaveProperty("bull_case");
};
const DELETED = ["THESIS (id:", "THE SETUP THIS PLAN WAS WRITTEN ON", "DEEP-RESEARCH EXCERPT", "CURRENT TRIGGER LADDER", "POSITION:\n"];
/** The stock's Activity is the row's `said` and nothing else; these two stocks had only fires and edits, which no agent's list carries, so the row has none. */
const saidOnce = (prompt: string, ticker: string) => {
  expect(prompt).not.toContain(`Activity on $${ticker}`);
  expect(prompt).not.toContain('"said"');
};

async function triggerRun(c: Fire) {
  const t = c.thesis;
  jest.useFakeTimers({
    now: new Date(c.now),
    doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
  try {
    const { result } = await replayTool("get-theses", "getTheses", {
      seed: {
        agentConfig: [agentConfigRow({ name: fx.analyst.name, setupIds: fx.analyst.setupIds, maxOpenPositions: fx.analyst.maxOpenPositions })],
        thesis: [
          thesisRow({
            ...t,
            // Placeholder research, so a full row would carry it and the trigger run's row is shown not to.
            scoring: { composite: 7, trendStrength: { score: 2, note: "a score note" } },
            createdAt: new Date(String(t.createdAt)),
            researchUpdatedAt: new Date(String(t.researchUpdatedAt)),
            lastReviewedAt: t.lastReviewedAt ? new Date(String(t.lastReviewedAt)) : null,
            researchRun: { agentConfigId: REPLAY_ANALYST_ID, agentConfig: { name: fx.analyst.name, setupIds: fx.analyst.setupIds } },
          }),
        ],
        position: c.position
          ? [positionRow({ ...c.position, symbol: t.ticker, status: "OPEN", direction: "LONG", openedAt: new Date(String(c.position.openedAt)) })]
          : [],
        // The fire's own line, written before the run reads the stock; and the last answer before it.
        thesisUpdate: [
          ...(c.answer ? [{ id: "u_answer", thesisId: t.id, triggerId: null, fieldChanges: {}, rationale: null, runId: "run_answer", tradeId: null, signalIds: [], positionAtTime: null, ...c.answer, timestamp: new Date(String(c.answer.timestamp)), run: { mode: c.answer.runMode } }] : []),
          { id: "u_fire", thesisId: t.id, type: "TRIGGER_FIRED", triggerId: c.fire.triggerId, summary: c.fire.summary, rationale: null, fieldChanges: {}, runId: "run_fire", priceAtTime: c.fire.price, tradeId: null, signalIds: [], positionAtTime: null, timestamp: new Date(c.fire.at), run: { mode: "INTRADAY_TACTICAL" } },
        ],
      } as never,
      args: { tickers: [t.ticker] },
      ctx: { runMode: "INTRADAY_TACTICAL", maxOpenPositions: fx.analyst.maxOpenPositions },
      quotes: { [t.ticker]: c.price },
    });
    const stock = stockFromRead(result, t.id);
    const trigger = t.triggers.find((x) => x.id === c.fire.triggerId)!;
    const prompt = triggerRunSent({
      analyst: fx.analyst,
      stock: { ticker: t.ticker, direction: String(t.direction), row: stock?.row ?? null },
      trigger,
      position: c.position ? { peakPrice: Number(c.position.peakPrice) } : null,
      fired: { price: c.fire.price },
      situations: stock?.situations ?? null,
    });
    const saved = ((result.data as { theses?: Array<Record<string, unknown>> }).theses ?? []).find((r) => r.id === t.id)!;
    return { stock, prompt, saved };
  } finally {
    jest.useRealTimers();
  }
}

describe("DOCU 2026-09-28: the pullback buy, read through get_theses", () => {
  it("the short row leads with the fire, carries the lines a fire checks for its setup and horizon and the fired buy with its id, its situation's fields, and nothing of the review clock's or the full row", async () => {
    const { stock, prompt, saved } = await triggerRun(fx.docu);
    expect(stock).not.toBeNull();
    const row = stock!.row;
    expect((row.situations as string[])[0]).toBe("Possible buy · below $67");
    expect(stock!.situations.codes[0]).toBe("BUY_FIRED");
    // A watch: what a fire checks, then the playbook's "Sell if below", the one trigger that comes with the buy the run names.
    const sale = PLAYBOOK_TEMPLATES.MA_PULLBACK.filter((t) => t.writtenOn === "PROPOSAL" && t.action === "EXIT");
    expect(row.playbook_checks).toEqual([...playbookChecks(getSetup("MA_PULLBACK")!, "decision"), ...playbookTriggerText(sale, "PROPOSAL")]);
    // A buy reads the chart numbers and the Street (the replay seeds no snapshot and no Street row, so those two are absent here), not its KPIs alone.
    // Plan checks were deleted (2026-11-13): no plan_checks line, and the writer's own read of the case waits for the review clock.
    shortRow(row, saved, ["kpis"], ["position", "plan_checks"]);
    expect((row.triggers as string[]).find((l) => l.includes(`[id ${fx.docu.fire.triggerId.slice(0, 4)}`))).toMatch(/^Buy if below \$67 · met now, the price 1\.7% under it · fired 09-28 13:30 ET/);
    expect(prompt).toContain(JSON.stringify(row, null, 2));
    expect(prompt).toContain(situationText("BUY_FIRED", false));
    expect(prompt).toContain(`(trigger ${fx.docu.fire.triggerId.slice(0, 4)}).`);
    for (const name of DELETED) expect([name, prompt.includes(name)]).toEqual([name, false]);
    saidOnce(prompt, "DOCU");
  });
});

describe("NVDA 2026-10-08: the $236 floor on a held stock, read through get_theses", () => {
  it("the short row leads with the sale, carries the position, the PEAD lines and the fired floor with its id, its situation's fields, and nothing of the review clock's or the full row", async () => {
    const { stock, prompt, saved } = await triggerRun(fx.nvda);
    expect(stock).not.toBeNull();
    const row = stock!.row;
    expect((row.situations as string[])[0]).toBe("Possible sell · below $236");
    expect(row.position).toBe("33 sh at $218.23 → $234.24 (+7.3%), worth $7,730, 7.7% of the account; bought Aug 31, 37 days ago; high since we bought $242.51, now 3.4% under it");
    // A holding: its triggers are on the stock. What confirms a buy stays, worded for an add too: the playbooks' adds lean on it.
    expect(row.playbook_checks).toEqual(playbookChecks(getSetup("PEAD")!, "holding"));
    expect((row.playbook_checks as string[])[0]).toMatch(/^Confirm a buy or an add by: /);
    expect((row.playbook_checks as string[])[1]).toMatch(/^Failure looks like: /);
    // A sale signal reads the position and the KPIs, not the Street or the writer's dated read.
    shortRow(row, saved, ["position", "kpis"], []);
    expect((row.triggers as string[]).find((l) => l.includes(`[id ${fx.nvda.fire.triggerId.slice(0, 4)}`))).toMatch(/^Sell if below \$236 · met now, the price 0\.7% under it · fired 10-08 13:31 ET/);
    expect(prompt).toContain(JSON.stringify(row, null, 2));
    expect(prompt).toContain(situationText("SALE_FIRED", true));
    expect(prompt).toContain(`(trigger ${fx.nvda.fire.triggerId.slice(0, 4)}).`);
    for (const name of DELETED) expect([name, prompt.includes(name)]).toEqual([name, false]);
    saidOnce(prompt, "NVDA");
  });
});
