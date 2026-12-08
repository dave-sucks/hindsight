/**
 * screen_stocks — one search over the evening screen table (review 5.9-2):
 * every US stock any analyst could buy, one row each for the last close
 * (ScreenRow, lib/market-data/screen-row.ts), with a typed optional filter on
 * every column, named as the trigger measures name them, and the company's
 * growth and margins from its SEC filings. It returns the count
 * matched, at most 25 stocks with the numbers that put each on the list, how
 * to narrow when it was cut, and what the table has no data for.
 *
 * Anthropic's guidance on tools for agents: one search tool with typed
 * filters, counts and a note when the list is cut, never raw rows. Filtering
 * is done here, never by the model reading rows. The filters and their
 * semantics are lib/discovery/stock-screen.ts.
 *
 * One table read (about 5,600 rows) plus market caps and GICS sectors; no
 * vendor call. Renders through the generic ToolUIRenderer as a table.
 */

import { z } from "zod";
import { defineTool } from "@/lib/agent/define-tool";
import { prisma } from "@/lib/prisma";
import { getStockGics } from "@/lib/universe/stock-gics";
import { GICS_SECTORS } from "@/lib/universe/gics";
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

const range = (says: string) =>
  z
    .object({ min: z.number().optional(), max: z.number().optional() })
    .optional()
    .describe(`${says} Give min, max or both.`);

const rangeShape = Object.fromEntries(NUMERIC_FIELDS.map((f) => [f.key, range(f.says)])) as Record<string, ReturnType<typeof range>>;
const booleanShape = Object.fromEntries(BOOLEAN_FIELDS.map((b) => [b.key, z.boolean().optional().describe(b.says)])) as Record<string, z.ZodOptional<z.ZodBoolean>>;
const SORT_KEYS = ["market_cap", ...NUMERIC_FIELDS.map((f) => f.key)] as [string, ...string[]];

const schema = z.object({
  ...rangeShape,
  ...booleanShape,
  trend: z
    .array(z.enum(TRENDS))
    .optional()
    .describe("The chart's trend word, any of: UPTREND (above both averages, 50 over 200), PULLBACK_IN_UPTREND, BASING, DOWNTREND, BROKEN."),
  market_cap: range("Market cap in dollars (1e9 = $1 billion)."),
  sectors: z.array(z.enum(GICS_SECTORS)).optional().describe("GICS sectors, any of. A stock not classified yet matches no sector."),
  reports_within_days: z.number().int().min(0).max(100).optional().describe("Reports in the next N calendar days (0 = today)."),
  analyst_universe: z.boolean().optional().describe("true: only stocks inside this analyst's own universe (its sectors, market-cap band and exclusion list)."),
  exclude: z.array(z.string()).optional().describe("Tickers to leave out (for example the ones already held or watched)."),
  sort_by: z.enum(SORT_KEYS).optional().describe("The column to sort by; default strength_rank."),
  sort: z.enum(["desc", "asc"]).optional().describe("desc (the default): highest first."),
  limit: z.number().int().min(1).max(SCREEN_LIMIT).optional().describe(`How many to show, at most ${SCREEN_LIMIT} (the default).`),
});

type Args = z.infer<typeof schema>;

/** Every row of the table with its market cap and GICS sector. */
async function loadTable(): Promise<ScreenStock[]> {
  return withCapsAndSectors(await prisma.screenRow.findMany());
}

/** Table rows with each stock's market cap (today's listing) and GICS sector. */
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
    values: values as ScreenStock["values"],
  }));
}

/** What was asked, in words, for the headline. */
function filtersSaid(args: Args): string {
  const parts: string[] = [];
  for (const f of NUMERIC_FIELDS) {
    const r = (args as Record<string, unknown>)[f.key] as RangeFilter | undefined;
    if (!r) continue;
    parts.push(`${f.key}${r.min != null ? ` ≥ ${r.min}` : ""}${r.min != null && r.max != null ? " and" : ""}${r.max != null ? ` ≤ ${r.max}` : ""}`);
  }
  for (const b of BOOLEAN_FIELDS) if ((args as Record<string, unknown>)[b.key] != null) parts.push(`${b.key} ${(args as Record<string, unknown>)[b.key]}`);
  if (args.trend?.length) parts.push(`trend ${args.trend.join("/")}`);
  if (args.market_cap) parts.push(`market cap ${args.market_cap.min != null ? `≥ ${formatValue(args.market_cap.min, "$")}` : ""}${args.market_cap.max != null ? ` ≤ ${formatValue(args.market_cap.max, "$")}` : ""}`.trim());
  if (args.sectors?.length) parts.push(args.sectors.join(", "));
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
    "Search every US stock any analyst could buy (about 5,600, one row each as of the last close, rebuilt every trading evening) with typed filters, and get back how many matched and up to 25 with the numbers that matched. " +
    "Filters are optional and combine with AND; each numeric one takes {min, max}. They are named as the triggers name the same measures and computed by the same code: volume against normal, strength against the S&P (1/3/6/12 months and its rank), gap, the day's and 5-/20-day moves, price against the 10/21/50/150/200-day averages, rising averages, the trend, distance from the 52-week and 20-day highs, the base, a higher low, RSI, dollars traded, and the last report (EPS and revenue surprise, the report-day move, its move against the S&P and its volume, the market's reaction to it, sessions since it, the next report date), and the company's figures from its SEC filings (revenue and EPS growth, the latest quarter and the last 4, gross and operating margin, return on equity, free-cash-flow margin). Also market cap, GICS sector and this analyst's universe. " +
    "Sort by any column (default strength_rank, highest first). When more match than are shown, narrow with a tighter range rather than paging. " +
    "No data for estimate revisions, forward estimates or fund holdings; report results go back only to Nov 8, 2026; a company that files no 10-Q (a foreign filer) or no revenue line (most banks) has no growth or margins.",
  schema,
  ui: "tool-ui" as const,
  groupId: "Researching",
  progressLabel: () => "Screening the market",

  execute: async (args, ctx) => {
    const today = source.today();
    const stocks = await source.table();
    if (stocks.length === 0) {
      const text = "The screen table is empty: it is built each trading evening at 5:30 PM ET and hasn't been yet.";
      return { summary: text, data: { items: [{ kind: "generic" as const, text }], matched: 0, total: 0, stocks: [] }, sources: [] };
    }
    const a = args as Record<string, unknown>;
    const answer = runStockScreen(stocks, {
      ranges: Object.fromEntries(NUMERIC_FIELDS.filter((f) => a[f.key]).map((f) => [f.key, a[f.key] as RangeFilter])),
      booleans: Object.fromEntries(BOOLEAN_FIELDS.filter((b) => a[b.key] != null).map((b) => [b.key, a[b.key] as boolean])),
      trend: args.trend,
      marketCap: args.market_cap,
      sectors: args.sectors,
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
    const said = filtersSaid(args);
    const headline =
      `${answer.matched} of ${answer.total} matched (${said}), as of the ${asOf} close` +
      (answer.matched > answer.shown.length ? `; showing ${answer.shown.length} by ${args.sort_by ?? "strength_rank"}` : "") +
      ".";
    const narrow =
      answer.matched > answer.shown.length
        ? `${answer.matched - answer.shown.length} more not shown. Narrow with a tighter range on a filter you used, a market_cap floor, a sector, or strength_rank min.`
        : null;
    const unclassified = answer.unclassified > 0 ? `${answer.unclassified} more would have matched but have no GICS sector yet.` : null;

    const cols = answer.columns;
    // A company figure is as of its latest quarter filed: show which, so an old one is seen.
    const quarter = cols.some((c) => FIGURE_KEYS.has(c.key));
    const quarterOf = (s: ScreenStock) => (typeof s.values.lastQuarterEnd === "string" ? s.values.lastQuarterEnd : null);
    const items = [
      { kind: "generic" as const, text: headline },
      ...(answer.shown.length
        ? [
            {
              kind: "table" as const,
              columns: ["Close", "Mkt cap", "Sector", ...cols.map((c) => c.key), ...(quarter ? ["Quarter"] : [])],
              align: [0, 1, ...cols.map((_, i) => i + 3)],
              rows: answer.shown.map((s) => ({
                ticker: s.ticker,
                cells: [
                  `$${s.close.toFixed(2)}`,
                  formatValue(s.marketCap, "$"),
                  s.sector ?? "—",
                  ...cols.map((c) => formatValue(s.values[c.column], c.unit)),
                  ...(quarter ? [quarterOf(s) ?? "—"] : []),
                ],
              })),
            },
          ]
        : []),
      ...(narrow ? [{ kind: "generic" as const, text: narrow }] : []),
      ...(unclassified ? [{ kind: "generic" as const, text: unclassified }] : []),
      { kind: "generic" as const, text: ABSENT },
    ];

    return {
      summary: [headline, narrow, unclassified].filter(Boolean).join(" "),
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
          matched: Object.fromEntries(cols.map((c) => [c.key, s.values[c.column] ?? null])),
          ...(quarter ? { quarterEnded: quarterOf(s) } : {}),
        })),
        absent: ABSENT,
      },
      sources: [],
    };
  },
});

export const screenStocks = screenStocksOver({ table: loadTable, today: () => nyDate() });
