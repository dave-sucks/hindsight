/**
 * the_stock and the_stock_row: the stock as every run reads it, get_theses on
 * its thesis's id at any status through the run's own tool (a thesis a full
 * sale retired is still the write-up's stock), printed as the tool sends it (its
 * text, lib/agent/tools/get-theses.ts: the stock's table line, its chart line,
 * then its row), at a depth (docs/plans/TOOLS.md §2): `the_stock` in full, for
 * an agent that rewrites the stock's case; `the_stock_row` at a row's depth
 * (the triggers without their reasons, the belief by its first sentence,
 * Activity since the last look, no bull or bear case), for an agent that
 * decides on it and reads the rest in full by name when its decision rests on
 * it. No loader of its own writes the row (ER-150, final review item 7). A
 * stock with no thesis yet (the Writer's first look) is its row and chart as
 * get_stocks writes them (lib/agent/stock-part.ts). The run page draws the
 * same read at its top (lib/agent/book-card.ts).
 */
import { stockFromRead, stockReadText } from "@/lib/agent/system-prompts/intraday-tactical";
import type { Depth } from "@/lib/agent/row-for-model";
import { THESIS_STATUSES } from "@/lib/thesis-status";
import { once, readSoFar, type ContextRun, type Fact } from "./fact";
import type { SubjectOf } from "./bundles";

type Read = ReturnType<typeof stockFromRead>;

type Out = { ok?: boolean; data?: unknown };
type Tool = { execute?: (input: unknown, options: unknown) => Promise<unknown>; toModelOutput?: (o: { output: unknown; input: unknown; toolCallId: string }) => { value?: unknown } };

/** A stock read's depth: a row's or in full (a line is the stock table's). */
export type StockDepth = Exclude<Depth, "line">;

const DEPTHS: readonly StockDepth[] = ["row", "full"];
const readKey = (depth: StockDepth) => `the-stock-read:${depth}`;

/** The run's stock by its thesis's id, whatever its status: a full sale's fill retires it before its write-up reads it. */
const readInput = (thesisId: string, depth: StockDepth) => ({ ids: [thesisId], status: [...THESIS_STATUSES], detail: depth });

/** The stock's get_theses read at a depth, as the tool returned it, once per run. Null when it fails or the run has no thesis. */
function readOut(run: ContextRun<SubjectOf<"thesis">>, depth: StockDepth): Promise<Out | null> {
  const { ticker, thesisId } = run.subject;
  return once(run, readKey(depth), async () => {
    const getTheses = run.toolset?.get_theses as Tool | undefined;
    if (!thesisId) return null;
    try {
      if (!getTheses?.execute) throw new Error("the run has no get_theses to read it with");
      return (await getTheses.execute(readInput(thesisId, depth), { toolCallId: "read-the-stock", messages: [] })) as Out;
    } catch (err) {
      console.warn(`[context] the read of ${ticker} failed:`, err);
      return null;
    }
  });
}

/** The depth the run read the stock at, when it has. */
function depthReadSoFar(run: ContextRun): StockDepth | null {
  return DEPTHS.find((d) => readSoFar(run, readKey(d)) !== undefined) ?? null;
}

/**
 * The stock's get_theses read, once per run: its row and its situations. Null
 * when the read fails. With no depth, the read the run already made (its
 * situations are the same at either depth), else in full.
 */
export function readStock(run: ContextRun<SubjectOf<"thesis">>, depth?: StockDepth): Promise<Read> {
  const { thesisId } = run.subject;
  if (!thesisId) return Promise.resolve(null);
  const d = depth ?? depthReadSoFar(run) ?? "full";
  return once(run, `the-stock:${d}`, async () => {
    const out = await readOut(run, d);
    return out ? stockFromRead(out, thesisId, d) : null;
  });
}

/** The same read as the screen gets it (its card), when the run's context read the stock; null otherwise. Never reads it again. */
export async function stockOnScreen(run: ContextRun): Promise<unknown> {
  const d = depthReadSoFar(run);
  const out = d ? await readSoFar<Out | null>(run, readKey(d)) : null;
  return out?.ok ? out : null;
}

/** The stock's read as the tool hands it to the model (its text), from the same read; null when it failed. */
function readText(run: ContextRun<SubjectOf<"thesis">>, depth: StockDepth): Promise<string | null> {
  return once(run, `the-stock-text:${depth}`, async () => {
    const output = await readOut(run, depth);
    const getTheses = run.toolset?.get_theses as Tool | undefined;
    if (!output?.ok || !getTheses?.toModelOutput || !run.subject.thesisId) return null;
    const value = getTheses.toModelOutput({ output, input: readInput(run.subject.thesisId, depth), toolCallId: "read-the-stock" }).value;
    return typeof value === "string" ? value : null;
  });
}

const atDepth = (depth: StockDepth): Fact => ({
  thesis: async (run) => {
    const T = run.subject.ticker.toUpperCase();
    if (!run.subject.thesisId) {
      const { loadStockPart } = await import("@/lib/agent/stock-part");
      return loadStockPart(T, { accountId: run.subject.accountId, now: run.now }).catch((err) => {
        console.warn(`[context] the stock's row couldn't be read for $${T}:`, err);
        return null;
      });
    }
    return stockReadText(T, await readText(run, depth));
  },
});

export const theStock: Fact = atDepth("full");
export const theStockRow: Fact = atDepth("row");
