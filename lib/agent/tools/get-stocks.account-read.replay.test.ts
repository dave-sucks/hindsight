/**
 * get-stocks.account-read.replay.test.ts — the read with no analyst, the chat's
 * account-wide view since step 10 (docs/plans/AGENT_ARCHITECTURE.md §11.6).
 *
 * Before this, the read's loaders keyed everything on the reader's analyst, so
 * with none: a stock inherited no analyst or account rules, a held stock took
 * whichever analyst's position on that ticker was newest, pending buys were
 * never seen, one analyst's passed thesis could mark another analyst's live
 * one superseded, the read stopped at 25 stocks without saying so, and no row
 * said whose it was. Each stock now resolves with its own analyst.
 *
 * Two analysts both hold NVDA; the PEAD one carries a trail rule its stocks
 * inherit and a buy awaiting approval on MU; the Compounder passed on NVDA
 * after the PEAD one bought it. Through the real get_stocks execute.
 */
import { replayTool, thesisRow, positionRow, openingOrderRow, agentConfigRow, REPLAY_USER_ID } from "@/lib/replay";
import { thesesIn } from "@/lib/agent/stock-table";
import { stockReaders } from "./__fixtures__/stock-readers";

const PEAD = "an_pead";
const COMP = "an_comp";
const days = (n: number) => new Date(Date.now() - n * 86_400_000);
const onAnalyst = (id: string, name: string) => ({ agentConfigId: id, agentConfig: { name, setupIds: [] } });
const trail = { id: "pead_trail", action: "EXIT", predicate: { watch: "move", is: "below", value: 12, variable: "peak" }, rationale: "The analyst's trail."};

function seed() {
  const nvdaPead = positionRow({ id: "p_nvda_pead", analystId: PEAD, symbol: "NVDA", quantity: 10, avgCost: 200, peakPrice: 260, openedAt: days(30) });
  const nvdaComp = positionRow({ id: "p_nvda_comp", analystId: COMP, symbol: "NVDA", quantity: 5, avgCost: 150, peakPrice: 260, openedAt: days(50) });
  return {
    agentConfig: [
      agentConfigRow({ id: PEAD, name: "PEAD Specialist", triggers: [trail] }),
      agentConfigRow({ id: COMP, name: "Secular Compounder" }),
    ],
    thesis: [
      thesisRow({ id: "t_nvda_pead", ticker: "NVDA", status: "HOLDING", entryPrice: 200, targetPrice: 300, stopLoss: 180, triggers: [], createdAt: days(40), updatedAt: days(1), researchRun: onAnalyst(PEAD, "PEAD Specialist") }),
      thesisRow({ id: "t_nvda_comp", ticker: "NVDA", status: "HOLDING", entryPrice: 150, targetPrice: 320, stopLoss: 130, triggers: [], createdAt: days(60), updatedAt: days(2), researchRun: onAnalyst(COMP, "Secular Compounder") }),
      // The Compounder passed on NVDA after the PEAD analyst bought it: its own row only, never the PEAD one's.
      thesisRow({ id: "t_nvda_comp_pass", ticker: "NVDA", status: "PASSED", direction: null, createdAt: days(5), updatedAt: days(5), researchRun: onAnalyst(COMP, "Secular Compounder") }),
      // A watched stock whose buy is live and already awaiting approval.
      thesisRow({ id: "t_mu_pead", ticker: "MU", status: "WATCHING", entryPrice: 110, targetPrice: 150, stopLoss: 100, triggers: [{ id: "mu_buy", action: "ENTER", predicate: { watch: "price", is: "below", value: 110 }, rationale: "The buy level."}], createdAt: days(20), updatedAt: days(3), researchRun: onAnalyst(PEAD, "PEAD Specialist") }),
    ],
    position: [
      nvdaPead,
      nvdaComp,
      positionRow({ id: "p_mu_pending", analystId: PEAD, symbol: "MU", status: "PENDING_APPROVAL", quantity: 30, avgCost: 105, openedAt: days(0) }),
    ],
    // Its opening order names its thesis, as every position's does (the one link, lib/trading/position-thesis.ts).
    order: [openingOrderRow(nvdaPead, "t_nvda_pead"), openingOrderRow(nvdaComp, "t_nvda_comp")],
    thesisUpdate: [],
  };
}

type Data = { stocks?: unknown; left_out?: string; sold_to_review?: unknown };

async function read(args: Record<string, unknown>, ctx: Record<string, unknown> = {}) {
  const { result, loaded } = await replayTool("get-stocks", "getStocks", {
    seed: seed() as never,
    args,
    // The chat with no analyst: no analystId, no analyst's limits.
    ctx: { runMode: "PRINCIPAL_CHAT", userId: REPLAY_USER_ID, analystId: undefined, maxOpenPositions: undefined, ...ctx },
    quotes: { NVDA: 240, MU: 105 },
  });
  const screen = result.data as unknown as Data;
  // From the module this case loaded: one loaded out here would keep this case's database for every case after it.
  void loaded;
  const { thesesForModel, rowsForModel } = await stockReaders();
  // What the model's text is written from (thesesText): the read at its depth, and each thesis at it.
  const model = thesesForModel(result.data as Record<string, unknown>, args as never);
  const rows = rowsForModel(result.data as Record<string, unknown>, args as never);
  return { screen, model, rows };
}

/** Every stock's thesis in the read's one list (at row or full). */
const all = (d: Data) => thesesIn(d);
const byId = (d: Data, id: string) => all(d).find((t) => t.id === id)!;

describe("get_stocks with no analyst: each stock with its own analyst", () => {
  it("inherits its own analyst's rules: the PEAD trail on PEAD's NVDA, not on the Compounder's", async () => {
    const { screen } = await read({ tickers: ["NVDA", "MU"] });
    const inherited = (id: string) => ((byId(screen, id).inheritedTriggers ?? []) as Array<{ id: string }>).map((t) => t.id);
    expect(inherited("t_nvda_pead")).toContain("pead_trail");
    expect(inherited("t_nvda_comp")).not.toContain("pead_trail");
  });

  it("counts its own analyst's position, never the other's on the same ticker", async () => {
    const { screen } = await read({ tickers: ["NVDA", "MU"] });
    expect(byId(screen, "t_nvda_pead").position).toMatchObject({ quantity: 10, avgCost: 200 });
    expect(byId(screen, "t_nvda_comp").position).toMatchObject({ quantity: 5, avgCost: 150 });
  });

  // One card per stock (2026-12-01): a buy waiting for the owner holds nothing back, so MU's live buy is raised the same.
  it("raises MU's live buy with its analyst's buy waiting", async () => {
    const { screen } = await read({ tickers: ["NVDA", "MU"] });
    const lead = byId(screen, "t_mu_pead").needsAction as { kind?: string; action?: string } | null;
    expect(lead?.action).toBe("ENTER");
  });

  it("is superseded only by its own analyst's newer row", async () => {
    const { screen } = await read({ tickers: ["NVDA", "MU"] });
    const superseded = (id: string) => (byId(screen, id).resolved as { supersededBy?: unknown } | null)?.supersededBy ?? null;
    expect(superseded("t_nvda_pead")).toBeNull();
  });

  it("names each stock's analyst: a column of the stock table, an `analyst` key on the row", async () => {
    const { model } = await read({});
    // The table's note, then its one group: its name, its column names, a line a stock, its analyst in the Analyst column.
    const table = ((model.stocks as string[]) ?? []).slice(1);
    const headers = table.filter((l) => l.startsWith("Stock | "));
    const lines = table.filter((l) => !l.startsWith("Stock | ") && !/^Theses \(\d+\)$/.test(l));
    expect(headers).toHaveLength(1);
    const at = headers[0].split(" | ").indexOf("Analyst");
    expect(at).toBeGreaterThan(0);
    for (const l of lines) expect(["PEAD Specialist", "Secular Compounder"]).toContain(l.split(" | ")[at]);
    expect(lines.length).toBe(3);
    // At row every stock is a block: its analyst is its table cell, and its thesis names it too.
    const atRow = await read({ detail: "row" });
    const blocks = (atRow.model.stocks as string[]) ?? [];
    expect(blocks).toHaveLength(3);
    for (const b of blocks) expect(b).toMatch(/^Analyst: (PEAD Specialist|Secular Compounder)$/m);
    expect(atRow.rows).toHaveLength(3);
    for (const r of atRow.rows) expect(["PEAD Specialist", "Secular Compounder"]).toContain(r.analyst);
  });

  it("a read that reaches its cap says how many it left out, as its last line", async () => {
    const { model } = await read({ limit: 2 });
    expect(model.left_out).toBe("1 more stock matches this read and is not shown; ask for it by ticker or status.");
    expect(Object.keys(model).at(-1)).toBe("left_out");
  });

  it("carries no buy-blocked-full fact and no sold_to_review: both need one analyst", async () => {
    const { screen, model } = await read({ detail: "full" });
    for (const t of all(screen)) expect(t.buyBlockedByFull ?? null).toBeNull();
    expect(screen.sold_to_review).toBeUndefined();
    expect(model.sold_to_review).toBeUndefined();
  });
});

describe("get_stocks for one analyst: unchanged", () => {
  it("names no analyst on any row or line, and leaves nothing out at this size", async () => {
    const { model } = await read({ detail: "row" }, { analystId: PEAD, runMode: "MORNING_PLAN", maxOpenPositions: 6 });
    expect(JSON.stringify(model)).not.toMatch(/PEAD Specialist|Secular Compounder|"analyst"/);
    expect(model).not.toHaveProperty("left_out");
  });
});
