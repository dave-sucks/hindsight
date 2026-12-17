/**
 * get-stocks.the-read.replay.test.ts — what the model reads of get_stocks
 * (docs/plans/AGENT_ARCHITECTURE.md, steps 4b, 4c and 8).
 *
 * In September, 27 of 40 morning opening reads asked for the raw history on
 * the whole book because this tool's description invited it, and that turned
 * every row full: 180,000-330,000 characters re-sent on every later step. The
 * writer's research text rode on every full row too, as old as the writer's
 * last visit.
 *
 * Now: a stock in a situation is the short row (the belief, the plan, the
 * snapshot's first paragraph, the score; no bull or bear case); the raw
 * history and the research essays come back on a read of named stocks; every
 * row says when its research was written and at what price. The screen gets
 * the whole result as before.
 *
 * Through the real get_stocks execute and its real model-output hook.
 */
import { replayTool, thesisRow, thesisUpdateRow, positionRow } from "@/lib/replay";
import { situationText } from "@/lib/agent/situation-skills";
import { situationSaid, type SituationCode } from "@/lib/agent/situations";
import { thesesIn } from "@/lib/agent/stock-table";
import { stockReaders } from "./__fixtures__/stock-readers";

const snapshot = { text: "Nuclear baseload under long contracts; a clean uptrend, score 8.", citations: [] };
const bull = { bullets: [{ text: "Hyperscaler power deals reprice the fleet." }] };
const bear = { bullets: [{ text: "Capacity auction prices fall back." }] };
const scoring = {
  composite: 7,
  trendStrength: { score: 2, note: "Above the 50-day; a long note the writer wrote 51 days ago." },
  relativeStrength: { score: 2, note: "Leads SPY." },
  entryQuality: { score: 1, note: "Not at the entry yet." },
  catalystFreshness: { score: 2, note: "Earnings in three weeks." },
};

/** A watched stock whose review is due, so it is in a situation. */
const syk = () =>
  thesisRow({
    id: "t_syk",
    ticker: "SYK",
    status: "WATCHING",
    direction: "LONG",
    horizon: "COMPOUNDER",
    snapshot,
    bullCase: bull,
    bearCase: bear,
    scoring,
    researchUpdatedAt: new Date(Date.now() - 51 * 86_400_000),
    lastReviewedAt: new Date(Date.now() - 40 * 86_400_000),
    triggers: [
      { id: "t_buy", action: "ENTER", predicate: { watch: "price", is: "below", value: 340 }, rationale: "Buy the pullback."},
      { id: "t_floor", action: "EXIT", predicate: { watch: "price", is: "below", value: 300 }, rationale: "Below the base."},
      { id: "t_target", action: "REVIEW", predicate: { watch: "price", is: "above", value: 420 }, rationale: "Target."},
      { id: "t_clock", action: "REVIEW", predicate: { watch: "repeat", value: 30 }, rationale: "Monthly."},
    ],
  });

const updates = () => [
  thesisUpdateRow({ id: "u_written", thesisId: "t_syk", type: "CREATED", priceAtTime: 348, timestamp: new Date(Date.now() - 51 * 86_400_000), runId: "run_writer", run: { mode: "THESIS_WRITER" } }),
  thesisUpdateRow({ id: "u_review", thesisId: "t_syk", type: "REVIEWED", priceAtTime: 280, rationale: "Plan stands.", timestamp: new Date(Date.now() - 40 * 86_400_000), runId: "run_morning", run: { mode: "MORNING_PLAN" } }),
];

/** A held stock with nothing due: in no situation. */
const ceg = () =>
  thesisRow({
    id: "t_ceg",
    ticker: "CEG",
    status: "HOLDING",
    direction: "LONG",
    horizon: "COMPOUNDER",
    setupId: "COMPOUNDER_ACCUMULATION",
    snapshot,
    scoring,
    researchUpdatedAt: new Date(Date.now() - 5 * 86_400_000),
    lastReviewedAt: new Date(Date.now() - 2 * 86_400_000),
    triggers: [
      { id: "c_floor", action: "EXIT", predicate: { watch: "price", is: "below", value: 262 }, rationale: "Under the gain."},
      { id: "c_clock", action: "REVIEW", predicate: { watch: "repeat", value: 30 }, rationale: "Monthly."},
    ],
  });

async function read(args: Record<string, unknown>) {
  const { result, loaded } = await replayTool("get-stocks", "getStocks", {
    // CEG's position: what we paid is the position's, never the thesis's.
    seed: { thesis: [syk(), ceg()], thesisUpdate: updates(), position: [positionRow({ id: "p_ceg", symbol: "CEG", avgCost: 270 })] },
    ctx: { runMode: "MORNING_PLAN" },
    args,
    quotes: { SYK: 273, CEG: 280 },
  });
  // From the module this case loaded: one loaded out here would keep this case's database for every case after it.
  const { getStocks } = loaded as typeof import("@/lib/agent/tools/get-stocks");
  const { thesesForModel, rowsForModel } = await stockReaders();
  type ForModel = { toModelOutput: (o: { toolCallId: string; input: unknown; output: unknown }) => { value: unknown } };
  // The text the model is sent, by the tool as each run builds it (its mode in the run's context).
  const as = (runMode: string) => (getStocks({ runId: "r", userId: "u", analystId: "a", runMode } as never) as unknown as ForModel).toModelOutput({ toolCallId: "c1", input: args, output: result }).value as string;
  // What that text is written from (thesesText): the read at its depth.
  const model = thesesForModel(result.data as Record<string, unknown>, args as never);
  const screen = result.data as Record<string, unknown>;
  // The screen's thesis has a ticker; the model's row opens with its stock line.
  const row = (rows: Array<Record<string, unknown>>) => rows.find((t) => t.ticker === "SYK" || String(t.stock ?? "").startsWith("SYK ·")) as Record<string, unknown>;
  return { model, screen, modelRow: row(rowsForModel(result.data as Record<string, unknown>, args as never)), screenRow: row(thesesIn(screen)), as };
}

describe("get_stocks — the read", () => {
  it("the book's read, at a row's depth: the row, no history, no long research, and a dated research line", async () => {
    const { modelRow } = await read({ detail: "row" });
    expect(modelRow).toBeDefined();
    expect(modelRow.history).toBeUndefined();
    expect(modelRow.stock).toBe("SYK · watch · long · Base breakout · outlook bullish · conviction MEDIUM");
    // The bull and bear cases come in full, with a read by name.
    for (const k of ["snapshot", "bull_case", "bear_case"]) expect([k, k in modelRow]).toEqual([k, false]);
    expect(String(modelRow.research)).toMatch(/^Written \d{4}-\d{2}-\d{2} at \$348\.00, 51 days ago\.$/);
    expect(modelRow).not.toHaveProperty("triggerState");
  });

  it("a list in full sends every stock in full, the one in no situation too: a block each", async () => {
    const { model } = await read({ detail: "full" });
    // The depth is every stock's: each a block, its heading its ticker, then its table cells and its thesis.
    const blocks = model.stocks as string[];
    expect(blocks.map((b) => b.split("\n")[0]).sort()).toEqual(["### CEG", "### SYK"]);
    const ceg = blocks.find((b) => b.startsWith("### CEG\n"))!;
    expect(ceg).toMatch(/^Status: held$/m);
    expect(ceg).toMatch(/^Price: \$280\.00$/m);
    // In no situation: its block says none, and its thesis comes in full all the same.
    expect(ceg).not.toMatch(/^Situation:/m);
    expect(ceg).toMatch(/^bull_case:|^research:/m);
    // What the columns mean, once above the blocks.
    expect(typeof model.about).toBe("string");
    expect(model).not.toHaveProperty("quiet_theses");

    // The same list in lines: every stock a line of the stock table, held first.
    const lines = (await read({ detail: "line" })).model.stocks as string[];
    const stockLines = lines.slice(1).filter((l) => !l.startsWith("Stock | ") && !/^Theses \(\d+\)$/.test(l));
    expect(stockLines.map((l) => l.split(" | ")[0]).sort()).toEqual(["CEG", "SYK"]);
    expect(lines[1]).toMatch(/^Theses \(\d+\)$/);
    expect(stockLines.find((l) => l.startsWith("CEG"))).toMatch(/^CEG \| held \| \$280\.00 \| /);
  });

  it("a named stock read in full: the research, and its Activity once (ER-150, PR 5)", async () => {
    const { modelRow } = await read({ tickers: ["SYK"], detail: "full" });
    expect("history" in modelRow).toBe(false);
    expect(modelRow).not.toHaveProperty("snapshot");
    expect(modelRow.bull_case).toEqual(["Hyperscaler power deals reprice the fleet."]);
    expect(modelRow.bear_case).toEqual(["Capacity auction prices fall back."]);
    expect(String(modelRow.research)).toMatch(/at \$348\.00/);
  });

  it("a list with rows carries what each situation asks: its skill, the part for a stock we watch", async () => {
    const { model, screenRow } = await read({ detail: "row" });
    // Keyed by the situation's name, the words its tag on the row opens with: the model reads no code.
    const sent = Object.keys(model.guidance as Record<string, string>);
    expect(sent).toContain("Review");
    expect(sent).toEqual((screenRow.situations as SituationCode[]).map(situationSaid));
    expect((model.guidance as Record<string, string>).Review).toBe(situationText("REVIEW_DUE", false));
    expect(JSON.stringify(model)).not.toMatch(/REVIEW_DUE|BUY_FIRED/);
  });

  it("one rule in every run: a read at row or full carries what each situation asks, by ticker or as a list, whoever reads", async () => {
    const byTicker = await read({ tickers: ["SYK"] });
    expect(byTicker.modelRow.situations).toEqual(["Possible buy · below $340", "Review · every 30 days, 10 days overdue"]);
    const list = await read({ detail: "row" });
    // However the stocks were picked: the same situations, the same text.
    expect(byTicker.model.guidance).toEqual(list.model.guidance);
    expect(byTicker.as("INTRADAY_TACTICAL")).toContain("What each situation asks:");
    const morning = list.as("MORNING_PLAN");
    expect(morning).toContain("What each situation asks:");
    expect(morning).toContain("Review · every 30 days, 10 days overdue");
    for (const runMode of ["PRINCIPAL_CHAT", "INTRADAY_TACTICAL", "DISCOVERY"]) expect([runMode, list.as(runMode)]).toEqual([runMode, morning]);
    // A list of lines carries no text: no row asks for one.
    expect((await read({})).model.guidance).toBeUndefined();
  });

  it("the screen still gets the whole row, without the retired snapshot", async () => {
    const { screenRow } = await read({ detail: "row" });
    expect(screenRow).not.toHaveProperty("snapshot");
    expect(screenRow.bearCase).toEqual(bear);
  });
});
