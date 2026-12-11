/**
 * screen_stocks — one search over the evening screen table (review 5.9-2):
 * every US stock any analyst could buy, one row each for the last close
 * (ScreenRow, lib/market-data/screen-row.ts), filtered by a list of
 * {column, min, max} (or {column, is}), each column named as the trigger
 * measures name it, the company's growth and margins from its SEC filings
 * among them. The columns' meanings are listed once in the description, from
 * the catalog. It returns the count
 * matched, at most 25 stocks with the numbers that put each on the list, how
 * to narrow when it was cut, and what the table has no data for.
 *
 * Anthropic's guidance on tools for agents: one search tool with typed
 * filters, counts and a note when the list is cut, never raw rows. The
 * filter list is how screeners take filters (TradingView's scanner takes
 * [{left, operation, right}]): one enum of columns, not a field per column,
 * which cost about 13,500 characters a request. Filtering
 * is done here, never by the model reading rows. The filters and their
 * semantics are lib/discovery/stock-screen.ts.
 *
 * A sector, an industry group or an industry is the stock's saved GICS place
 * (lib/universe/gics.ts), never a vendor's word: a stock not classified yet
 * can't match one, and the reply counts those that matched everything else.
 * It also says what it hid: a match on the exclude list, by name, and a match
 * outside the analyst's universe, by count.
 *
 * One table read (about 5,600 rows) plus market caps and GICS places; no
 * vendor call. Renders through the generic ToolUIRenderer as a table.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { getStockGics } from "@/lib/universe/stock-gics";
import { GICS_SECTORS, gicsGroupsAndIndustriesBySectorText, gicsNodeNamed, gicsPlace } from "@/lib/universe/gics";
import { nyDate } from "@/lib/market-data/market-prices";
import {
  ABSENT,
  BOOLEAN_FIELDS,
  FIGURE_KEYS,
  formatValue,
  NUMERIC_FIELDS,
  runStockScreen,
  TRENDS,
  type RangeFilter,
  type ScreenStock,
} from "@/lib/discovery/stock-screen";

/** The most stocks one answer shows. */
export const SCREEN_LIMIT = 25;

const NUMERIC_KEYS = NUMERIC_FIELDS.map((f) => f.key);
const BOOLEAN_KEYS: readonly string[] = BOOLEAN_FIELDS.map((b) => b.key);
/**
 * The number columns a filter or sort_by can name: the catalog's, and market cap (the listing's, not the table's).
 * Column names are plain strings in the schema, as screeners take them: the description lists each once with its
 * meaning, and an enum would list all 44 a second time on every request. An unknown name is answered with the fix.
 */
const SORT_KEYS: readonly string[] = ["market_cap", ...NUMERIC_KEYS];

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

const schema = z.object({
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

/** Every row of the table with its market cap and GICS place. */
async function loadTable(): Promise<ScreenStock[]> {
  return withCapsAndSectors(await prisma.screenRow.findMany());
}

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

/** What was asked, in words, for the headline. */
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
  return parts.length ? parts.join("; ") : "no filter";
}

/** Where the screen reads its table and its day from: tonight's table (the tool), or a past evening's (the past-evening test). */
export interface ScreenSource {
  table: () => Promise<ScreenStock[]>;
  today: () => string;
}

/** The tool over a table: tonight's, or one rebuilt as of a past evening (lib/market-data/screen-table.ts, screenRowsAsOf). */
export const screenStocksOver = (source: ScreenSource) => defineTool({
  description:
    "Screen every US stock as of the last close: the count matched and up to 25 with the numbers behind each.\n" +
    "filters, all must hold: {column, min and/or max}, or {column, is} for yes/no; a stock missing the number fails it. Columns, as the triggers compute them (pts = percentage points vs the S&P):\n" +
    columnLines() +
    "\nsectors, industry_groups, industries: the stock's saved GICS place; one not classified yet matches none, and the reply counts those.\n" +
    "sort_by: any number column (default strength_rank, highest first).\n" +
    "Not in it: estimate revisions, forward estimates, fund holdings. Reports go back to Nov 8, 2026; a company with no 10-Q (a foreign filer) or no revenue line (most banks) has no growth or margins.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Researching",
  progressLabel: () => "Screening the market",

  // The page draws `items`; the model reads the reply as it always has, its rows under their filter keys.
  forModel: (result) => {
    if (!result.ok) return result;
    // `items` keeps its place among the keys, so the reply reads byte for byte as before.
    const { lines, ...rest } = result.data as { lines?: unknown } & Record<string, unknown>;
    return lines ? { ...result, data: { ...rest, items: lines } } : result;
  },

  execute: async (args, ctx) => {
    const today = source.today();
    const stocks = await source.table();
    if (stocks.length === 0) {
      const text = "The screen table is empty: it is built each trading evening at 5:30 PM ET and hasn't been yet.";
      return { summary: text, data: { items: [{ kind: "generic" as const, text }], matched: 0, total: 0, stocks: [] }, sources: [] };
    }
    const read = readFilters(args.filters);
    const places = readIndustries(args);
    read.problems.push(...places.problems);
    if (args.sort_by != null && !SORT_KEYS.includes(args.sort_by)) read.problems.push(`sort_by ${args.sort_by} is not a number column: name one from the list, or market_cap.`);
    if (read.problems.length) {
      const text = `Nothing screened. ${read.problems.join(" ")}`;
      return { summary: text, data: { items: [{ kind: "generic" as const, text }], matched: 0, total: stocks.length, stocks: [] }, sources: [] };
    }
    const answer = runStockScreen(stocks, {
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
      sort: { by: args.sort_by ?? "strength_rank", direction: args.sort ?? "desc" },
      limit: args.limit ?? SCREEN_LIMIT,
      today,
    });

    const asOf = stocks[0].asOf;
    const said = filtersSaid(args, read);
    const headline =
      `${answer.matched} of ${answer.total} matched (${said}), as of the ${asOf} close` +
      (answer.matched > answer.shown.length ? `; showing ${answer.shown.length} by ${args.sort_by ?? "strength_rank"}` : "") +
      ".";
    const narrow =
      answer.matched > answer.shown.length
        ? `${answer.matched - answer.shown.length} more not shown. Narrow with a tighter range on a filter you used, a market_cap min, a sector, or a strength_rank min.`
        : null;
    const unclassified = answer.unclassified > 0 ? `${answer.unclassified} more matched every other filter but have no industry yet (no GICS place saved), so no sector, group or industry can be checked on them.` : null;
    const hid = [
      answer.hidden.excluded.length ? `Hidden though they matched, as you asked (exclude): ${answer.hidden.excluded.join(", ")}.` : null,
      answer.hidden.outsideUniverse > 0 ? `Hidden though they matched: ${answer.hidden.outsideUniverse} outside this analyst's universe (its sectors, market-cap band or exclusion list).` : null,
    ].filter((x): x is string => x != null);

    const cols = answer.columns;
    // A company figure is as of its latest quarter filed: show which, so an old one is seen.
    const quarter = cols.some((c) => FIGURE_KEYS.has(c.key));
    const quarterOf = (s: ScreenStock) => (typeof s.values.lastQuarterEnd === "string" ? s.values.lastQuarterEnd : null);
    const industryOf = (s: ScreenStock) => gicsPlace(s.gicsSubIndustry)?.industry.name ?? null;
    const figures = (s: ScreenStock) => [...cols.map((c) => formatValue(s.values[c.column], c.unit)), ...(quarter ? [quarterOf(s) ?? "—"] : [])];
    const around = (table: { columns: string[]; align: number[]; rows: { ticker: string; cells: string[] }[] }) => [
      { kind: "generic" as const, text: headline },
      ...(answer.shown.length ? [{ kind: "table" as const, ...table }] : []),
      ...(narrow ? [{ kind: "generic" as const, text: narrow }] : []),
      ...(unclassified ? [{ kind: "generic" as const, text: unclassified }] : []),
      ...hid.map((text) => ({ kind: "generic" as const, text })),
    ];
    // The run page's one table: each column by its label, the numbers before the names so they show without scrolling.
    const items = around({
      columns: ["Close", "Mkt cap", ...cols.map((c) => c.label), ...(quarter ? ["Quarter"] : []), "Sector", "Industry"],
      align: [0, 1, ...cols.map((_, i) => i + 2)],
      rows: answer.shown.map((s) => ({ ticker: s.ticker, cells: [`$${s.close.toFixed(2)}`, formatValue(s.marketCap, "$"), ...figures(s), s.sector ?? "—", industryOf(s) ?? "—"] })),
    });
    // What the model reads (`forModel`): the rows as they were, each column by its filter key, then what the
    // screen can't see (ABSENT), which is the model's alone and is not drawn on the page.
    const lines = [
      ...around({
        columns: ["Close", "Mkt cap", "Sector", "Industry", ...cols.map((c) => c.key), ...(quarter ? ["Quarter"] : [])],
        align: [0, 1, ...cols.map((_, i) => i + 4)],
        rows: answer.shown.map((s) => ({ ticker: s.ticker, cells: [`$${s.close.toFixed(2)}`, formatValue(s.marketCap, "$"), s.sector ?? "—", industryOf(s) ?? "—", ...figures(s)] })),
      }),
      { kind: "generic" as const, text: ABSENT },
    ];

    return {
      summary: [headline, narrow, unclassified, ...hid].filter(Boolean).join(" "),
      data: {
        items,
        asOf,
        total: answer.total,
        matched: answer.matched,
        stocks: answer.shown.map((s) => ({
          ticker: s.ticker,
          close: s.close,
          marketCap: s.marketCap,
          sector: s.sector,
          industry: industryOf(s),
          matched: Object.fromEntries(cols.map((c) => [c.key, s.values[c.column] ?? null])),
          ...(quarter ? { quarterEnded: quarterOf(s) } : {}),
        })),
        absent: ABSENT,
        lines,
      },
      sources: [],
    };
  },
});

export const screenStocks = screenStocksOver({ table: loadTable, today: () => nyDate() });
