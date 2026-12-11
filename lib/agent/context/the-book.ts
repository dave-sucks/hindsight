/**
 * the_book, "our stocks": the stocks held and watched, one list for whoever
 * the run is about (expert review 2.5-6).
 * - The account: every stock the account holds and watches, one line each
 *   with the same columns (lib/agent/stock-table.ts), the table an analyst's
 *   run gets for its own stocks inside its get_theses read.
 * - An analyst, and the chat pinned to one: its own stocks as get_theses
 *   reads them at a row's depth (docs/plans/TOOLS.md §2): every stock a line
 *   of the table, the work list (the stocks in a situation) also a row, the
 *   rules every stock inherits once, and what each situation asks once. It
 *   is the one loader that reads rows; a stock read by name is full.
 * The run page draws the same read at its top (lib/agent/book-card.ts).
 */
import { chartsText } from "@/lib/agent/chart-line";
import { BOOK_CALL_ID } from "@/lib/agent/book-card";
import { stockTableLines, type StockTable } from "@/lib/agent/stock-table";
import { once, readSoFar, type ContextRun, type Fact } from "./fact";
import type { SubjectOf } from "./bundles";

type ModelRead = { summary?: string; data?: unknown };
/** One read: the model's version, and the screen's (with its cards). */
type BookRead = { forModel: ModelRead; onScreen: unknown };

const AT = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

const linesOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : []);

/**
 * The analyst's book as the model reads get_theses, under the time it was read, in the words its writers wrote: the
 * summary; the stock table's lines, as the account's book prints them, and each row's chart line; the rules every stock
 * inherits and what each situation asks, once; the stocks passed on and what the read left out. Then the rows of the
 * stocks in a situation, one JSON object, the shape every row has (a get_theses read, the trigger run's stock). The count is the summary's.
 * The heading names no tool: "Your book (get_theses)" read as an instruction to call it (expert review 5.3-7).
 */
export function bookReadText(read: ModelRead | null, at?: Date): string {
  const heading = at ? `## Your book, as of ${AT.format(at)} ET` : "## Your book";
  if (!read) return "## Your book\nYour book couldn't be read for this run: read it with get_theses.";
  const data = (read.data && typeof read.data === "object" ? read.data : {}) as Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { count: _count, stocks, charts, inherited, guidance, passed, left_out: leftOut, ...rows } = data;
  const asks = guidance && typeof guidance === "object" ? Object.entries(guidance as Record<string, unknown>).filter(([, t]) => typeof t === "string" && t) : [];
  return [
    `${heading}\n${read.summary ?? ""}`.trimEnd(),
    linesOf(stocks).join("\n"),
    // Each row's chart, its one line: the stock's, as its table line says its price (ER-150 item 3).
    chartsText(linesOf(charts)),
    linesOf(inherited).join("\n"),
    asks.length ? ["What each situation asks:", ...asks.map(([name, text]) => `${name}: ${text}`)].join("\n\n") : "",
    linesOf(passed).join("\n"),
    typeof leftOut === "string" ? leftOut : "",
    Object.keys(rows).length ? JSON.stringify(rows) : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The book's read: the work list as rows, every stock as a line (get_theses' detail). */
export const BOOK_READ = { detail: "row" } as const;

type Tool = { execute?: (input: unknown, options: unknown) => Promise<unknown>; toModelOutput?: (o: { output: unknown; input: unknown; toolCallId: string }) => { value?: unknown } };

function read(run: ContextRun): Promise<BookRead | null> {
  return once(run, "the-book", async () => {
    const getTheses = run.toolset?.get_theses as Tool | undefined;
    try {
      if (!getTheses?.execute) throw new Error("the run has no get_theses to read it with");
      const output = (await getTheses.execute(BOOK_READ, { toolCallId: BOOK_CALL_ID, messages: [] })) as { ok?: boolean };
      if (!output?.ok) return null;
      const forModel = getTheses.toModelOutput ? getTheses.toModelOutput({ output, input: BOOK_READ, toolCallId: BOOK_CALL_ID }).value : output;
      return { forModel: forModel as ModelRead, onScreen: output };
    } catch (err) {
      console.warn("[context] the book's read failed:", err);
      return null;
    }
  });
}

/** The analyst's get_theses read, through the run's own tool, as the model would be handed it. Null when it fails. */
export async function readBook(run: ContextRun): Promise<ModelRead | null> {
  return (await read(run))?.forModel ?? null;
}

/** The same read as the screen gets it, when the run's context read the book; null otherwise. Never reads it again. */
export async function bookOnScreen(run: ContextRun): Promise<unknown> {
  return (await readSoFar<BookRead | null>(run, "the-book"))?.onScreen ?? null;
}

/** The account's table as the first message prints it, under its heading. */
export function stockTableText(table: StockTable | null): string {
  return table ? ["## The stock table", ...stockTableLines(table)].join("\n") : "## The stock table\nThe stocks couldn't be read this run.";
}

/** The account's table as a read of get_theses holds it on the screen: no rows opened, the table. */
const tableOnScreen = (table: StockTable) => ({
  ok: true as const,
  ui: "thesis-card" as const,
  summary: `${table.rows.length} stock${table.rows.length === 1 ? "" : "s"}.`,
  data: { count: table.rows.length, theses: [], stocks: table, cards: [] },
  sources: [],
});

/** The account's table, under the book's key, so the run page shows it where an analyst's book goes. */
function readTable(run: ContextRun<SubjectOf<"account"> | SubjectOf<"chat">>) {
  return once(run, "the-book", async (): Promise<BookRead | null> => {
    const { loadStockTable } = await import("@/lib/agent/stock-table-load");
    const { resolveAlpacaCredentials } = await import("@/lib/actions/api-keys.actions");
    const { userId, accountId, environment } = run.subject;
    const alpacaCreds = (await resolveAlpacaCredentials(userId, environment).catch(() => null)) ?? undefined;
    const table = await loadStockTable({ userId, accountId, environment, alpacaCreds, now: run.now });
    return table ? { forModel: { data: table }, onScreen: tableOnScreen(table) } : null;
  });
}

export const theBook: Fact = {
  account: async (run) => stockTableText(((await readTable(run))?.forModel.data as StockTable | undefined) ?? null),
  analyst: async (run) => bookReadText(await readBook(run), run.now),
  // Pinned, the analyst's stocks as its morning run reads them; at the portfolio level, the account's stock table, as the
  // Portfolio Manager reads it: every stock we own or watch, its trade waiting and its next report (the ER-150 review:
  // the market numbers named the reports until then, and the chat at the portfolio level read no stock of ours).
  chat: async (run) =>
    run.subject.analystId ? bookReadText(await readBook(run), run.now) : stockTableText(((await readTable(run))?.forModel.data as StockTable | undefined) ?? null),
};
