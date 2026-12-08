/**
 * The screen over the evening table (review 5.9-2): one catalog of filters,
 * each a column of ScreenRow (lib/market-data/screen-row.ts) named as the
 * trigger measures name it, and one pure function that applies them, sorts
 * and cuts. The tool is lib/agent/tools/screen-stocks.ts.
 */

import { checkUniverse, type UniverseFence } from "@/lib/agent/universe";

/** One stock as the screen reads it: its table row, market cap and GICS sector (null when not classified yet). */
export interface ScreenStock {
  ticker: string;
  asOf: string;
  close: number;
  marketCap: number | null;
  sector: string | null;
  values: Record<string, number | boolean | string | null>;
}

export interface RangeFilter {
  min?: number;
  max?: number;
}

/** A numeric filter: its key in the tool, its ScreenRow column, what it means and its unit for the table. */
export interface NumericField {
  key: string;
  column: string;
  says: string;
  unit: "%" | "×" | "pts" | "" | "$" | "days";
}

/**
 * Every numeric filter, in the order a person reads a chart. Keys follow the
 * trigger measures: volume, strength, gap, move (prev_close, close_5d,
 * close_20d), price against an average (sma10…sma200), near the high
 * (high52, high20), higher_low, rsi, report. The company's figures (growth,
 * margins, returns) are from its SEC filings (lib/market-data/company-figures.ts).
 */
export const NUMERIC_FIELDS: readonly NumericField[] = [
  { key: "volume", column: "volumeRatio", says: "Today's volume as a multiple of its 20-day normal (2 = twice).", unit: "×" },
  { key: "dollar_volume", column: "dollarVolume50", says: "Average dollars traded a day over 50 sessions.", unit: "$" },
  { key: "move_today", column: "changePct", says: "Today's move, close against the prior close, percent (the move measure's prev_close).", unit: "%" },
  { key: "gap", column: "gapPct", says: "Today's open against the prior close, percent.", unit: "%" },
  { key: "move_vs_adr", column: "moveVsAdr", says: "Today's move as a multiple of its usual daily range (1 = a normal day's range).", unit: "×" },
  { key: "adr", column: "adrPct", says: "Its usual daily range over 20 sessions, percent.", unit: "%" },
  { key: "move_5d", column: "move5dPct", says: "Move from the close 5 sessions back, percent (close_5d).", unit: "%" },
  { key: "move_20d", column: "move20dPct", says: "Move from the close 20 sessions back, percent (close_20d).", unit: "%" },
  { key: "vs_sma10", column: "vsSma10", says: "Price against its 10-day average, percent (positive = above).", unit: "%" },
  { key: "vs_sma21", column: "vsSma21", says: "Price against its 21-day average, percent.", unit: "%" },
  { key: "vs_sma50", column: "vsSma50", says: "Price against its 50-day average, percent.", unit: "%" },
  { key: "vs_sma150", column: "vsSma150", says: "Price against its 150-day average, percent.", unit: "%" },
  { key: "vs_sma200", column: "vsSma200", says: "Price against its 200-day average, percent.", unit: "%" },
  { key: "trend_template", column: "trendTemplatePassed", says: "How many of the trend template's 8 checks it passes (8 = all).", unit: "" },
  { key: "strength_1m", column: "strength1M", says: "Its return minus the S&P's over 1 month, percentage points.", unit: "pts" },
  { key: "strength_3m", column: "strength3M", says: "Its return minus the S&P's over 3 months, percentage points.", unit: "pts" },
  { key: "strength_6m", column: "strength6M", says: "Its return minus the S&P's over 6 months, percentage points.", unit: "pts" },
  { key: "strength_12m", column: "strength12M", says: "Its return minus the S&P's over 12 months, percentage points.", unit: "pts" },
  { key: "strength_rank", column: "strengthRank", says: "Its strength rank across every stock in the table, 1–99 (99 = strongest; weighted toward the last 3 months).", unit: "" },
  { key: "from_high52", column: "pctFromHigh52", says: "Percent below its 52-week high (0 = at it).", unit: "%" },
  { key: "days_since_high", column: "daysSinceHigh", says: "Sessions since it set its 52-week high (0 = today).", unit: "days" },
  { key: "from_high20", column: "pctFromHigh20", says: "Pullback depth: percent below its 20-day high.", unit: "%" },
  { key: "base_days", column: "baseDays", says: "Sessions in its current base (null when not in one).", unit: "days" },
  { key: "base_depth", column: "baseDepthPct", says: "Depth of its current base, percent.", unit: "%" },
  { key: "higher_low", column: "higherLowPct", says: "Its higher low's height above the 60-day flush low, percent, as the higher-low trigger reads it (null with none standing).", unit: "%" },
  { key: "rsi", column: "rsi14", says: "RSI(14).", unit: "" },
  { key: "eps_surprise", column: "epsSurprisePct", says: "Last report's EPS against the estimate, percent.", unit: "%" },
  { key: "revenue_surprise", column: "revenueSurprisePct", says: "Last report's revenue against the estimate, percent.", unit: "%" },
  { key: "report_day_move", column: "reportDayMovePct", says: "The move on the session that traded the last report, percent.", unit: "%" },
  { key: "report_day_vs_sp", column: "reportDayVsSpPct", says: "That session's move minus the S&P's the same day, percentage points (positive = beat the S&P).", unit: "pts" },
  { key: "report_day_volume", column: "reportDayVolumeRatio", says: "That session's volume as a multiple of normal.", unit: "×" },
  { key: "report_reaction", column: "reportReaction", says: "The market's reaction to the last report: report_day_vs_sp times report_day_volume (+10 points on 2× volume = 20). Sort by it to rank a day's reports.", unit: "" },
  { key: "sessions_since_report", column: "reportSessionsAgo", says: "Sessions since the session that traded the last report (0 = today).", unit: "days" },
  { key: "revenue_growth", column: "revenueGrowthQ", says: "Revenue growth from SEC filings: the latest quarter filed against the same quarter a year before, percent. Missing when the year-ago revenue was zero or not filed.", unit: "%" },
  { key: "revenue_growth_ttm", column: "revenueGrowthTtm", says: "Revenue growth over the last 4 quarters filed against the 4 before, percent.", unit: "%" },
  { key: "eps_growth", column: "epsGrowthQ", says: "Diluted EPS growth from SEC filings: the latest quarter against the same quarter a year before, percent. Missing when the year-ago EPS was zero or a loss.", unit: "%" },
  { key: "eps_growth_ttm", column: "epsGrowthTtm", says: "Diluted EPS growth over the last 4 quarters against the 4 before, percent; missing when the earlier 4 were zero or a loss.", unit: "%" },
  { key: "gross_margin", column: "grossMargin", says: "Gross profit as a percent of revenue over the last 4 quarters filed.", unit: "%" },
  { key: "operating_margin", column: "operatingMargin", says: "Operating income as a percent of revenue over the last 4 quarters filed.", unit: "%" },
  { key: "roe", column: "returnOnEquity", says: "Return on equity: net income over the last 4 quarters against shareholders' equity at the latest quarter's end, percent. Missing when equity is zero or negative.", unit: "%" },
  { key: "fcf_margin", column: "fcfMargin", says: "Free cash flow (operating cash flow less capital spending) as a percent of revenue, for the last fiscal year filed.", unit: "%" },
];

/** The filters read from a company's SEC filings; an answer showing one also shows the quarter they are as of. */
export const FIGURE_KEYS: ReadonlySet<string> = new Set(["revenue_growth", "revenue_growth_ttm", "eps_growth", "eps_growth_ttm", "gross_margin", "operating_margin", "roe", "fcf_margin"]);

export const BOOLEAN_FIELDS = [
  { key: "sma50_rising", column: "sma50Rising", says: "The 50-day average is rising over the last month (the trend measure)." },
  { key: "sma200_rising", column: "sma200Rising", says: "The 200-day average is rising over the last month (the trend measure)." },
] as const;

export const TRENDS = ["UPTREND", "PULLBACK_IN_UPTREND", "BASING", "DOWNTREND", "BROKEN"] as const;

/** What the table has no data for, named on every answer so nobody guesses it. */
export const ABSENT =
  "No data for estimate revisions, forward estimates or fund holdings. Report results go back to Nov 8, 2026 (the vendor serves a month back; the history grows nightly), so an older last report reads as none. " +
  "Growth, margins and returns are from SEC filings (10-Q and 10-K): a company that files 20-F or 40-F, or doesn't file a figure (most banks have no revenue line), has it missing, never zero; the latest quarter can be one behind the last report until its 10-Q is filed.";

export interface ScreenArgs {
  ranges: Record<string, RangeFilter>;
  booleans: Record<string, boolean>;
  trend?: string[];
  marketCap?: RangeFilter;
  sectors?: string[];
  /** Report in the next N calendar days. */
  reportsWithinDays?: number;
  /** The run's analyst's universe (its sectors, market-cap band, exclusion list). */
  fence?: UniverseFence | null;
  exclude?: string[];
  sort?: { by: string; direction: "asc" | "desc" };
  limit: number;
  today: string;
}

export interface ScreenAnswer {
  total: number;
  matched: number;
  shown: ScreenStock[];
  /** The columns each shown stock is shown with: every filtered column and the sort column. */
  columns: NumericField[];
  /** Stocks left out only because they have no GICS sector yet, when a sector filter was given. */
  unclassified: number;
}

const inRange = (v: unknown, r: RangeFilter): boolean =>
  typeof v === "number" && Number.isFinite(v) && (r.min == null || v >= r.min) && (r.max == null || v <= r.max);

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** Apply the filters, sort and cut. A stock missing a filtered number does not match it. */
export function runStockScreen(stocks: ScreenStock[], args: ScreenArgs): ScreenAnswer {
  const numeric = NUMERIC_FIELDS.filter((f) => args.ranges[f.key]);
  const exclude = new Set((args.exclude ?? []).map((t) => t.toUpperCase()));
  const sectors = args.sectors?.length ? new Set(args.sectors) : null;
  let unclassified = 0;
  const matched = stocks.filter((s) => {
    if (exclude.has(s.ticker)) return false;
    for (const f of numeric) if (!inRange(s.values[f.column], args.ranges[f.key])) return false;
    for (const b of BOOLEAN_FIELDS) if (args.booleans[b.key] != null && s.values[b.column] !== args.booleans[b.key]) return false;
    if (args.trend?.length && !args.trend.includes(String(s.values.trend))) return false;
    if (args.marketCap && !inRange(s.marketCap, args.marketCap)) return false;
    if (args.reportsWithinDays != null) {
      const next = s.values.nextReportDate;
      if (typeof next !== "string") return false;
      const d = daysBetween(args.today, next);
      if (d < 0 || d > args.reportsWithinDays) return false;
    }
    if (args.fence && !checkUniverse({ ticker: s.ticker, sector: s.sector, marketCap: s.marketCap }, args.fence).inUniverse) return false;
    if (sectors && !(s.sector && sectors.has(s.sector))) {
      if (!s.sector) unclassified++;
      return false;
    }
    return true;
  });

  const sortField = args.sort ? NUMERIC_FIELDS.find((f) => f.key === args.sort!.by) : null;
  const sortValue = (s: ScreenStock): number | null => {
    if (args.sort?.by === "market_cap") return s.marketCap;
    const v = sortField ? s.values[sortField.column] : s.values.strengthRank;
    return typeof v === "number" ? v : null;
  };
  const dir = args.sort?.direction === "asc" ? 1 : -1;
  matched.sort((a, b) => {
    const va = sortValue(a);
    const vb = sortValue(b);
    if (va == null && vb == null) return a.ticker.localeCompare(b.ticker);
    if (va == null) return 1;
    if (vb == null) return -1;
    return va === vb ? a.ticker.localeCompare(b.ticker) : (va - vb) * dir;
  });

  const shownColumns = [...numeric];
  const sortCol = sortField ?? (args.sort?.by === "market_cap" ? null : NUMERIC_FIELDS.find((f) => f.key === "strength_rank")!);
  if (sortCol && !shownColumns.includes(sortCol)) shownColumns.push(sortCol);
  return { total: stocks.length, matched: matched.length, shown: matched.slice(0, args.limit), columns: shownColumns, unclassified };
}

/** One number for the table: rounded, with its unit. */
export function formatValue(v: unknown, unit: NumericField["unit"]): string {
  if (typeof v !== "number" || !Number.isFinite(v)) return "—";
  if (unit === "$") return v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(0)}M` : `$${Math.round(v).toLocaleString("en-US")}`;
  if (unit === "%") return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
  if (unit === "pts") return `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
  if (unit === "×") return `${v.toFixed(1)}×`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}
