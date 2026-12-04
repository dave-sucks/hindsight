/**
 * the_stock: a thesis's row as every run reads it (get_theses on its ticker,
 * lib/agent/row-for-model.ts), through the run's own tools. A stock the
 * Writer writes for the first time has none. The run page draws the same
 * read at its top (lib/agent/book-card.ts).
 */
import { stockFromRead, stockRowText } from "@/lib/agent/system-prompts/intraday-tactical";
import { once, readSoFar, type ContextRun, type Fact } from "./fact";
import type { SubjectOf } from "./bundles";

type Read = ReturnType<typeof stockFromRead>;

type Out = { ok?: boolean; data?: unknown };

/** The stock's get_theses read as the tool returned it, once per run. Null when it fails. */
function readOut(run: ContextRun<SubjectOf<"thesis">>): Promise<Out | null> {
  const { ticker } = run.subject;
  return once(run, "the-stock-read", async () => {
    const getTheses = run.toolset?.get_theses as { execute?: (input: unknown, options: unknown) => Promise<unknown> } | undefined;
    try {
      if (!getTheses?.execute) throw new Error("the run has no get_theses to read it with");
      return (await getTheses.execute({ tickers: [ticker] }, { toolCallId: "read-the-stock", messages: [] })) as Out;
    } catch (err) {
      console.warn(`[context] the read of ${ticker} failed:`, err);
      return null;
    }
  });
}

/** The stock's get_theses read, once per run: its row and its situations. Null when the read fails. */
export function readStock(run: ContextRun<SubjectOf<"thesis">>): Promise<Read> {
  const { thesisId } = run.subject;
  if (!thesisId) return Promise.resolve(null);
  return once(run, "the-stock", async () => {
    const out = await readOut(run);
    return out ? stockFromRead(out, thesisId) : null;
  });
}

/** The same read as the screen gets it (its card), when the run's context read the stock; null otherwise. Never reads it again. */
export async function stockOnScreen(run: ContextRun): Promise<unknown> {
  const out = await readSoFar<Out | null>(run, "the-stock-read");
  return out?.ok ? out : null;
}

export const theStock: Fact = {
  thesis: async (run) => (run.subject.thesisId ? stockRowText({ ticker: run.subject.ticker, row: (await readStock(run))?.row ?? null }) : null),
};
