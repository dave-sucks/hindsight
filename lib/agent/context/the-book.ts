/**
 * the_book, "our stocks", for the chat (its other runs read the book as their
 * up-front get_stocks calls, lib/agent/engine/agents/).
 * - At the portfolio level: every stock the account holds and watches, one
 *   line each with the same columns (lib/agent/stock-table.ts).
 * - Pinned to an analyst: two get_stocks reads of its own stocks, printed as
 *   the tool gives them: every stock a line of the table, then its stocks in
 *   a situation at a row's depth.
 * - the_book_lines: the analyst's read at a line's depth, every stock a line
 *   of the table and nothing more, for the five discovery agents.
 * The run page draws the same read at its top (lib/agent/book-card.ts).
 */
import { thesesText } from "@/lib/agent/theses-text";
import { BOOK_CALL_ID } from "@/lib/agent/book-card";
import { stockTableLines, type StockTable } from "@/lib/agent/stock-table";
import { SITUATIONS } from "@/lib/agent/situations";
import { once, readSoFar, type ContextRun, type Fact } from "./fact";
import type { SubjectOf } from "./bundles";

/** A read as the model is handed it: get_stocks' text; a read recorded before it sent text, its summary and data. */
type ModelRead = string | { summary?: string; data?: unknown };
/** One read: the model's version, and the screen's (with its cards). */
type BookRead = { forModel: ModelRead; onScreen: unknown };

const AT = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

/**
 * The analyst's book as the model reads get_stocks, under the time it was read: the tool's own text (thesesText,
 * lib/agent/tools/our-stocks.ts), the one writer of a read, rows and all. A read recorded before the tool sent text
 * is written by the same writer from its summary and data.
 * The heading names no tool: "Your book (get_stocks)" read as an instruction to call it (expert review 5.3-7).
 */
export function bookReadText(read: ModelRead | null, at?: Date): string {
  const heading = at ? `## Your book, as of ${AT.format(at)} ET` : "## Your book";
  if (read == null) return "## Your book\nYour book couldn't be read for this run: read it with get_stocks.";
  return `${heading}\n${readText(read)}`.trimEnd();
}

/** A read as the model is handed it, in text. */
const readText = (read: ModelRead): string =>
  typeof read === "string" ? read : thesesText(read.summary, (read.data && typeof read.data === "object" ? read.data : {}) as Record<string, unknown>);

/** The book's stocks in a situation, at a row's depth (get_stocks' situation and detail); `read` adds its analyst. */
export const BOOK_READ = { detail: "row", situation: Object.values(SITUATIONS).map((s) => s.name) } as const;
/** The book at a line's depth: every stock a line of the table. */
const LINES_READ = { detail: "line" } as const;
/** Each depth's read is its own: a run reads one of them. */
const KEY = { row: "the-book", line: "the-book:lines" } as const;

type Tool = { execute?: (input: unknown, options: unknown) => Promise<unknown>; toModelOutput?: (o: { output: unknown; input: unknown; toolCallId: string }) => { value?: unknown } };

function read(run: ContextRun<SubjectOf<"analyst"> | SubjectOf<"chat">>, depth: keyof typeof KEY): Promise<BookRead | null> {
  return once(run, KEY[depth], async () => {
    const getStocks = run.toolset?.get_stocks as Tool | undefined;
    // The book names its analyst: the chat's get_stocks reads every analyst's.
    const input = { ...(depth === "row" ? BOOK_READ : LINES_READ), analyst: run.subject.analystId ?? undefined };
    try {
      if (!getStocks?.execute) throw new Error("the run has no get_stocks to read it with");
      const output = (await getStocks.execute(input, { toolCallId: BOOK_CALL_ID, messages: [] })) as { ok?: boolean };
      if (!output?.ok) return null;
      const forModel = getStocks.toModelOutput ? getStocks.toModelOutput({ output, input, toolCallId: BOOK_CALL_ID }).value : output;
      return { forModel: forModel as ModelRead, onScreen: output };
    } catch (err) {
      console.warn("[context] the book's read failed:", err);
      return null;
    }
  });
}

/**
 * The analyst's book, through the run's own get_stocks, as the model would be handed it: its stocks as lines, then its
 * stocks in a situation at a row's depth, when any is. Null when the first read fails.
 */
export async function readBook(run: ContextRun<SubjectOf<"analyst"> | SubjectOf<"chat">>): Promise<ModelRead | null> {
  const lines = await read(run, "line");
  if (!lines) return null;
  const work = await read(run, "row");
  const count = (work?.onScreen as { data?: { count?: number } } | undefined)?.data?.count ?? 0;
  return [readText(lines.forModel), work && count > 0 ? `## Your stocks in a situation\n${readText(work.forModel)}` : ""].filter(Boolean).join("\n\n");
}

/**
 * What the run was given, as the screen draws it, when its context read the book; null otherwise. Never reads it again.
 * The book's table, with any stock of the situation read the table has no line for (a stock just sold) as one more line.
 */
export async function bookOnScreen(run: ContextRun): Promise<unknown> {
  const lines = (await readSoFar<BookRead | null>(run, KEY.line))?.onScreen as OnScreen | undefined;
  const work = (await readSoFar<BookRead | null>(run, KEY.row))?.onScreen as OnScreen | undefined;
  return shownBook(lines ?? null, work ?? null);
}

/** The book as the screen draws it from two reads: its lines, then its stocks in a situation; either alone when the other is missing. */
export function shownBook(lines: OnScreen | null, work: OnScreen | null): unknown {
  if (!lines) return work ?? null;
  const rows = lines.data?.stocks?.rows;
  const more = (work?.data?.stocks?.rows ?? []).filter((r) => !rows?.some((x) => x.id === r.id));
  if (!rows || more.length === 0) return lines;
  const all = [...rows, ...more.map(({ thesis: _thesis, ...r }) => r)];
  return { ...lines, data: { ...lines.data, count: all.length, stocks: { ...lines.data!.stocks, rows: all } } };
}

export type OnScreen = { data?: { count?: number; stocks?: { rows?: Array<Record<string, unknown> & { id?: unknown }> } } & Record<string, unknown> } & Record<string, unknown>;

/** The account's table as the first message prints it, under its heading. */
export function stockTableText(table: StockTable | null): string {
  return table ? ["## The stock table", ...stockTableLines(table)].join("\n") : "## The stock table\nThe stocks couldn't be read this run.";
}

/** The account's table as a read of get_stocks holds it on the screen: no rows opened, the table. */
const tableOnScreen = (table: StockTable) => ({
  ok: true as const,
  ui: "thesis-card" as const,
  summary: `${table.rows.length} stock${table.rows.length === 1 ? "" : "s"}.`,
  data: { count: table.rows.length, detail: "line" as const, stocks: table },
  sources: [],
});

/** The account's table, under the book's key, so the run page shows it where an analyst's book goes. */
function readTable(run: ContextRun<SubjectOf<"account"> | SubjectOf<"chat">>) {
  return once(run, KEY.row, async (): Promise<BookRead | null> => {
    const { loadStockTable } = await import("@/lib/agent/stock-table-load");
    const { resolveAlpacaCredentials } = await import("@/lib/actions/api-keys.actions");
    const { userId, accountId, environment } = run.subject;
    const alpacaCreds = (await resolveAlpacaCredentials(userId, environment).catch(() => null)) ?? undefined;
    const table = await loadStockTable({ userId, accountId, environment, alpacaCreds, now: run.now });
    return table ? { forModel: { data: table }, onScreen: tableOnScreen(table) } : null;
  });
}

/** The account's stock table, as text: the one the Portfolio Manager reads. */
async function accountTableText(run: ContextRun<SubjectOf<"account"> | SubjectOf<"chat">>): Promise<string> {
  const read = (await readTable(run))?.forModel;
  return stockTableText(read && typeof read === "object" ? ((read.data as StockTable | undefined) ?? null) : null);
}

/** The chat's book (its other runs read the book as their up-front get_stocks calls, lib/agent/engine/agents/). */
export const theBook: Fact = {
  // Pinned, the analyst's stocks as its morning run reads them; at the portfolio level, the account's stock table, as the
  // Portfolio Manager reads it: every stock we own or watch, its trade waiting and its next report (the ER-150 review:
  // the market numbers named the reports until then, and the chat at the portfolio level read no stock of ours).
  chat: async (run) => (run.subject.analystId ? bookReadText(await readBook(run), run.now) : accountTableText(run)),
};

/** The analyst's stocks at a line's depth: the table's lines, no blocks, no rules, no situations. */
export const theBookLines: Fact = {
  analyst: async (run) => bookReadText((await read(run, "line"))?.forModel ?? null, run.now),
};
