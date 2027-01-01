/**
 * The screen over the evening table (review 5.9-2): one catalog of filters,
 * each a column of ScreenRow (lib/market-data/screen-row.ts) named as the
 * trigger measures name it, and one pure function that applies them, sorts
 * and cuts. The tool is lib/agent/tools/screen-stocks.ts.
 */

import { checkUniverse, type UniverseFence } from "@/lib/agent/universe";

/** One stock as the screen reads it: its table row, market cap, and its saved GICS place (sector and sub-industry code; null when not classified yet). */
export interface ScreenStock {
  ticker: string;
  asOf: string;
  close: number;
  marketCap: number | null;
  sector: string | null;
  /** Its saved GICS sub-industry code (`StockInfo.gicsSubIndustry`), every coarser level read from it (lib/universe/gics.ts). */
  gicsSubIndustry?: string | null;
  values: Record<string, number | boolean | string | null>;
}

export interface RangeFilter {
  min?: number;
  max?: number;
}

/** A numeric filter: its key in the tool, its ScreenRow column, its group and its meaning in a few words (the tool lists them once; neighbours with the same words share them), and its unit for the table. */
export interface NumericField {
  key: string;
  /** The column's name where people read it: the run page's table header. */
  label: string;
  column: string;
  group: string;
  says: string;
  unit: "%" | "×" | "pts" | "" | "$" | "days";
}

/**
 * Every numeric filter, grouped as the tool lists them. Keys follow the
 * trigger measures: volume, strength, gap, move (prev_close, close_5d,
 * close_20d), price against an average (sma10…sma200), near the high
 * (high52, high20), higher_low, rsi, report. The company's figures (growth,
 * margins, returns) are from its SEC filings (lib/market-data/company-figures.ts).
 * "pts" are percentage points: against the S&P, or for a change column, against its own earlier quarter.
 */
export const NUMERIC_FIELDS: readonly NumericField[] = [
  { key: "volume", label: "Volume", column: "volumeRatio", group: "Volume", says: "× its 20-day normal", unit: "×" },
  { key: "dollar_volume", label: "$ volume, 50-day", column: "dollarVolume50", group: "Volume", says: "$ a day, 50-day average", unit: "$" },
  { key: "move_today", label: "Day", column: "changePct", group: "Moves", says: "% vs prior close", unit: "%" },
  { key: "gap", label: "Gap", column: "gapPct", group: "Moves", says: "% open vs prior close", unit: "%" },
  { key: "move_5d", label: "5-day", column: "move5dPct", group: "Moves", says: "% over that many sessions", unit: "%" },
  { key: "move_20d", label: "20-day", column: "move20dPct", group: "Moves", says: "% over that many sessions", unit: "%" },
  { key: "adr", label: "Daily range", column: "adrPct", group: "Moves", says: "% usual daily range", unit: "%" },
  { key: "move_vs_adr", label: "Day ÷ range", column: "moveVsAdr", group: "Moves", says: "today's move ÷ adr", unit: "×" },
  { key: "vs_sma10", label: "vs 10-day", column: "vsSma10", group: "Trend", says: "% vs that average, + above", unit: "%" },
  { key: "vs_sma21", label: "vs 21-day", column: "vsSma21", group: "Trend", says: "% vs that average, + above", unit: "%" },
  { key: "vs_sma50", label: "vs 50-day", column: "vsSma50", group: "Trend", says: "% vs that average, + above", unit: "%" },
  { key: "vs_sma150", label: "vs 150-day", column: "vsSma150", group: "Trend", says: "% vs that average, + above", unit: "%" },
  { key: "vs_sma200", label: "vs 200-day", column: "vsSma200", group: "Trend", says: "% vs that average, + above", unit: "%" },
  { key: "trend_template", label: "Trend checks", column: "trendTemplatePassed", group: "Trend", says: "of the long uptrend's 8 checks passed: price over its 50-day over its 150-day over its 200-day (four), the 200-day rising, within 25% of the 52-week high, 30% or more off the 52-week low, ahead of the S&P over 3 and 6 months", unit: "" },
  // In the stock row's sign (ER-150): the price against the high, − below it, as the Off 52w high column reads.
  { key: "off_high52", label: "Off 52w high", column: "pctFromHigh52", group: "Trend", says: "% vs the 52-week high, − below it, 0 = at it", unit: "%" },
  { key: "days_since_high", label: "Days since high", column: "daysSinceHigh", group: "Trend", says: "sessions since that high", unit: "days" },
  { key: "off_high20", label: "Off 20-day high", column: "pctFromHigh20", group: "Trend", says: "% vs the 20-day high, − below it, 0 = at it", unit: "%" },
  { key: "base_days", label: "Base days", column: "baseDays", group: "Trend", says: "sessions in its base, — with none", unit: "days" },
  { key: "base_depth", label: "Base depth", column: "baseDepthPct", group: "Trend", says: "% base depth", unit: "%" },
  { key: "higher_low", label: "Higher low over 60-day low", column: "higherLowPct", group: "Trend", says: "% from the 60-day low up to the higher low made since, not to the price; missing with none", unit: "%" },
  { key: "rsi", label: "RSI", column: "rsi14", group: "Trend", says: "RSI 14", unit: "" },
  { key: "strength_1m", label: "vs S&P, 1-month", column: "strength1M", group: "Strength", says: "pts over that span", unit: "pts" },
  { key: "strength_3m", label: "vs S&P, 3-month", column: "strength3M", group: "Strength", says: "pts over that span", unit: "pts" },
  { key: "strength_6m", label: "vs S&P, 6-month", column: "strength6M", group: "Strength", says: "pts over that span", unit: "pts" },
  { key: "strength_12m", label: "vs S&P, 12-month", column: "strength12M", group: "Strength", says: "pts over that span", unit: "pts" },
  { key: "strength_rank", label: "Strength rank", column: "strengthRank", group: "Strength", says: "1–99, 99 strongest, weighted to 3 months", unit: "" },
  { key: "eps_surprise", label: "EPS surprise", column: "epsSurprisePct", group: "Last report (the session that traded it)", says: "% vs estimate", unit: "%" },
  { key: "revenue_surprise", label: "Revenue surprise", column: "revenueSurprisePct", group: "Last report (the session that traded it)", says: "% vs estimate", unit: "%" },
  { key: "report_day_move", label: "Report-day move", column: "reportDayMovePct", group: "Last report (the session that traded it)", says: "%", unit: "%" },
  { key: "report_day_vs_sp", label: "Report day vs S&P", column: "reportDayVsSpPct", group: "Last report (the session that traded it)", says: "pts", unit: "pts" },
  { key: "report_day_volume", label: "Report-day volume", column: "reportDayVolumeRatio", group: "Last report (the session that traded it)", says: "× normal", unit: "×" },
  { key: "report_reaction", label: "Report reaction", column: "reportReaction", group: "Last report (the session that traded it)", says: "report_day_vs_sp × report_day_volume", unit: "" },
  { key: "sessions_since_report", label: "Sessions since report", column: "reportSessionsAgo", group: "Last report (the session that traded it)", says: "0 = today", unit: "days" },
  { key: "revenue_growth", label: "Revenue growth", column: "revenueGrowthQ", group: "Growth and margins, from SEC filings", says: "% latest quarter vs a year before", unit: "%" },
  { key: "revenue_growth_ttm", label: "Revenue growth, 4 quarters", column: "revenueGrowthTtm", group: "Growth and margins, from SEC filings", says: "% last 4 quarters vs the 4 before", unit: "%" },
  { key: "eps_growth", label: "EPS growth", column: "epsGrowthQ", group: "Growth and margins, from SEC filings", says: "diluted, the same two ways; missing after a year-ago loss", unit: "%" },
  { key: "eps_growth_ttm", label: "EPS growth, 4 quarters", column: "epsGrowthTtm", group: "Growth and margins, from SEC filings", says: "diluted, the same two ways; missing after a year-ago loss", unit: "%" },
  { key: "growth_change", label: "Revenue growth change, pts", column: "growthChange", group: "Growth and margins, from SEC filings", says: "points: revenue_growth minus the quarter before's", unit: "pts" },
  { key: "gross_margin", label: "Gross margin", column: "grossMargin", group: "Growth and margins, from SEC filings", says: "%, last 4 quarters", unit: "%" },
  { key: "operating_margin", label: "Operating margin", column: "operatingMargin", group: "Growth and margins, from SEC filings", says: "%, last 4 quarters", unit: "%" },
  { key: "operating_margin_change", label: "Operating margin change, pts", column: "operatingMarginChange", group: "Growth and margins, from SEC filings", says: "points: the latest quarter's operating margin minus the year-ago quarter's", unit: "pts" },
  { key: "roe", label: "Return on equity", column: "returnOnEquity", group: "Growth and margins, from SEC filings", says: "% return on equity", unit: "%" },
  { key: "fcf_margin", label: "FCF margin", column: "fcfMargin", group: "Growth and margins, from SEC filings", says: "% of revenue, last fiscal year", unit: "%" },
];

/** The filters read from a company's SEC filings; an answer showing one also shows the quarter they are as of. */
export const FIGURE_KEYS: ReadonlySet<string> = new Set(["revenue_growth", "revenue_growth_ttm", "eps_growth", "eps_growth_ttm", "growth_change", "gross_margin", "operating_margin", "operating_margin_change", "roe", "fcf_margin"]);

/** The words a Quarter cell carries when the last report is of a quarter the figures don't hold yet. */
export const NOT_FILED = "new quarter not filed yet";

/** The yes/no filters: an average rising over the last month, as the trend measure reads it. */
export const BOOLEAN_FIELDS = [
  { key: "sma50_rising", column: "sma50Rising", group: "Trend", says: "yes/no" },
  { key: "sma200_rising", column: "sma200Rising", group: "Trend", says: "yes/no" },
] as const;

export const TRENDS = ["UPTREND", "PULLBACK_IN_UPTREND", "BASING", "DOWNTREND", "BROKEN"] as const;

/** What the table has no data for, named on every answer so nobody guesses it. */
export const ABSENT =
  "No data for estimate revisions, forward estimates or fund holdings. Report results go back to Nov 8, 2026 (the vendor serves a month back; the history grows nightly), so an older last report reads as none. " +
  "Growth, margins and returns are from SEC filings (10-Q and 10-K): a company that files 20-F or 40-F, or doesn't file a figure (most banks have no revenue line), has it missing, never zero.";

export interface ScreenArgs {
  ranges: Record<string, RangeFilter>;
  booleans: Record<string, boolean>;
  trend?: string[];
  marketCap?: RangeFilter;
  sectors?: string[];
  /** GICS industry groups (4-digit codes) or industries (6-digit), any of: a stock matches when its sub-industry is under one. */
  industries?: string[];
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
  /** Stocks that matched every other filter but have no GICS industry yet, when a sector, group or industry filter was given. */
  unclassified: number;
  /** What it hid: stocks that matched every filter but were left out, those on the exclude list by name, those outside the analyst's universe by count. */
  hidden: { excluded: string[]; outsideUniverse: number };
}

const inRange = (v: unknown, r: RangeFilter): boolean =>
  typeof v === "number" && Number.isFinite(v) && (r.min == null || v >= r.min) && (r.max == null || v <= r.max);

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** A report dated more than this many days after a quarter's end is of a later quarter: a quarter is reported within about 60 days, the next one no sooner than about 100. */
const REPORT_LAG_DAYS = 95;

/** The Quarter cell: the quarter end the row's figures are of, marked when the last report is of a later quarter whose filing the figures don't hold yet. */
export function quarterCell(lastQuarterEnd: unknown, lastReportDate: unknown): string {
  if (typeof lastQuarterEnd !== "string") return "—";
  const newer = typeof lastReportDate === "string" && daysBetween(lastQuarterEnd, lastReportDate) > REPORT_LAG_DAYS;
  return newer ? `${lastQuarterEnd} (${NOT_FILED})` : lastQuarterEnd;
}

/**
 * Apply the filters, sort and cut. A stock missing a filtered number does not
 * match it. A stock that matched every filter but is on the exclude list, or
 * outside the analyst's universe, is hidden and counted; one that matched
 * every other filter but has no GICS industry yet, when a sector, group or
 * industry was asked, is counted too.
 */
export function runStockScreen(stocks: ScreenStock[], args: ScreenArgs): ScreenAnswer {
  const numeric = NUMERIC_FIELDS.filter((f) => args.ranges[f.key]);
  const exclude = new Set((args.exclude ?? []).map((t) => t.toUpperCase()));
  const sectors = args.sectors?.length ? new Set(args.sectors) : null;
  const industries = args.industries?.length ? args.industries : null;
  let unclassified = 0;
  const hidden = { excluded: [] as string[], outsideUniverse: 0 };
  const passes = (s: ScreenStock): boolean => {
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
    return true;
  };
  const matched = stocks.filter((s) => {
    if (!passes(s)) return false;
    const classified = !!s.sector && (!industries || !!s.gicsSubIndustry);
    if ((sectors || industries) && classified) {
      if (sectors && !sectors.has(s.sector!)) return false;
      if (industries && !industries.some((code) => s.gicsSubIndustry!.startsWith(code))) return false;
    }
    if (exclude.has(s.ticker)) {
      hidden.excluded.push(s.ticker);
      return false;
    }
    if (args.fence && !checkUniverse({ ticker: s.ticker, sector: s.sector, marketCap: s.marketCap }, args.fence).inUniverse) {
      hidden.outsideUniverse++;
      return false;
    }
    if ((sectors || industries) && !classified) {
      unclassified++;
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
  return { total: stocks.length, matched: matched.length, shown: matched.slice(0, args.limit), columns: shownColumns, unclassified, hidden };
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
