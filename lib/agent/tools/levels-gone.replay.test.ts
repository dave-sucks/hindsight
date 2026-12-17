/**
 * levels-gone.replay.test.ts — a stock has triggers and nothing else
 * (2026-11-16). HTFL (a watch) and MU (a holding), as production held them,
 * still carrying the three old level columns the drop migration removes:
 * get_theses' stock on the screen (its table row and its thesis) and the
 * text the model reads, and update_thesis' card, show the triggers'
 * sentences and what we paid, and never entry / target / stop.
 */
import fx from "@/lib/agent/__fixtures__/levels-gone-htfl-mu-2026-11-16.json";
import { replayTool, thesisRow, positionRow, openingOrderRow, agentConfigRow } from "@/lib/replay";
import type { StockTableRow } from "@/lib/agent/stock-table";

type Fx = { id: string; ticker: string; status: string; direction: string; horizon: string; setupId: string; analystId: string; oldColumns: Record<string, number | null>; triggers: unknown[] };
const htfl = fx.htfl as unknown as Fx;
const mu = fx.mu as unknown as Fx & { position: Record<string, unknown> };

const rowOf = (t: Fx) =>
  thesisRow({
    id: t.id, ticker: t.ticker, status: t.status, direction: t.direction, horizon: t.horizon, setupId: t.setupId,
    triggers: t.triggers, analystId: t.analystId,
    // The columns still sit on the production rows until the drop migration; nothing may read them.
    ...t.oldColumns,
  });
const seed = (analystId: string) => ({
  agentConfig: [agentConfigRow({ id: analystId })],
  thesis: [rowOf(htfl), rowOf(mu)].filter((t) => (t.researchRun as { agentConfigId: string }).agentConfigId === analystId),
  position: [positionRow({ ...mu.position, symbol: "MU", analystId: mu.analystId, openedAt: new Date(mu.position.openedAt as string) })],
  // Its opening order names its thesis, as every position's does (the one link, lib/trading/position-thesis.ts).
  order: [openingOrderRow(positionRow({ ...mu.position, symbol: "MU", analystId: mu.analystId, openedAt: new Date(mu.position.openedAt as string) }), mu.id)],
});

const OLD_KEYS = /entry_?price|target_?price|stop_?loss/i;

async function read(t: Fx) {
  const args = { tickers: [t.ticker] };
  const { result, crashed } = await replayTool("get-theses", "getTheses", { seed: seed(t.analystId), args, ctx: { analystId: t.analystId, runEnvironment: "LIVE" }, quotes: fx.quotes });
  if (crashed) throw new Error(JSON.stringify(result).slice(0, 2000));
  // Imported in a registry of its own: a plain import here would leak into the next replay's modules.
  let mod!: typeof import("@/lib/agent/tools/get-theses");
  await jest.isolateModulesAsync(async () => {
    jest.doMock("@/lib/prisma", () => ({ prisma: {} }));
    mod = await import("@/lib/agent/tools/get-theses");
  });
  // The screen's one list: the stock's table row, with its thesis beside it (a read by name is full).
  const stock = ((result.data as { stocks?: { rows: StockTableRow[] } }).stocks?.rows ?? []).find((r) => r.ticker === t.ticker)!;
  // What the model's text is written from (thesesText): the read at its depth.
  const model = mod.thesesForModel(result.data as Record<string, unknown>, args as never);
  return { stock, model, screen: result.data };
}

/** The stock's own triggers, each its sentence, off its thesis; and what we paid, off its position. */
const saysOf = (stock: StockTableRow) => ((stock.thesis?.triggers ?? []) as Array<{ says?: string }>).map((x) => x.says);
const paidOf = (stock: StockTableRow) => (stock.thesis?.position as { avgCost?: number } | null | undefined)?.avgCost ?? null;
const oldKeysOn = (stock: StockTableRow) => [...Object.keys(stock), ...Object.keys(stock.thesis ?? {})].filter((k) => OLD_KEYS.test(k));

async function save(t: Fx) {
  const { result, crashed } = await replayTool("update-thesis", "updateThesis", {
    seed: seed(t.analystId),
    args: { thesis_id: t.id, rationale: `Reviewed ${t.ticker}: the triggers stand as written, nothing in the business has changed since the last look.` },
    ctx: { analystId: t.analystId, runMode: "MORNING_PLAN", runEnvironment: "LIVE" },
    quotes: fx.quotes,
  });
  if (crashed) throw new Error(JSON.stringify(result).slice(0, 2000));
  return (result.data as { card: Record<string, unknown> }).card;
}

describe("HTFL, a watch: its triggers as their sentences, and no level of ours", () => {
  it("the get_theses stock on the screen", async () => {
    const { stock } = await read(htfl);
    expect(saysOf(stock)).toEqual([
      "Buy if above $51.94 · only on the close",
      "Stop watching if below $46.50 · only on the close",
      "Review if above $60.56",
    ]);
    expect(paidOf(stock)).toBeNull();
    expect(oldKeysOn(stock)).toEqual([]);
  });

  it("the get_theses row the model reads, and the screen's row", async () => {
    const { model, screen } = await read(htfl);
    expect(JSON.stringify(model)).not.toMatch(OLD_KEYS);
    expect(JSON.stringify(model)).toContain("Buy if above $51.94 · only on the close");
    expect(JSON.stringify(screen)).not.toMatch(/"(entryPrice|targetPrice|stopLoss)"/);
  });

  it("the update_thesis card", async () => {
    const card = await save(htfl);
    expect(card.triggers).toEqual([
      "Buy if above $51.94 · only on the close",
      "Stop watching if below $46.50 · only on the close",
      "Review if above $60.56",
    ]);
    expect(card.paid).toBeNull();
    expect(Object.keys(card).filter((k) => OLD_KEYS.test(k))).toEqual([]);
  });
});

describe("MU, a holding: its triggers as their sentences, and what we paid", () => {
  it("the get_theses stock on the screen", async () => {
    const { stock } = await read(mu);
    expect(saysOf(stock)).toEqual(expect.arrayContaining(["Sell if below $804", "Review if below $878", "Review every 30 days"]));
    expect(paidOf(stock)).toBe(911.415);
    expect(oldKeysOn(stock)).toEqual([]);
  });

  it("the get_theses row the model reads says the gain off the position, never a cached entry", async () => {
    const { model, screen } = await read(mu);
    const text = JSON.stringify(model);
    expect(text).not.toMatch(OLD_KEYS);
    expect(text).toContain("Shares: 11");
    // What we paid is get_positions'; the row says the shares and the gain from it.
    expect(text).not.toContain("Cost:");
    expect(text).toMatch(/Gain: [+-][\d.]+%/);
    expect(text).toContain("Sell if below $804");
    expect(JSON.stringify(screen)).not.toMatch(/"(entryPrice|targetPrice|stopLoss)"/);
  });

  it("the update_thesis card", async () => {
    const card = await save(mu);
    expect(card.triggers).toEqual(expect.arrayContaining(["Sell if below $804"]));
    expect(card.paid).toBe(911.415);
    expect(Object.keys(card).filter((k) => OLD_KEYS.test(k))).toEqual([]);
  });
});
