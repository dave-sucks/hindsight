/**
 * get_stocks — any stock, ours or not, at a depth (line, row, full): the one
 * stock read.
 *
 * With no screen filter it reads our stocks (our-stocks.ts): the book, a part
 * of it (status, analyst, playbook, situation), or stocks by ticker or thesis
 * id; a named stock we have no thesis on is its market row. At full each named
 * stock adds its market whole (`readStockData`, get-stock-data.ts).
 *
 * With a screen filter it searches the evening screen table (ScreenRow, built
 * each trading evening for every US stock; lib/discovery/stock-screen.ts):
 * one row a stock in the market columns (`MARKET_COLUMNS`,
 * lib/agent/stock-table.ts), the columns every thesis's row carries, with our
 * status on each. Filters combine: different filters narrow each other,
 * several values in one widen it. The rows are written by the one writer of
 * the market columns (`marketCells`, lib/agent/stock-table-load.ts).
 *
 * The model reads text; the page draws the rows. No raw data goes to the model.
 */

import { chartsText, snapChartLine } from "@/lib/agent/chart-line";
import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { inBook } from "@/lib/agent/account-stocks";
import { getStockGics } from "@/lib/universe/stock-gics";
import { GICS_SECTORS, gicsGroupsAndIndustriesBySectorText, gicsNodeNamed, gicsPlace } from "@/lib/universe/gics";
import { nyDate } from "@/lib/market-data/market-prices";
import { groupsOf, STOCK_SORTS, stockTableLines, tableOf, type StockTable, type StockTableRow } from "@/lib/agent/stock-table";
import { loadMarketFacts, marketCaps, marketCells, STATUS_WORD, whyEnded, type MarketCells, type MarketFacts } from "@/lib/agent/stock-table-load";
import { readStockData, type StockDataEntry } from "@/lib/agent/tools/get-stock-data";
import { searchCatalystEvents, type CatalystEvent } from "@/lib/market-data/catalyst-calendar";
import { MAX_STOCKS, ourSchema, ourStocksText, readOurStocks, type OurArgs } from "@/lib/agent/tools/our-stocks";
import { DEPTHS } from "@/lib/agent/row-for-model";
import type { ToolContext } from "@/lib/agent/tool-context";
import { keepScreenList, SCREEN_LIST_CAP } from "@/lib/agent/discovery/screen-list";
import {
  ABSENT,
  BOOLEAN_FIELDS,
  FIGURE_KEYS,
  formatValue,
  NUMERIC_FIELDS,
  quarterCell,
  runStockScreen,
  TRENDS,
  type NumericField,
  type RangeFilter,
  type ScreenArgs,
  type ScreenStock,
} from "@/lib/discovery/stock-screen";

/** The most stocks one answer lists. */
export const SCREEN_LIMIT = 25;
/** The most stocks read in full a call. */
export const FULL_LIMIT = 10;

const NUMERIC_KEYS = NUMERIC_FIELDS.map((f) => f.key);
const BOOLEAN_KEYS: readonly string[] = BOOLEAN_FIELDS.map((b) => b.key);
/**
 * The number columns a filter or sort_by can name: the catalog's, and market cap (the listing's, not the table's).
 * Column names are plain strings in the schema, as screeners take them: the description lists each once with its
 * meaning, and an enum would list all of them a second time on every request. An unknown name is answered with the fix.
 */
const SORT_KEYS: readonly string[] = ["market_cap", ...NUMERIC_KEYS];

/** The filter columns a row already shows among the market columns, so a screen on them adds no column. */
const IN_MARKET_COLUMNS: ReadonlySet<string> = new Set(["move_today", "move_5d", "vs_sma21", "vs_sma50", "vs_sma200", "strength_1m", "strength_3m", "off_high52", "off_high20", "adr", "base_days", "base_depth", "volume"]);
/** The column every screened row carries beside the market columns: how long since its high, so a list shows which stocks are set up before any is read. */
const CHART_COLUMNS: readonly NumericField[] = NUMERIC_FIELDS.filter((f) => f.key === "days_since_high");

/** The columns, once, a line a group: "Moves: move_today (% vs prior close), move_5d, move_20d (% over that many sessions), …". From the catalog, never typed twice. */
export function columnLines(): string {
  const groups = new Map<string, { keys: string[]; says: string }[]>();
  const all = [...NUMERIC_FIELDS, ...BOOLEAN_FIELDS, { key: "market_cap", group: "Size", says: "$, 1e9 = $1B" }];
  for (const f of all) {
    const runs = groups.get(f.group) ?? [];
    const last = runs[runs.length - 1];
    if (last?.says === f.says) last.keys.push(f.key);
    else runs.push({ keys: [f.key], says: f.says });
    groups.set(f.group, runs);
  }
  return [...groups].map(([g, runs]) => `${g}: ${runs.map((r) => `${r.keys.join(", ")} (${r.says})`).join(", ")}.`).join("\n");
}

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a New York date, YYYY-MM-DD");

const schema = ourSchema.omit({ tickers: true, since: true, sort_by: true, limit: true }).extend({
  tickers: z.array(z.string().min(1).max(10)).optional().describe(`Stocks by ticker (any case), e.g. ["AAPL", "MSFT"]. At full, up to ${FULL_LIMIT} read whole.`),
  since: ymd
    .optional()
    .describe("A New York date: our stocks passed on or dropped since then; at full, each named stock's move since then against the S&P's."),
  ours: z.enum(["keep", "leave_out", "only"]).optional().describe("On a screen, the stocks we hold or watch: kept with the rest (default), left out, or the only ones."),
  filters: z
    .array(
      z.object({
        column: z.string(),
        min: z.number().optional(),
        max: z.number().optional(),
        is: z.boolean().optional(),
      }),
    )
    .optional(),
  trends: z.array(z.enum(TRENDS)).optional().describe("Any of. UPTREND: above both averages, 50 over 200."),
  sectors: z.array(z.enum(GICS_SECTORS)).optional().describe("Any of."),
  industry_groups: z.array(z.string()).optional().describe("Any of, GICS industry group names (Semiconductors & Semiconductor Equipment, Software & Services, Banks)."),
  industries: z.array(z.string()).optional().describe("Any of, GICS industry names (Software, Biotechnology, Aerospace & Defense)."),
  reports_within_days: z.number().int().min(0).max(100).optional().describe("The next report is within N calendar days (0 = today). A report already out is the sessions_since_report column."),
  events_within_days: z
    .number()
    .int()
    .min(1)
    .max(365)
    .optional()
    .describe(
      "FDA decisions a company dated in its own 8-K, landing in the next N calendar days: each row adds the event, its date and when it was announced. It leaves out what no filing dated: advisory committee meetings, and readouts given only a season.",
    ),
  analyst_universe: z.boolean().optional().describe("Only this analyst's universe."),
  exclude: z.array(z.string()).optional(),
  detail: z
    .enum(DEPTHS)
    .optional()
    .describe(
      "How much of every stock. line: a line each, one table. row: our stocks a block each, with the opinion whole, other long texts by their first sentence, reasons only on triggers that fired, Activity since the last look, and what each situation in the read asks, once. full: everything, the bear case, the 45 days of Activity and each named stock's market whole. Left out: row for our stocks named by ticker or id, line for a list or a screen.",
    ),
  sort_by: z
    .string()
    .optional()
    .describe("Our stocks: day (the day's move, the default) or since (the move since the status began), the stocks we hold first; or outlook (very bullish first, held and watched together). A screen: any number column (default strength_rank)."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_STOCKS)
    .optional()
    .describe(`Max stocks. Our stocks: default 25 on one analyst's list, else ${MAX_STOCKS}; every stock in a situation is returned, the limit cuts the quiet ones. A screen: up to ${SCREEN_LIMIT}.`),
});

type Args = z.infer<typeof schema>;

/**
 * Table rows with each stock's market cap (the day's listing, through `marketCaps`, the one reader) and saved GICS
 * place (its sector and sub-industry code). The highs are put in the row's sign (− below), as the columns read them.
 */
export async function withCapsAndSectors(rows: ReadonlyArray<{ ticker: string; asOf: string; close: number; computedAt?: Date; pctFromHigh52?: number | null; pctFromHigh20?: number | null }>): Promise<ScreenStock[]> {
  if (rows.length === 0) return [];
  const tickers = rows.map((r) => r.ticker);
  const [caps, gics] = await Promise.all([marketCaps(tickers), getStockGics(tickers)]);
  const below = (v: number | null | undefined) => (v == null ? null : v === 0 ? 0 : -v);
  return rows.map(({ ticker, asOf, close, computedAt: _computedAt, pctFromHigh52, pctFromHigh20, ...values }) => ({
    ticker,
    asOf,
    close,
    marketCap: caps.get(ticker) ?? null,
    sector: gics.get(ticker)?.place.sector.name ?? null,
    gicsSubIndustry: gics.get(ticker)?.place.subIndustry.code ?? null,
    // The table stores the distance under a high as a positive number; the row and its filter say it − below (`below`).
    values: { ...(values as ScreenStock["values"]), pctFromHigh52: below(pctFromHigh52), pctFromHigh20: below(pctFromHigh20) },
  }));
}

/** The filters list read into the screen's ranges and yes/no checks. Two on one column both hold; a filter that can't be read is said, with its fix. */
export function readFilters(filters: Args["filters"]): { ranges: Record<string, RangeFilter>; booleans: Record<string, boolean>; marketCap?: RangeFilter; problems: string[] } {
  const ranges: Record<string, RangeFilter> = {};
  const booleans: Record<string, boolean> = {};
  const problems: string[] = [];
  for (const f of filters ?? []) {
    const hasRange = f.min != null || f.max != null;
    if (!SORT_KEYS.includes(f.column) && !BOOLEAN_KEYS.includes(f.column)) {
      problems.push(`${f.column} is not a column: name one from the list.`);
      continue;
    }
    if (BOOLEAN_KEYS.includes(f.column)) {
      if (f.is == null || hasRange) problems.push(`${f.column} is yes/no: give it is (true or false), not min or max.`);
      else if (booleans[f.column] != null && booleans[f.column] !== f.is) problems.push(`${f.column} is asked both true and false: give it once.`);
      else booleans[f.column] = f.is;
      continue;
    }
    if (!hasRange || f.is != null) {
      problems.push(`${f.column} is a number: give it min, max or both, not is.`);
      continue;
    }
    const was = ranges[f.column] ?? {};
    ranges[f.column] = {
      min: f.min == null ? was.min : was.min == null ? f.min : Math.max(was.min, f.min),
      max: f.max == null ? was.max : was.max == null ? f.max : Math.min(was.max, f.max),
    };
  }
  for (const [column, r] of Object.entries(ranges))
    if (r.min != null && r.max != null && r.min > r.max) problems.push(`${column} has min ${r.min} above max ${r.max}: nothing can match.`);
  const { market_cap: marketCap, ...rest } = ranges;
  return { ranges: rest, booleans, marketCap, problems };
}

/** The industry groups and industries asked, read as GICS codes; a name on neither list is said, with the list. */
export function readIndustries(args: Pick<Args, "industry_groups" | "industries">): { codes: string[]; problems: string[] } {
  const codes: string[] = [];
  const problems: string[] = [];
  for (const [level, names] of [["industry group", args.industry_groups], ["industry", args.industries]] as const) {
    for (const name of names ?? []) {
      const node = gicsNodeNamed(level, name);
      if (node) codes.push(node.code);
      else problems.push(`${name} is not a GICS ${level}.`);
    }
  }
  if (problems.length) problems.push(`The GICS industry groups, each with its industries, by sector:\n${gicsGroupsAndIndustriesBySectorText()}`);
  return { codes, problems };
}

/** What was asked, in words. */
function filtersSaid(args: Args, read: ReturnType<typeof readFilters>): string {
  const between = (r: RangeFilter, fmt: (n: number) => string) =>
    `${r.min != null ? ` ≥ ${fmt(r.min)}` : ""}${r.min != null && r.max != null ? " and" : ""}${r.max != null ? ` ≤ ${fmt(r.max)}` : ""}`;
  const parts: string[] = [];
  for (const [key, r] of Object.entries(read.ranges)) parts.push(`${key}${between(r, String)}`);
  for (const [key, is] of Object.entries(read.booleans)) parts.push(`${key} ${is}`);
  if (args.trends?.length) parts.push(`trend ${args.trends.join("/")}`);
  if (read.marketCap) parts.push(`market cap${between(read.marketCap, (n) => formatValue(n, "$"))}`);
  if (args.sectors?.length) parts.push(args.sectors.join(", "));
  if (args.industry_groups?.length) parts.push(args.industry_groups.join(", "));
  if (args.industries?.length) parts.push(args.industries.join(", "));
  if (args.reports_within_days != null) parts.push(`reports within ${args.reports_within_days} days`);
  if (args.events_within_days != null) parts.push(`an FDA decision dated within ${args.events_within_days} days`);
  if (args.analyst_universe) parts.push("in this analyst's universe");
  if (args.ours === "leave_out") parts.push("not ours");
  if (args.ours === "only") parts.push("ours");
  return parts.join("; ");
}

/** Our stake in a stock: its status in the words every row uses (`STATUS_WORD`), and its analyst. */
export interface Ours {
  status: string;
  analyst: string | null;
  /** A named stock we passed on or dropped: the day and why, as written. */
  why?: string;
}
/** The statuses of a stock we hold or watch now. */
const LIVE_WORDS: ReadonlySet<string> = new Set(["held", "watch", "promoted"]);

/** Where get_stocks reads from: tonight's table and the live account (the tool), or a past evening's (the past-evening test). */
export interface StocksSource {
  /** The screen table's rows, with their market cap and GICS place: the named stocks' alone when stocks are named. */
  table: (tickers?: string[]) => Promise<ScreenStock[]>;
  /** Today, a New York date. */
  today: () => string;
  /** The time the rows are read at: now, or that past evening. */
  now: () => Date;
  /** Our stake in each stock the account has a thesis on, by ticker: the live one's, else the newest's, with why it ended on the named ones. */
  ours: (ctx: ToolContext, named: string[]) => Promise<Map<string, Ours>>;
  /** The shown stocks' market facts, each from its one source (`loadMarketFacts`). */
  market: (tickers: string[], ctx: ToolContext) => Promise<Map<string, MarketFacts>>;
  /** Named stocks in full: the text the model reads after their rows, and the facts it was written from (the Writer's save reads them). */
  full: (tickers: string[], since: string | undefined, ctx: ToolContext) => Promise<{ text: string; stocks: InFull[] }>;
  /** Our stocks at a depth (our-stocks.ts); a past evening has none, and every read is a screen. */
  our?: (args: OurArgs, ctx: ToolContext) => ReturnType<typeof readOurStocks>;
}

/** One stock read in full: the facts its text was written from. */
export type InFull = Omit<StockDataEntry, "text">;

/** The arguments that make a read a screen of the market rather than a read of our stocks. */
const SCREEN_ARGS = ["filters", "trends", "sectors", "industry_groups", "industries", "reports_within_days", "events_within_days", "analyst_universe", "exclude", "ours"] as const;
/** The arguments that pick which of our stocks a read is about, on a list or a screen alike. */
const OUR_FILTERS = ["analyst", "status", "playbook", "situation", "ids"] as const;
const isScreen = (args: Args) => SCREEN_ARGS.some((k) => args[k] != null) || (args.sort_by != null && !(STOCK_SORTS as readonly string[]).includes(args.sort_by));

/** A stock with no market facts read: every market cell empty. */
const NO_FACTS: MarketFacts = { price: null, priceAt: null, dayPct: null, dayVolume: null, snap: null, marketCap: null, industry: null };

/**
 * One stock's row: its market columns as their one writer wrote them (`marketCells`), and our stake in it. Pure.
 */
export function stockRowOf(ticker: string, market: MarketCells, opts: { ours: Ours | null; extra?: string[] }): StockTableRow {
  return {
    ticker,
    status: opts.ours?.status ?? "",
    analyst: opts.ours?.analyst ?? null,
    situations: [],
    playbook: null,
    ...market,
    outlook: null,
    conviction: null,
    waiting: null,
    ...(opts.extra ? { extra: opts.extra } : {}),
  };
}

/** The asked tickers, cleaned and each once. */
const tickersOf = (asked: string[] | undefined) => [...new Set((asked ?? []).map((t) => t.trim().toUpperCase().replace(/^\$/, "")).filter(Boolean))];

/** What a row and a full read hold: said once, in both descriptions. */
const AT_A_DEPTH =
  "At row a stock's block has its table line's cells (its position, the move since its status began) and its chart line, then its situations, any trade waiting, every trigger with its id and its distance from the price (a holding's floor says so on its own line, with what the position risks at it), the belief, the whole opinion, the KPIs, its Activity (`said`) and Wall Street's view (`street`); full adds what the company does, the bear case, every trigger's reason, the whole 45 days of Activity and, for up to " +
  `${FULL_LIMIT} named stocks, the market whole (the chart's levels, swings, base and gaps; the company; its last eight reports and the next; the valuation). A stock sold in the last two weeks that no run has answered for is in the just sold situation, at its retired status. `;
const NO_NEWS = " No news: the web search has it.";

/**
 * A run on one stock (a trigger run, its Auto write-up, After the buy, the Writer: `runStock`) reads stocks by
 * ticker or id at a depth, and screens nothing: it is sent those fields and their words, not the screen's.
 */
const READ_FIELDS = { tickers: true, ids: true, status: true, since: true, detail: true, note_ids: true } as const;
const onOneStock = (ctx: ToolContext) => ctx.runStock != null;

/** What every caller that screens is told. */
const DESCRIPTION =
  "Any US stock, ours or not, at a depth (detail): a line, a row, or full. " +
  "Our stocks: with no screen filter it reads the ones we hold and watch, a part of them (status for the ones we passed on or dropped, analyst, playbook, situation, sort_by), or stocks by ticker or thesis id, several in one call; a run that starts from the book has its stock table in the reads made before its first message. A named stock we have no live thesis on is its market row, with why we passed on it or dropped it. " +
  AT_A_DEPTH +
  "A screen: any of filters, trends, sectors, industry_groups, industries, reports_within_days, events_within_days, analyst_universe, exclude or ours searches every US stock, a row each in the market columns our stocks' rows carry, with Ours (held, watch, promoted, passed or retired, and the analyst; blank when we have no thesis on it). " +
  "A row in your message is as of the time it gives: read again for a later price. " +
  "filters, all must hold: {column, min and/or max}, or {column, is} for yes/no; a stock missing the number fails it. Filters combine: different ones narrow, several values in one widen. Columns (pts = points vs the S&P):\n" +
  columnLines() +
  "\nsectors, industry_groups, industries: the saved GICS place. " +
  `sort_by on a screen: any number column (default strength_rank, highest first); up to ${SCREEN_LIMIT} rows, the rest counted. Each row also says ${CHART_COLUMNS.map((c) => c.key).join(", ")} and any column you filter or sort on. ` +
  "Filters read the evening table of the last close (the count names it); a named stock's move_today is its live move, the one its row shows. " +
  ABSENT +
  NO_NEWS;

/** The tool over a source: tonight's table and the live account, or a past evening's. */
export const getStocksOver = (source: StocksSource) =>
  defineTool({
    description: DESCRIPTION,
    descriptionFor: (ctx) =>
      onOneStock(ctx)
        ? "Any US stock, ours or not, by ticker or thesis id, several in one call, at a depth (detail): a line, a row, or full. A named stock we have no live thesis on is its market row, with why we passed on it or dropped it. " +
          AT_A_DEPTH +
          ABSENT +
          NO_NEWS
        : DESCRIPTION,
    schema,
    schemaFor: (ctx, all) =>
      onOneStock(ctx)
        ? all.pick(READ_FIELDS).extend({
            detail: all.shape.detail.describe(
              "How much of every stock. line: a line each, one table. row: a block each, with the opinion whole, other long texts by their first sentence, reasons only on triggers that fired, Activity since the last look, and what each situation in the read asks, once. full: everything, the bear case, the 45 days of Activity and each named stock's market whole. Left out: row for our stocks named by ticker or id, line for the rest.",
            ),
          })
        : all,
    ui: "tool-ui" as const,
    groupId: "Researching",
    progressLabel: (args) => {
      const names = tickersOf(args.tickers).map((t) => `$${t}`);
      const some = names.length === 1 ? names[0] : `${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`;
      if (names.length) return args.detail === "full" ? `Reading ${some} in full` : `Reading ${some}`;
      return isScreen(args) ? "Screening the market" : "Reading the theses";
    },

    // The model reads text: our stocks at their depth, then any market read; a screen, its lines. The page draws the rows.
    forModel: (result, input) => {
      if (!result.ok) return result;
      const data = result.data as Record<string, unknown> | undefined;
      if (result.ui === "thesis-card" && data) {
        const ours = ourStocksText(result.summary, data, input as Partial<OurArgs> | undefined);
        return typeof data.market === "string" ? `${ours}\n\n${data.market}` : ours;
      }
      return typeof data?.text === "string" ? data.text : result.summary;
    },

    execute: async (args, ctx) => {
      if (!source.our || isScreen(args)) {
        const scoped = await scopeToOurs(source, args, ctx);
        return "reply" in scoped ? scoped.reply : screen(source, scoped.args, ctx, tickersOf(args.tickers));
      }
      const ours = await source.our(args as OurArgs, ctx);
      const named = tickersOf(args.tickers);
      const rows = (ours.data as { stocks?: StockTable }).stocks?.rows ?? [];
      const covered = new Set(rows.map((r) => r.ticker.toUpperCase()));
      // A named stock we have no live thesis on is its market row; at full, each named stock of ours adds its market whole.
      const others = named.filter((t) => !covered.has(t));
      if (named.length && others.length === named.length) return screen(source, args, ctx);
      const whole = args.detail === "full" ? named.filter((t) => covered.has(t)).slice(0, FULL_LIMIT) : [];
      const [othersRead, full] = await Promise.all([
        others.length ? screen(source, { ...args, tickers: others }, ctx).catch(() => null) : null,
        whole.length ? source.full(whole, args.since, ctx).catch(() => null) : null,
      ]);
      const othersData = othersRead?.data as { text?: string; inFull?: InFull[] } | undefined;
      const market = [full?.text, othersData?.text].filter(Boolean).join("\n\n");
      const inFull = [...(full?.stocks ?? []), ...(othersData?.inFull ?? [])];
      return { ...ours, ui: "thesis-card" as const, data: { ...ours.data, ...(market ? { market } : {}), ...(inFull.length ? { inFull } : {}) } };
    },
  });

/**
 * A screen narrowed by our stocks' own filters (analyst, status, playbook, situation, ids): those pick the stocks
 * searched, the same stocks the list of ours would read, so a sort or a market filter never widens them to the market.
 * They come back as the tickers the screen reads, by name; a read of ours that finds none is its own answer.
 * With ours left out the search is the rest of the market, so naming one analyst's stocks narrows nothing.
 */
async function scopeToOurs(source: StocksSource, args: Args, ctx: ToolContext): Promise<{ args: Args } | { reply: Awaited<ReturnType<typeof screen>> }> {
  if (args.ours === "leave_out") return { args };
  if (!OUR_FILTERS.some((k) => (Array.isArray(args[k]) ? (args[k] as unknown[]).length > 0 : args[k]?.toString().trim()))) return { args };
  const said = (text: string) => ({ reply: { summary: text, data: { text, items: [{ kind: "generic" as const, text }] }, sources: [] } });
  if (!source.our) return said("Nothing read. This table has no analyst, status, playbook or situation of ours: leave them out, or name the tickers.");
  const { analyst, status, playbook, situation, ids, ...rest } = args;
  const mine = await source.our({ analyst, status, playbook, situation, ids, detail: "line", limit: MAX_STOCKS }, ctx);
  const ofOurs = ((mine.data as { stocks?: StockTable }).stocks?.rows ?? []).map((r) => r.ticker.toUpperCase());
  if (ofOurs.length === 0) return said(mine.summary);
  const asked = tickersOf(rest.tickers);
  const tickers = asked.length ? asked.filter((t) => ofOurs.includes(t)) : ofOurs;
  if (tickers.length === 0) return said(`Nothing read. ${asked.join(", ")} ${asked.length === 1 ? "is" : "are"} not among the stocks of ours asked for (${ofOurs.join(", ")}).`);
  return { args: { ...rest, tickers } };
}

/**
 * A screen of the market, or named stocks' market rows: the evening table's rows and each shown stock's market facts.
 * `byName`: the stocks the call itself named, whose rows say why they ended; a screen of our stocks names none.
 */
async function screen(source: StocksSource, args: Args, ctx: ToolContext, byName: string[] = tickersOf(args.tickers)) {
  const today = source.today();
  const named = tickersOf(args.tickers);
  const full = args.detail === "full";
  const said = (text: string) => ({ summary: text, data: { text, items: [{ kind: "generic" as const, text }] }, sources: [] });
  if (full && named.length === 0) return said("Nothing read. A screen at full reads stocks by name: give tickers.");
  // The stocks read: every one named, or at full the first ${FULL_LIMIT} (the rest are said as not read in full).
  const asked = full ? named.slice(0, FULL_LIMIT) : named;

  const read = readFilters(args.filters);
  const places = readIndustries(args);
  read.problems.push(...places.problems);
  if (args.sort_by != null && !SORT_KEYS.includes(args.sort_by)) read.problems.push(`sort_by ${args.sort_by} is not a number column: name one from the list, or market_cap.`);
  if (read.problems.length) return said(`Nothing read. ${read.problems.join(" ")}`);

  const [all, ours] = await Promise.all([source.table(asked.length ? asked : undefined), source.ours(ctx, byName).catch(() => new Map<string, Ours>())]);
  if (all.length === 0 && !named.length) return said("The screen table is empty: it is built each trading evening at 5:30 PM ET and hasn't been yet.");

  const now = source.now();
  // Named stocks: their market facts first, so a filter or sort on the day's move reads the move their row shows.
  const namedFacts = asked.length ? await source.market(asked, ctx).catch(() => new Map<string, MarketFacts>()) : new Map<string, MarketFacts>();
  // The close the screen table is of: a whole-market filter reads that close's numbers, and the count says so.
  const searchedClose = all[0]?.asOf ? new Date(`${all[0].asOf}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }) : null;
  let pool = all.map((s) => {
    const f = namedFacts.get(s.ticker);
    return f?.price != null ? { ...s, close: f.price, values: { ...s.values, changePct: f.dayPct } } : s;
  });
  const live = new Set([...ours].filter(([, o]) => LIVE_WORDS.has(o.status)).map(([t]) => t));
  if (args.ours === "leave_out") pool = pool.filter((s) => !live.has(s.ticker));
  if (args.ours === "only") pool = pool.filter((s) => live.has(s.ticker));
  // FDA decisions dated in the companies' own 8-Ks: the stocks with one in the window, each with its event.
  const events = args.events_within_days != null ? await searchCatalystEvents({ now, eventWindowDays: [0, args.events_within_days] }) : null;
  if (events?.error) return said(`FDA dates unavailable: ${events.error}. This is not "nothing scheduled".`);
  const eventOf = new Map((events?.events ?? []).map((e) => [e.ticker.toUpperCase(), e] as const));
  if (events) pool = pool.filter((s) => eventOf.has(s.ticker));

  const sortBy = args.sort_by ?? (named.length ? "market_cap" : "strength_rank");
  const sort: { by: string; direction: "asc" | "desc" } = { by: sortBy, direction: args.sort ?? "desc" };
  const screenArgs: Omit<ScreenArgs, "limit"> = {
    ranges: read.ranges,
    booleans: read.booleans,
    trend: args.trends,
    marketCap: read.marketCap,
    sectors: args.sectors,
    industries: places.codes,
    reportsWithinDays: args.reports_within_days,
    fence: args.analyst_universe
      ? {
          sectors: ctx.sectors,
          marketCapMin: ctx.marketCapMin ?? null,
          marketCapMax: ctx.marketCapMax ?? null,
          exclusionList: ctx.exclusionList,
          positionTickers: ctx.positionTickers,
          watchlistTickers: ctx.watchlist,
        }
      : null,
    exclude: args.exclude,
    sort,
    today,
  };
  // Named stocks are each shown unless a filter leaves one out: the limit is how many were named.
  const answer = runStockScreen(pool, { ...screenArgs, limit: asked.length ? Math.min(asked.length, args.limit ?? asked.length) : Math.min(args.limit ?? SCREEN_LIMIT, SCREEN_LIMIT) });
  // A record for the owner, of a search of the whole table: the answer is the same with or without it.
  if (!named.length)
    await keepScreenList(ctx, () => ({
      called: args,
      sortedBy: sort,
      asOf: pool[0]?.asOf ?? all[0]?.asOf ?? null,
      total: answer.total,
      matched: answer.matched,
      rows: runStockScreen(pool, { ...screenArgs, limit: SCREEN_LIST_CAP }).shown.map((s, i) => ({
        rank: i + 1,
        ticker: s.ticker,
        values: {
          ...Object.fromEntries(answer.columns.map((c) => [c.key, s.values[c.column]])),
          ...(read.marketCap || sortBy === "market_cap" ? { market_cap: s.marketCap } : {}),
        },
      })),
    }));

  // The columns beyond the market columns, on a screen: the chart's, each one filtered or sorted on, and the quarter a company figure is of.
  const extraCols: NumericField[] = (named.length && !isScreen(args) ? [] : [...new Set([...CHART_COLUMNS, ...answer.columns])]).filter((c) => !IN_MARKET_COLUMNS.has(c.key));
  const quarter = extraCols.some((c) => FIGURE_KEYS.has(c.key));
  const extraCells = (s: ScreenStock | undefined) => [
    ...extraCols.map((c) => formatValue(s?.values[c.column], c.unit)),
    ...(quarter ? [quarterCell(s?.values.lastQuarterEnd, s?.values.lastReportDate)] : []),
  ];
  // A stock asked for by name and not in the screen table (too new for a chart) is still its row, when nothing was filtered.
  const unscreened = asked.filter((t) => !all.some((s) => s.ticker === t));
  const shownTickers = [...answer.shown.map((s) => s.ticker), ...(read.problems.length || args.filters?.length || args.trends?.length ? [] : unscreened)];
  const market = named.length ? namedFacts : await source.market(shownTickers, ctx).catch(() => new Map<string, MarketFacts>());
  const screened = new Map(answer.shown.map((s) => [s.ticker, s]));
  const rows = shownTickers.map((t) => {
    const extra = [...extraCells(screened.get(t)), ...(events ? eventCells(eventOf.get(t)) : [])];
    return stockRowOf(t, marketCells(market.get(t) ?? NO_FACTS, now), { ours: ours.get(t) ?? null, extra: extra.length ? extra : undefined });
  });
  const closeOf = pool[0]?.asOf ?? all[0]?.asOf ?? null;
  const liveAt = [...market.values()].map((m) => m.priceAt).filter((t): t is string => t != null).sort().at(-1) ?? null;
  const table: StockTable = {
    of: "stocks",
    asOf: liveAt,
    closeOf,
    rows,
    ...(extraCols.length || quarter || events
      ? { extraColumns: [...extraCols.map((c) => ({ key: c.key, label: c.label })), ...(quarter ? [{ key: "quarter", label: "Quarter" }] : []), ...(events ? EVENT_COLUMNS : [])] }
      : {}),
  };

  // What the read found, as data: how many matched, which are shown, what was left out and why.
  const filters = filtersSaid(args, read);
  const missing = unscreened.filter((t) => !shownTickers.includes(t));
  const unmatched = asked.filter((t) => all.some((s) => s.ticker === t) && !screened.has(t) && !answer.hidden.excluded.includes(t));
  const count =
    named.length && !filters
      ? null
      : `${answer.matched} of ${answer.total}${searchedClose ? ` in the ${searchedClose} close's table` : ""} match${filters ? ` (${filters})` : ""}${answer.matched > answer.shown.length ? `; the ${answer.shown.length} ${args.sort === "asc" ? "lowest" : "highest"} by ${sortBy}` : ""}.`;
  const notes = [
    unmatched.length ? `Named, and not matching: ${unmatched.join(", ")}.` : null,
    missing.length ? `No row in the screen table: ${missing.join(", ")} (not listed, or too new for a chart).` : null,
    answer.unclassified > 0 ? `Not classified yet, so no sector, group or industry to check: ${answer.unclassified} more that matched every other filter.` : null,
    answer.hidden.excluded.length ? `Left out as asked (exclude): ${answer.hidden.excluded.join(", ")}.` : null,
    answer.hidden.outsideUniverse > 0 ? `Left out: ${answer.hidden.outsideUniverse} outside this analyst's universe (its sectors, market-cap band or exclusion list).` : null,
    events?.truncated ? `EDGAR matched ${events.matched} announcements and the newest ${events.read} were read; older ones in the window weren't.` : null,
  ].filter((x): x is string => x != null);
  const facts = count ? [count, ...notes] : notes;

  // In full: the named stocks' rows, their chart lines, then each in full, in the rows' order; the rows say the
  // price, the moves and the market cap once, the chart lines the chart (ER-150 item 3).
  // The row says we passed on it or dropped it; under the rows, why.
  const whys = shownTickers.flatMap((t) => {
    const o = ours.get(t);
    return o?.why ? [`Why ${t} is ${o.status}${o.analyst ? ` (${o.analyst})` : ""}, ${o.why}`] : [];
  });
  const lines = [[...facts, ...(rows.length ? stockTableLines(table) : [])].join("\n"), ...whys].filter(Boolean).join("\n\n");
  const charts = full
    ? chartsText(
        shownTickers.flatMap((t) => {
          const m = market.get(t);
          return snapChartLine(t, m?.snap, m?.price ?? null) ?? [];
        }),
      )
    : "";
  const inFull = full && shownTickers.length ? await source.full(shownTickers, args.since, ctx) : null;
  const text = full
    ? [lines, charts, inFull?.text ?? null, named.length > FULL_LIMIT ? `Not read in full: ${named.slice(FULL_LIMIT).join(", ")} (up to ${FULL_LIMIT} a call).` : null]
        .filter(Boolean)
        .join("\n\n")
    : lines;

  return {
    summary: count ?? notes[0] ?? `${rows.length} stock${rows.length === 1 ? "" : "s"}.`,
    data: {
      text,
      // The rows the text and the table were written from (the tests and the replay read them; the model reads `text`).
      ...(rows.length ? { table } : {}),
      ...(inFull?.stocks.length ? { inFull: inFull.stocks } : {}),
      items: [
        ...groupsOf(table).map((group) => ({ kind: "table" as const, ...tableOf(group) })),
        // The count is the summary (the row's label counts the rows); every other fact is its own line.
        ...[...notes, ...whys].map((t) => ({ kind: "generic" as const, text: t })),
      ],
    },
    sources: [...eventOf.values()].filter((e) => shownTickers.includes(e.ticker.toUpperCase())).slice(0, 8).map((e) => ({ provider: "SEC EDGAR", title: `${e.ticker} — ${e.eventDate}`, url: e.url })),
  };
}

/** The columns an FDA date adds to a row: the event and its date, how far it is, and when the company announced it. */
const EVENT_COLUMNS = [
  { key: "event", label: "Event" },
  { key: "when", label: "When" },
  { key: "announced", label: "Announced" },
];

/** A stock's FDA date in the event columns: the date as the filing gave it (a month when it gave no day), and how far it is. */
function eventCells(e: CatalystEvent | undefined): string[] {
  if (!e) return ["—", "—", "—"];
  const date = !e.eventDate ? "undated" : e.datePrecision === "month" ? new Date(`${e.eventDate}T00:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : e.eventDate;
  const when = e.datePrecision === "month" ? "month only" : e.daysAway == null ? "date unclear" : e.daysAway === 0 ? "today" : e.daysAway < 0 ? `${-e.daysAway} days ago` : `in ${e.daysAway} days`;
  return [`${e.kind} ${date}`, when, e.announcedDate];
}

/** Our stake in every stock the run's book has a thesis on (the chat's, either book): the live thesis's status and analyst, else the newest's; on a named one that ended, why. */
export async function oursOn(ctx: Pick<ToolContext, "accountId" | "runMode" | "runEnvironment">, named: readonly string[] = []): Promise<Map<string, Ours>> {
  if (!ctx.accountId) return new Map();
  const theses = await prisma.thesis.findMany({
    where: { accountId: ctx.accountId, ...(ctx.runMode === "PRINCIPAL_CHAT" ? {} : inBook(ctx.runEnvironment)) },
    select: { id: true, ticker: true, status: true, updatedAt: true, researchRun: { select: { agentConfig: { select: { name: true } } } } },
    orderBy: { updatedAt: "desc" },
  });
  const out = new Map<string, Ours & { id: string }>();
  for (const t of theses) {
    const status = STATUS_WORD[t.status];
    if (!status) continue;
    const T = t.ticker.toUpperCase();
    const had = out.get(T);
    if (!had || (LIVE_WORDS.has(status) && !LIVE_WORDS.has(had.status))) out.set(T, { id: t.id, status, analyst: t.researchRun?.agentConfig?.name ?? null });
  }
  const ended = named.flatMap((t) => (out.has(t) && !LIVE_WORDS.has(out.get(t)!.status) ? [out.get(t)!] : []));
  const whys = await whyEnded(ended.map((o) => o.id)).catch((err) => {
    console.warn("[get_stocks] why the named stocks ended could not be read; their rows still return:", err);
    return new Map<string, { at: Date; why: string }>();
  });
  for (const o of ended) {
    const w = whys.get(o.id);
    if (w) o.why = `${nyDate(w.at)}: ${w.why}`;
  }
  return out;
}

/** Tonight's screen table: every row, or the named stocks' alone. */
export async function screenTable(tickers?: string[]): Promise<ScreenStock[]> {
  return withCapsAndSectors(await prisma.screenRow.findMany(tickers?.length ? { where: { ticker: { in: tickers } } } : undefined));
}

export const getStocks = getStocksOver({
  table: screenTable,
  today: () => nyDate(),
  now: () => new Date(),
  ours: oursOn,
  market: (tickers, ctx) => loadMarketFacts(tickers, { creds: ctx.alpacaCreds }),
  full: async (tickers, since, ctx) => {
    const read = await readStockData(tickers, { since, ctx });
    return { text: [...read.stocks.map((s) => s.text), read.more ?? ""].filter(Boolean).join("\n\n"), stocks: read.stocks.map(({ text: _text, ...facts }) => facts) };
  },
  our: readOurStocks,
});

export { ROW_FACTS, rowsForModel, thesesForModel } from "@/lib/agent/tools/our-stocks";
export { thesesText } from "@/lib/agent/theses-text";
