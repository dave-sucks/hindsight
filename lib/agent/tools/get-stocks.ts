/**
 * get_stocks — any stock, ours or not (ER-150): one row a stock in the
 * market columns (`MARKET_COLUMNS`, lib/agent/stock-table.ts), the same
 * columns every thesis's row carries, with our status on each, drawn on the
 * run page as the stock table. Filters combine: different filters narrow each
 * other, several values in one widen it. It replaces the screen, the movers,
 * the earnings calendar and one stock's data.
 *
 * The rows are the evening screen table's (ScreenRow, built each trading
 * evening for every US stock; lib/discovery/stock-screen.ts filters it), with
 * the market cap from the day's listing and the industry from the stock's
 * saved GICS place. In the session, the shown rows' Price and Day are the live
 * quote's, and a filter or sort on the day's move reads today's movers
 * (Alpaca's screener); the rest are the last close's, which the table's note
 * says once. At depth full, named stocks (up to 10) are read in full: the
 * chart, the company, the reports, Wall Street's view and the valuation, in
 * the words of a stock's data up front (`getStockData`, get-stock-data.ts).
 *
 * The model reads the table's lines (`stockTableLines`); the page draws its
 * rows. No raw data goes to the model.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { getStockGics } from "@/lib/universe/stock-gics";
import { GICS_SECTORS, gicsGroupsAndIndustriesBySectorText, gicsNodeNamed, gicsPlace } from "@/lib/universe/gics";
import { nyDate } from "@/lib/market-data/market-prices";
import { isMarketOpen } from "@/lib/market-hours";
import { getLiveQuotes } from "@/lib/market-data/live-quote";
import { getAlpacaMovers } from "@/lib/market-data/alpaca-screener";
import { loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { groupsOf, stockTableLines, tableOf, type StockTable, type StockTableRow } from "@/lib/agent/stock-table";
import { getStockData } from "@/lib/agent/tools/get-stock-data";
import type { ToolContext } from "@/lib/agent/tool-context";
import {
  ABSENT,
  BOOLEAN_FIELDS,
  FIGURE_KEYS,
  formatValue,
  NUMERIC_FIELDS,
  runStockScreen,
  TRENDS,
  type NumericField,
  type RangeFilter,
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
const IN_MARKET_COLUMNS: ReadonlySet<string> = new Set(["move_today", "move_5d", "vs_sma50", "strength_1m", "strength_3m", "from_high52", "volume"]);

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

const schema = z.object({
  tickers: z.array(z.string().min(1).max(10)).optional().describe(`Stocks by name, e.g. ["AAPL", "MSFT"]. At depth full, up to ${FULL_LIMIT}.`),
  depth: z.enum(["line", "full"]).optional().describe("line (default): a row a stock. full: the named stocks in full."),
  since: ymd.optional().describe("At depth full: each stock's move since that New York date against the S&P's."),
  ours: z.enum(["keep", "leave_out"]).optional().describe("The stocks we hold or watch: kept (default) or left out."),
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
  reports_within_days: z.number().int().min(0).max(100).optional().describe("Reports in the next N calendar days (0 = today)."),
  analyst_universe: z.boolean().optional().describe("Only this analyst's universe."),
  exclude: z.array(z.string()).optional(),
  sort_by: z.string().optional(),
  sort: z.enum(["desc", "asc"]).optional(),
  limit: z.number().int().min(1).max(SCREEN_LIMIT).optional(),
});

type Args = z.infer<typeof schema>;

/** Table rows with each stock's market cap (today's listing) and saved GICS place (its sector and sub-industry code). */
export async function withCapsAndSectors(rows: ReadonlyArray<{ ticker: string; asOf: string; close: number; computedAt?: Date }>): Promise<ScreenStock[]> {
  if (rows.length === 0) return [];
  const tickers = rows.map((r) => r.ticker);
  const [caps, gics] = await Promise.all([
    prisma.stockListing.findMany({ where: { symbol: { in: tickers } }, select: { symbol: true, marketCap: true } }),
    getStockGics(tickers),
  ]);
  const cap = new Map(caps.map((c) => [c.symbol, c.marketCap]));
  return rows.map(({ ticker, asOf, close, computedAt: _computedAt, ...values }) => ({
    ticker,
    asOf,
    close,
    marketCap: cap.get(ticker) ?? null,
    sector: gics.get(ticker)?.place.sector.name ?? null,
    gicsSubIndustry: gics.get(ticker)?.place.subIndustry.code ?? null,
    values: values as ScreenStock["values"],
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
  if (args.analyst_universe) parts.push("in this analyst's universe");
  if (args.ours === "leave_out") parts.push("not ours");
  return parts.join("; ");
}

/** Our status on a thesis, as a row says it: held, watching, passed or retired. */
const OURS_WORD: Record<string, string> = { HOLDING: "held", WATCHING: "watching", PROMOTED: "watching", PASSED: "passed", RETIRED: "retired" };

/** Where get_stocks reads from: tonight's table and the live account (the tool), or a past evening's (the past-evening test). */
export interface StocksSource {
  /** Every row of the screen table, with its market cap and GICS place. */
  table: () => Promise<ScreenStock[]>;
  /** Today, a New York date. */
  today: () => string;
  /** Our status on each stock the account has a thesis on, by ticker: the live one's, else the newest's. */
  ours: (ctx: ToolContext) => Promise<Map<string, string>>;
  /** Each stock's last closes up to a day, oldest first, for its 20-day average. */
  closes: (tickers: string[], to: string) => Promise<Map<string, number[]>>;
  /** In the session: the shown stocks' live price and day, and today's movers. Absent on a past evening. */
  live?: {
    now: () => Date;
    quotes: (tickers: string[], ctx: ToolContext) => Promise<Map<string, { price: number; dayPct: number | null; at: string }>>;
    movers: (ctx: ToolContext) => Promise<{ moves: Map<string, { price: number; dayPct: number }>; error: string | null }>;
  };
  /** Named stocks in full, as the model reads them. */
  full: (tickers: string[], since: string | undefined, ctx: ToolContext) => Promise<string>;
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const pct = (now: number | null, then: number | null) => (now != null && then != null && then > 0 ? ((now - then) / then) * 100 : null);

/**
 * One stock's row from its screen-table row: the market columns, in the units
 * every stock row uses (lib/agent/stock-table.ts), and our status. Pure.
 */
export function stockRowFromScreen(s: ScreenStock, opts: { ours: string | null; today: string; closes20?: number[]; extra?: string[] }): StockTableRow {
  const v = s.values;
  const closes = opts.closes20 ?? [];
  const sma20 = closes.length >= 20 ? closes.slice(-20).reduce((a, b) => a + b, 0) / 20 : null;
  const next = typeof v.nextReportDate === "string" ? v.nextReportDate : null;
  const fromHigh = num(v.pctFromHigh52);
  return {
    ticker: s.ticker,
    status: opts.ours ?? "",
    analyst: null,
    situations: [],
    playbook: null,
    industry: gicsPlace(s.gicsSubIndustry)?.industry.name ?? null,
    price: s.close,
    dayPct: num(v.changePct),
    volume: num(v.volumeRatio),
    move5dPct: num(v.move5dPct),
    vsSpy1M: num(v.strength1M),
    vsSpy3M: num(v.strength3M),
    vs20dPct: pct(s.close, sma20),
    vs50dPct: num(v.vsSma50),
    // The table keeps how far under the high (+ under it); a row says the price against it (− under it).
    offHighPct: fromHigh == null ? null : fromHigh === 0 ? 0 : -fromHigh,
    marketCap: s.marketCap,
    buy: null,
    sinceWatchPct: null,
    watchDays: null,
    weightPct: null,
    heldDays: null,
    sinceBuyPct: null,
    floor: null,
    offPeakPct: null,
    outlook: null,
    conviction: null,
    nextReport: next,
    reportDays: next ? days(opts.today, next) : null,
    waiting: null,
    ...(opts.extra ? { extra: opts.extra } : {}),
  };
}

/** The asked tickers, cleaned and each once. */
const tickersOf = (asked: string[] | undefined) => [...new Set((asked ?? []).map((t) => t.trim().toUpperCase().replace(/^\$/, "")).filter(Boolean))];

/** The tool over a source: tonight's table and the live account, or a past evening's. */
export const getStocksOver = (source: StocksSource) =>
  defineTool({
    description:
      "Any US stock, ours or not, a row each: Industry, Price, Day, Volume (× its normal), 5-day, vs S&P over 1 and 3 months (points), vs the 20-day and 50-day averages, Off its 52-week high, Mkt cap, Next report, and Ours (held, watching, passed or retired; blank when we have no thesis on it). The same columns as our stocks' rows. " +
      "Filters combine: different ones narrow each other, several values in one widen it. tickers: stocks by name. " +
      `depth full: up to ${FULL_LIMIT} named stocks in full (a year of the chart read into its averages, range, base, swings, gaps, volume and strength; the company's GICS place; its last eight reports with how it traded each, and the next; Wall Street's ratings and targets; the valuation at today's price). ` +
      "A stock with its row or its data in your message has its price as of the time given there: read it in full for a later price, a stock with no row (a rival, a new name), or the swings, base, gaps and reports the row doesn't carry. Ask for every stock you mean to read in one call. " +
      "filters, all must hold: {column, min and/or max}, or {column, is} for yes/no; a stock missing the number fails it. Columns, as the triggers compute them (pts = percentage points vs the S&P):\n" +
      columnLines() +
      "\nsectors, industry_groups, industries: the stock's saved GICS place; one not classified yet matches none. " +
      `sort_by: any number column (default strength_rank, highest first); up to ${SCREEN_LIMIT} rows, the rest counted, so narrow with a tighter range or a market_cap min. A column you filter or sort on that the row doesn't have is added to it. ` +
      "The numbers are the last close's, built each trading evening; in the session Price and Day are live, and a filter or sort on move_today reads today's movers. " +
      ABSENT +
      " No news: the web search has it.",
    schema,
    ui: "tool-ui" as const,
    groupId: "Researching",
    progressLabel: (args) => {
      const names = tickersOf(args.tickers).map((t) => `$${t}`);
      if (names.length && args.depth === "full") return names.length === 1 ? `Reading ${names[0]} in full` : `Reading ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""} in full`;
      if (names.length && !args.filters?.length) return names.length === 1 ? `Reading ${names[0]}` : `Reading ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`;
      return "Screening the market";
    },

    // The model reads the writer's text; the page draws the rows.
    forModel: (result) => {
      if (!result.ok) return result;
      const text = (result.data as { text?: unknown } | undefined)?.text;
      return typeof text === "string" ? text : result.summary;
    },

    execute: async (args, ctx) => {
      const today = source.today();
      const named = tickersOf(args.tickers);
      const full = args.depth === "full";
      const said = (text: string) => ({ summary: text, data: { text, items: [{ kind: "generic" as const, text }] }, sources: [] });
      if (full && named.length === 0) return said("Nothing read. depth full reads stocks by name: give tickers.");

      const read = readFilters(args.filters);
      const places = readIndustries(args);
      read.problems.push(...places.problems);
      if (args.sort_by != null && !SORT_KEYS.includes(args.sort_by)) read.problems.push(`sort_by ${args.sort_by} is not a number column: name one from the list, or market_cap.`);
      if (read.problems.length) return said(`Nothing read. ${read.problems.join(" ")}`);

      const [all, ours] = await Promise.all([source.table(), source.ours(ctx).catch(() => new Map<string, string>())]);
      if (all.length === 0 && !full) return said("The screen table is empty: it is built each trading evening at 5:30 PM ET and hasn't been yet.");

      // In the session, the day's move is today's: a filter or sort on it reads today's movers.
      const now = source.live?.now() ?? null;
      const session = now != null && isMarketOpen(now);
      const onToday = read.ranges.move_today != null || args.sort_by === "move_today";
      let moversError: string | null = null;
      let pool = all;
      if (session && onToday && source.live) {
        const { moves, error } = await source.live.movers(ctx).catch((err) => ({ moves: new Map<string, { price: number; dayPct: number }>(), error: err instanceof Error ? err.message : String(err) }));
        if (error) moversError = error;
        else pool = all.filter((s) => moves.has(s.ticker)).map((s) => ({ ...s, close: moves.get(s.ticker)!.price, values: { ...s.values, changePct: moves.get(s.ticker)!.dayPct } }));
      }
      if (named.length) pool = pool.filter((s) => named.includes(s.ticker));
      const live = new Set([...ours].filter(([, word]) => word === "held" || word === "watching").map(([t]) => t));
      if (args.ours === "leave_out") pool = pool.filter((s) => !live.has(s.ticker));

      const sortBy = args.sort_by ?? (named.length ? "market_cap" : "strength_rank");
      const answer = runStockScreen(pool, {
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
        sort: { by: sortBy, direction: args.sort ?? "desc" },
        limit: full ? FULL_LIMIT : (args.limit ?? SCREEN_LIMIT),
        today,
      });

      // The columns beyond the market columns: each one filtered or sorted on, and the quarter a company figure is of.
      const extraCols: NumericField[] = (named.length && !args.filters?.length && !args.sort_by ? [] : answer.columns).filter((c) => !IN_MARKET_COLUMNS.has(c.key));
      const quarter = extraCols.some((c) => FIGURE_KEYS.has(c.key));
      const extraCells = (s: ScreenStock) => [
        ...extraCols.map((c) => formatValue(s.values[c.column], c.unit)),
        ...(quarter ? [typeof s.values.lastQuarterEnd === "string" ? s.values.lastQuarterEnd : "—"] : []),
      ];
      const asOf = pool[0]?.asOf ?? all[0]?.asOf ?? null;
      const shownTickers = answer.shown.map((s) => s.ticker);
      const [closes, quotes] = await Promise.all([
        asOf ? source.closes(shownTickers, asOf).catch(() => new Map<string, number[]>()) : Promise.resolve(new Map<string, number[]>()),
        session && source.live ? source.live.quotes(shownTickers, ctx).catch(() => new Map<string, { price: number; dayPct: number | null; at: string }>()) : Promise.resolve(new Map<string, { price: number; dayPct: number | null; at: string }>()),
      ]);
      const rows = answer.shown.map((s) => {
        const row = stockRowFromScreen(s, { ours: ours.get(s.ticker) ?? null, today, closes20: closes.get(s.ticker), extra: extraCols.length || quarter ? extraCells(s) : undefined });
        const q = quotes.get(s.ticker);
        return q ? { ...row, price: q.price, dayPct: q.dayPct } : row;
      });
      const liveAt = [...quotes.values()].map((q) => q.at).sort().at(-1) ?? null;
      const table: StockTable = {
        of: "stocks",
        asOf: liveAt,
        closeOf: asOf,
        rows,
        ...(extraCols.length || quarter ? { extraColumns: [...extraCols.map((c) => ({ key: c.key, label: c.label })), ...(quarter ? [{ key: "quarter", label: "Quarter" }] : [])] } : {}),
      };

      // What the read found, as data: how many matched, which are shown, what was left out and why.
      const filters = filtersSaid(args, read);
      const missing = named.filter((t) => !answer.shown.some((s) => s.ticker === t) && !all.some((s) => s.ticker === t));
      const facts = [
        named.length && !filters
          ? null
          : `${answer.matched} of ${answer.total} match${filters ? ` (${filters})` : ""}${answer.matched > answer.shown.length ? `; the ${answer.shown.length} ${args.sort === "asc" ? "lowest" : "highest"} by ${sortBy}` : ""}.`,
        missing.length ? `No row in the screen table: ${missing.join(", ")} (not listed, or too new for a chart).` : null,
        answer.unclassified > 0 ? `Not classified yet, so no sector, group or industry to check: ${answer.unclassified} more that matched every other filter.` : null,
        answer.hidden.excluded.length ? `Left out as asked (exclude): ${answer.hidden.excluded.join(", ")}.` : null,
        answer.hidden.outsideUniverse > 0 ? `Left out: ${answer.hidden.outsideUniverse} outside this analyst's universe (its sectors, market-cap band or exclusion list).` : null,
        moversError ? `Today's movers couldn't be read (${moversError}): the day's move is the last close's.` : null,
      ].filter((x): x is string => x != null);

      const text = full
        ? [await source.full(named.slice(0, FULL_LIMIT), args.since, ctx), named.length > FULL_LIMIT ? `Not read in full: ${named.slice(FULL_LIMIT).join(", ")} (up to ${FULL_LIMIT} a call).` : null]
            .filter(Boolean)
            .join("\n\n")
        : [...facts, ...(rows.length ? stockTableLines(table) : [])].join("\n");

      return {
        summary: facts[0] ?? `${rows.length} stock${rows.length === 1 ? "" : "s"}.`,
        data: {
          text,
          // The rows the text and the table were written from (the tests and the replay read them; the model reads `text`).
          ...(rows.length ? { table } : {}),
          items: [
            ...groupsOf(table).map((group) => ({ kind: "table" as const, ...tableOf(group) })),
            ...facts.slice(1).map((t) => ({ kind: "generic" as const, text: t })),
          ],
        },
        sources: [],
      };
    },
  });

/** Each stock's last 45 days of closes up to a day, from the stored daily prices. */
export async function storedCloses(tickers: string[], to: string): Promise<Map<string, number[]>> {
  if (tickers.length === 0) return new Map();
  const from = new Date(Date.parse(`${to}T12:00:00Z`) - 45 * 86_400_000).toISOString().slice(0, 10);
  const bars = await loadDailyBars(tickers, from, to);
  return new Map([...bars].map(([t, list]) => [t, list.map((b) => b.close)]));
}

/** Our status on every stock the account has a thesis on: the live thesis's, else the newest's. */
export async function oursOn(ctx: ToolContext): Promise<Map<string, string>> {
  if (!ctx.accountId) return new Map();
  const theses = await prisma.thesis.findMany({
    where: { accountId: ctx.accountId },
    select: { ticker: true, status: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
  });
  const out = new Map<string, string>();
  for (const t of theses) {
    const word = OURS_WORD[t.status];
    if (!word) continue;
    const T = t.ticker.toUpperCase();
    const had = out.get(T);
    if (!had || ((word === "held" || word === "watching") && had !== "held" && had !== "watching")) out.set(T, word);
  }
  return out;
}

export const getStocks = getStocksOver({
  table: async () => withCapsAndSectors(await prisma.screenRow.findMany()),
  today: () => nyDate(),
  ours: oursOn,
  closes: storedCloses,
  live: {
    now: () => new Date(),
    quotes: async (tickers, ctx) => {
      const quotes = await getLiveQuotes(tickers, { caller: "other", creds: ctx.alpacaCreds });
      return new Map(
        Object.entries(quotes)
          .filter(([, r]) => r.quote && r.quote.c > 0)
          .map(([t, r]) => [t, { price: r.quote!.c, dayPct: r.quote!.dp, at: new Date(r.quote!.t * 1000).toISOString() }]),
      );
    },
    movers: async (ctx) => {
      const [up, down] = await Promise.all([getAlpacaMovers("gainers", { top: 50, creds: ctx.alpacaCreds }), getAlpacaMovers("losers", { top: 50, creds: ctx.alpacaCreds })]);
      const error = up.error ?? down.error ?? null;
      const moves = new Map(
        [...(up.data ?? []), ...(down.data ?? [])]
          .filter((m) => m.price != null && m.percentChange != null)
          .map((m) => [m.symbol.toUpperCase(), { price: m.price!, dayPct: m.percentChange! }]),
      );
      return { moves, error: moves.size ? null : error ?? "no movers came back" };
    },
  },
  full: async (tickers, since, ctx) => {
    const tool = getStockData(ctx) as unknown as { execute: (a: unknown, o: unknown) => Promise<{ ok: boolean; data?: { stocks?: Array<{ text?: string }>; more?: string }; error?: string }> };
    const r = await tool.execute({ tickers, ...(since ? { since } : {}) }, { toolCallId: "get_stocks", messages: [] });
    if (!r.ok) return `Not read in full: ${r.error ?? "the read failed"}.`;
    return [...(r.data?.stocks ?? []).map((s) => s.text ?? ""), r.data?.more ?? ""].filter(Boolean).join("\n\n");
  },
});
