/**
 * The stocks a discovery run looked at and didn't send, read from the run
 * itself once it is done: the agent is asked nothing. A stock was looked at
 * when one of the run's calls asked for it by name, or when a table the run
 * read has it and the write-up marks it as a ticker (**MITK** or $MITK): a
 * run with one stock on its screen may judge it from the table and the web.
 * Why is the write-up's own words on it, or nothing when it says nothing.
 */

export interface TurnedDown {
  ticker: string;
  /** The write-up's words on it, as written; empty when it doesn't name it. */
  why: string;
}

/** What is read of a finished run. */
export interface DoneRun {
  text: string | null;
  toolCalls: ReadonlyArray<{ tool: string; input: unknown }>;
  steps: ReadonlyArray<{ toolResults?: ReadonlyArray<{ output?: unknown }> }>;
}

const SEND = "dispatch_thesis_research";

/** The tickers a call names: get_stocks' `tickers`, get_sec_filings' `symbols`, the send's `ticker`. */
function namedIn(input: unknown): string[] {
  const i = (input ?? {}) as Record<string, unknown>;
  return [i.ticker, i.tickers, i.symbols].flat().flatMap((t) => (typeof t === "string" && t ? [t.toUpperCase()] : []));
}

const escaped = (ticker: string) => ticker.replace(/[.-]/g, "\\$&");
/** Whether a text names a ticker, as a word of its own ("S&P" names neither S nor P). */
const names = (text: string, ticker: string) => new RegExp(`(?<![A-Za-z0-9&.])${escaped(ticker)}(?![A-Za-z0-9&])`).test(text);
/** Whether a text marks a word as a ticker. */
const marks = (text: string, ticker: string) => text.includes(`**${ticker}**`) || new RegExp(`\\$${escaped(ticker)}(?![A-Za-z0-9])`).test(text);

/**
 * The write-up's words on each stock: every sentence that names it, and the
 * ones after it in the same paragraph until another of the run's stocks is named.
 */
function wordsOn(text: string, all: readonly string[]): Map<string, string> {
  const said = new Map<string, string[]>();
  for (const paragraph of text.split(/\n+/)) {
    let about: string[] = [];
    for (const sentence of paragraph.split(/(?<=;)\s+|(?<=[.!?])\s+(?=[*$A-Z])/)) {
      const named = all.filter((t) => names(sentence, t));
      if (named.length) about = named;
      for (const t of about) said.set(t, [...(said.get(t) ?? []), sentence.trim()]);
    }
  }
  return new Map([...said].map(([t, s]) => [t, s.join(" ")]));
}

/** Pure. A stock the run tried to send is left out, whether or not the send went through. */
export function turnedDown(run: DoneRun): TurnedDown[] {
  const text = run.text ?? "";
  const tried = new Set(run.toolCalls.filter((c) => c.tool === SEND).flatMap((c) => namedIn(c.input)));
  const asked = run.toolCalls.filter((c) => c.tool !== SEND).flatMap((c) => namedIn(c.input));
  const inTables = run.steps
    .flatMap((s) => s.toolResults ?? [])
    .flatMap((r) => [...(JSON.stringify(r.output) ?? "").matchAll(/"ticker":"([A-Z][A-Z.-]*)"/g)].map((m) => m[1]));
  const looked = [...new Set([...asked, ...inTables.filter((t) => marks(text, t))])].filter((t) => !tried.has(t));
  const why = wordsOn(text, [...looked, ...tried]);
  return looked.map((ticker) => ({ ticker, why: why.get(ticker) ?? "" }));
}
