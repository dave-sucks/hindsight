/**
 * trigger-run-reads-the-row.replay.test.ts — the trigger run reads its stock
 * the way every door reads it (step 10, docs/plans/AGENT_ARCHITECTURE.md
 * §11.6): get_stocks on the ticker, at a row's depth since Dec 10 (ER-139,
 * docs/plans/TOOLS.md §2): no trigger reasons, no bear case, no raw
 * log; the rest is get_stocks by name. The fire is the lead situation. Before
 * step 10 it read the stock a second way, through its own THESIS, THE SETUP
 * and DEEP-RESEARCH EXCERPT blocks and a ladder of its own.
 *
 * Two production fires (lib/agent/__fixtures__/trigger-run-reads-2026-10.json):
 * DOCU 2026-09-28, the pullback buy at $67 on a watched stock; NVDA
 * 2026-10-08, the $236 floor on a held stock. Each goes through the real
 * get_stocks execute at the moment of the fire, then the trigger run's own
 * `stockFromRead` and its prompt builder.
 */
import raw from "@/lib/agent/__fixtures__/trigger-run-reads-2026-10.json";
import { replayTool, thesisRow, positionRow, openingOrderRow, agentConfigRow, REPLAY_ANALYST_ID } from "@/lib/replay";
import { stockFromRead } from "@/lib/agent/system-prompts/intraday-tactical";
import { triggerRunSent } from "@/lib/agent/__fixtures__/trigger-run-sent";
import { situationText } from "@/lib/agent/situation-skills";
import { rowForModel, rowText } from "@/lib/agent/row-for-model";
import { thesesIn } from "@/lib/agent/stock-table";
import type { Trigger } from "@/lib/agent/triggers/types";

type Fire = { now: string; price: number; thesis: Record<string, unknown> & { id: string; ticker: string; triggers: Trigger[] }; fire: { triggerId: string; at: string; price: number; summary: string }; position?: Record<string, unknown>; answer?: Record<string, unknown> };
const fx = raw as unknown as { analyst: { name: string; setupIds: string[]; maxOpenPositions: number }; docu: Fire; nvda: Fire };

/** What no row sends: the research sections the Writer stopped writing. */
const NEVER = ["recentCatalysts", "fundamentals", "latestEarnings", "catalystsAndEvents", "analystConsensus", "insiderTechnical", "researchData", "snapshot"];
/** Keys on every fire's row (ROW_FIELDS at a row's depth). */
const STANDING_KEYS = ["stock", "id", "situations", "triggers", "research"];
/** What a row leaves for the read by name (ROW_FIELDS' `full`). */
const IN_FULL_ONLY = ["company", "bear_case", "history"];
const rowDepth = (row: Record<string, unknown>, saved: Record<string, unknown>, fired: string, withIt: string[], without: string[]) => {
  for (const k of [...STANDING_KEYS, ...withIt]) expect([k, k in row]).toEqual([k, true]);
  for (const k of [...NEVER, ...IN_FULL_ONLY, ...without]) expect([k, k in row]).toEqual([k, false]);
  expect(row).not.toHaveProperty("setup");
  // The row builder's at a row's depth, field for field: only the trigger that fired carries its reason.
  const atRow = rowForModel(saved, { depth: "row" }) as Record<string, unknown>;
  for (const k of Object.keys(atRow)) expect([k, row[k]]).toEqual([k, atRow[k]]);
  expect((row.triggers as string[]).filter((l) => / · ".*" \[id /.test(l)).map((l) => l.slice(-5, -1))).toEqual([fired.slice(0, 4)]);
};
const DELETED = ["THESIS (id:", "THE SETUP THIS PLAN WAS WRITTEN ON", "DEEP-RESEARCH EXCERPT", "CURRENT TRIGGER LADDER", "POSITION:\n"];
/** The stock's Activity is the row's `said` and nothing else; these two stocks had only fires and edits, which no agent's list carries, so the row has none. */
const saidOnce = (prompt: string, ticker: string) => {
  expect(prompt).not.toContain(`Activity on $${ticker}`);
  expect(prompt).not.toContain('"said"');
};

async function triggerRun(c: Fire) {
  const t = c.thesis;
  const held = c.position ? positionRow({ ...c.position, symbol: t.ticker, status: "OPEN", direction: "LONG", openedAt: new Date(String(c.position.openedAt)) }) : null;
  jest.useFakeTimers({
    now: new Date(c.now),
    doNotFake: ["hrtime", "nextTick", "performance", "queueMicrotask", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"],
  });
  try {
    const { result } = await replayTool("get-stocks", "getStocks", {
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
        position: held ? [held] : [],
        // Its opening order names its thesis, as every position's does (the one link, lib/trading/position-thesis.ts).
        order: held ? [openingOrderRow(held, String(t.id))] : [],
        // The fire's own line, written before the run reads the stock; and the last answer before it.
        thesisUpdate: [
          ...(c.answer ? [{ id: "u_answer", thesisId: t.id, triggerId: null, fieldChanges: {}, rationale: null, runId: "run_answer", tradeId: null, signalIds: [], positionAtTime: null, ...c.answer, timestamp: new Date(String(c.answer.timestamp)), run: { mode: c.answer.runMode } }] : []),
          { id: "u_fire", thesisId: t.id, type: "TRIGGER_FIRED", triggerId: c.fire.triggerId, summary: c.fire.summary, rationale: null, fieldChanges: {}, runId: "run_fire", priceAtTime: c.fire.price, tradeId: null, signalIds: [], positionAtTime: null, timestamp: new Date(c.fire.at), run: { mode: "INTRADAY_TACTICAL" } },
        ],
      } as never,
      args: { tickers: [t.ticker], detail: "row" },
      ctx: { runMode: "INTRADAY_TACTICAL", maxOpenPositions: fx.analyst.maxOpenPositions },
      quotes: { [t.ticker]: c.price },
    });
    const stock = stockFromRead(result, t.id, "row");
    const trigger = t.triggers.find((x) => x.id === c.fire.triggerId)!;
    const prompt = triggerRunSent({
      analyst: fx.analyst,
      stock: { ticker: t.ticker, direction: String(t.direction), row: stock?.row ?? null },
      trigger,
      position: c.position ? { peakPrice: Number(c.position.peakPrice) } : null,
      fired: { price: c.fire.price },
      situations: stock?.situations ?? null,
    });
    const saved = (thesesIn(result.data) as unknown as Array<Record<string, unknown>>).find((r) => r.id === t.id)!;
    return { stock, prompt, saved, read: result };
  } finally {
    jest.useRealTimers();
  }
}

describe("DOCU 2026-09-28: the pullback buy, read through get_stocks", () => {
  it("the row leads with the fire, carries the fired buy with its id and its situation's fields, leaves the playbook's checks to the read in full, and nothing of the review clock's", async () => {
    const { stock, prompt, saved } = await triggerRun(fx.docu);
    expect(stock).not.toBeNull();
    const row = stock!.row;
    expect((row.situations as string[])[0]).toBe("Possible buy · below $67");
    expect(stock!.situations.codes[0]).toBe("BUY_FIRED");
    // The row names its playbook and carries none of its text, in full too: how to read it and its "Sell if below" are the
    // playbook's block, sent with the run (ER-150).
    for (const k of ["playbook_checks", "setup"]) expect([k, k in rowForModel(saved)]).toEqual([k, false]);
    // A buy reads the chart numbers and the Street (the replay seeds no snapshot and no Street row, so those two are absent here), not its KPIs alone.
    // Plan checks were deleted (2026-11-13): no plan_checks line, and the writer's own read of the case waits for the review clock.
    rowDepth(row, saved, fx.docu.fire.triggerId, ["kpis"], ["position", "plan_checks"]);
    expect((row.triggers as string[]).find((l) => l.includes(`[id ${fx.docu.fire.triggerId.slice(0, 4)}`))).toMatch(/^Buy if below \$67 · met now, the price 1\.7% under it · fired 09-28 13:30 ET/);
    expect(prompt).toContain(rowText(row));
    expect(prompt).toContain(situationText("BUY_FIRED", false));
    expect(prompt).toContain(`(trigger ${fx.docu.fire.triggerId.slice(0, 4)}).`);
    for (const name of DELETED) expect([name, prompt.includes(name)]).toEqual([name, false]);
    // The reason is on the row, so the fire's message leaves it out.
    expect(prompt.split("Pullback to the rising 20-day: the plan's buy level.")).toHaveLength(2);
    saidOnce(prompt, "DOCU");
  });
});

describe("NVDA 2026-10-08: the $236 floor on a held stock, read through get_stocks", () => {
  it("the row leads with the sale, carries the fired floor with its id beside the table line's position, its situation's fields, leaves the PEAD lines to the read in full, and nothing of the review clock's", async () => {
    const { stock, prompt, saved, read } = await triggerRun(fx.nvda);
    expect(stock).not.toBeNull();
    const row = stock!.row;
    expect((row.situations as string[])[0]).toBe("Possible sell · below $236");
    // The position is the stock's table line's, which the stock's get_stocks read prints above the row:
    // the row says it no second time (positions design, PR 7b).
    expect("position" in row).toBe(false);
    // On the table line, one fact a cell: the shares, what we paid, the gain, then the rest of the position.
    const line = (read.data as { stocks: { rows: Array<Record<string, unknown>> } }).stocks.rows.find((r) => r.ticker === "NVDA")!;
    expect([line.shares, line.cost, Math.round((line.gainPct as number) * 10) / 10]).toEqual(["33", 218.2259, 7.3]);
    expect(line.position).toMatch(/^worth \$7,730 \(/);
    // A holding: its triggers are on the stock; how to read its playbook is the playbook's block, not the row's (ER-150).
    const full = rowForModel(saved) as Record<string, unknown>;
    for (const k of ["playbook_checks", "setup"]) expect([k, k in full]).toEqual([k, false]);
    // A sale signal reads the position and the KPIs, not the Street or the writer's dated read.
    rowDepth(row, saved, fx.nvda.fire.triggerId, ["kpis"], ["position", "watched"]);
    expect((row.triggers as string[]).find((l) => l.includes(`[id ${fx.nvda.fire.triggerId.slice(0, 4)}`))).toMatch(/^Sell if below \$236 · met now, the price 0\.7% under it · the floor: at it the position keeps \$587 of gain, 0\.6% of the account · fired 10-08 13:31 ET/);
    expect(prompt).toContain(rowText(row));
    expect(prompt).toContain(situationText("SALE_FIRED", true));
    expect(prompt).toContain(`(trigger ${fx.nvda.fire.triggerId.slice(0, 4)}).`);
    for (const name of DELETED) expect([name, prompt.includes(name)]).toEqual([name, false]);
    saidOnce(prompt, "NVDA");
  });
});
