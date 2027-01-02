/**
 * Each company's reported figures, from its SEC filings (review 5.9-1 and
 * 5.9-2's growth and margins): about two years of quarters and the fiscal
 * years around them, and the screen table's columns computed from them.
 * Pure; the reader and the store are sec-frames.ts.
 *
 * The source is the SEC's XBRL frames API: one call returns one figure for
 * every filer for one calendar period (`CY2026Q3` a quarter, `CY2025` a
 * year, `CY2026Q3I` a balance-sheet date). A frame holds the period that
 * best fits the calendar one, so a fiscal quarter ending in August sits in
 * CY2026Q3; the quarters here are matched by their own dates, never by the
 * frame's name.
 *
 * Companies tag the same figure with different concepts. Each figure takes
 * the first concept a company reported for that period, in the fixed order
 * of FIGURES below; that order is the one place it is written.
 *
 * A company's fourth fiscal quarter is usually filed only inside its 10-K's
 * year. When a quarter's figure is missing, it is the year's minus its three
 * other quarters (EPS too, so a fourth quarter's EPS is approximate when the
 * share count moved during the year).
 *
 * Cash flow in a 10-Q is year-to-date, which no frame holds, so operating
 * cash flow and capital spending are read for fiscal years only.
 *
 * A figure a company didn't file (a foreign filer on 20-F or 40-F, a small
 * filer that tags little, a bank with no revenue line) is missing, never zero.
 */

/** One figure: the concepts that carry it, first present wins, and the frames it is read in. */
export interface FigureSpec {
  key: FigureKey;
  concepts: readonly string[];
  /** The XBRL unit in the frame's URL. */
  unit: "USD" | "USD-per-shares";
  /** Which frames: quarters and years (duration), years only (cash flow), or quarter ends (the balance sheet). */
  read: "duration" | "years" | "instant";
}

export type FigureKey =
  | "revenue"
  | "netIncome"
  | "eps"
  | "grossProfit"
  | "costOfRevenue"
  | "operatingIncome"
  | "operatingCashFlow"
  | "capex"
  | "equity";

/** Every figure, and the concepts tried for it in order. */
export const FIGURES: readonly FigureSpec[] = [
  { key: "revenue", unit: "USD", read: "duration", concepts: ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax", "RevenuesNetOfInterestExpense"] },
  { key: "netIncome", unit: "USD", read: "duration", concepts: ["NetIncomeLoss", "NetIncomeLossAvailableToCommonStockholdersBasic", "ProfitLoss"] },
  { key: "eps", unit: "USD-per-shares", read: "duration", concepts: ["EarningsPerShareDiluted", "EarningsPerShareBasic"] },
  { key: "grossProfit", unit: "USD", read: "duration", concepts: ["GrossProfit"] },
  /** Read only to make gross profit (revenue minus it) for a company that files no gross profit line. */
  { key: "costOfRevenue", unit: "USD", read: "duration", concepts: ["CostOfRevenue", "CostOfGoodsAndServicesSold"] },
  { key: "operatingIncome", unit: "USD", read: "duration", concepts: ["OperatingIncomeLoss"] },
  { key: "operatingCashFlow", unit: "USD", read: "years", concepts: ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"] },
  { key: "capex", unit: "USD", read: "years", concepts: ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"] },
  { key: "equity", unit: "USD", read: "instant", concepts: ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"] },
];

/** One row of a frame, as the SEC sends it. */
export interface FrameRow {
  cik: number;
  start?: string;
  end: string;
  val: number;
}

/** One company's figures for one frame: a quarter or a fiscal year. */
export interface CompanyPeriodValues {
  frame: string;
  /** The period's first and last day (YYYY-MM-DD); start is null when only the balance sheet was filed for it. */
  start: string | null;
  end: string;
  revenue: number | null;
  netIncome: number | null;
  eps: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  operatingCashFlow: number | null;
  capex: number | null;
  /** Shareholders' equity at the quarter's end (quarter frames only). */
  equity: number | null;
}

type DurationKey = "revenue" | "netIncome" | "eps" | "grossProfit" | "operatingIncome" | "operatingCashFlow" | "capex";

const DAY = 86_400_000;
const dayNum = (d: string) => Date.parse(`${d}T12:00:00Z`) / DAY;
const daysApart = (a: string, b: string) => Math.round(dayNum(a) - dayNum(b));
const plusDays = (d: string, n: number) => new Date((dayNum(d) + n) * DAY).toISOString().slice(0, 10);

export const isQuarterFrame = (frame: string) => /^CY\d{4}Q[1-4]$/.test(frame);
export const isYearFrame = (frame: string) => /^CY\d{4}$/.test(frame);

/**
 * The frames read on a day: the calendar quarter it falls in and the eleven
 * before, and the three calendar years. Eight quarters back from a company's
 * latest is two years; the oldest of them can be a fourth quarter, made from
 * its year and the three quarters before it, so the quarters reach three
 * further back.
 */
export function framesFor(today: string): { quarters: string[]; years: string[] } {
  const y = Number(today.slice(0, 4));
  const q = Math.floor((Number(today.slice(5, 7)) - 1) / 3) + 1;
  const quarters: string[] = [];
  for (let i = 0; i < 12; i++) {
    const n = y * 4 + (q - 1) - i;
    quarters.push(`CY${Math.floor(n / 4)}Q${(n % 4) + 1}`);
  }
  return { quarters, years: [`CY${y}`, `CY${y - 1}`, `CY${y - 2}`] };
}

/** The frames a figure is read in, for a quarter or year frame: the frame's own name, or the quarter's balance-sheet date. */
export function frameUrlsFor(frame: string): { figure: FigureSpec; concept: string; period: string }[] {
  const quarter = isQuarterFrame(frame);
  const out: { figure: FigureSpec; concept: string; period: string }[] = [];
  for (const figure of FIGURES) {
    if (figure.read === "years" && quarter) continue;
    if (figure.read === "instant" && !quarter) continue;
    const period = figure.read === "instant" ? `${frame}I` : frame;
    for (const concept of figure.concepts) out.push({ figure, concept, period });
  }
  return out;
}

/** Do two rows cover the same period (ends, and starts when both have one, within 3 days)? */
const samePeriod = (a: FrameRow, b: FrameRow) =>
  Math.abs(daysApart(a.end, b.end)) <= 3 && (a.start == null || b.start == null || Math.abs(daysApart(a.start, b.start)) <= 3);

/**
 * One frame's figures for every company in it, keyed by CIK, from the SEC's
 * replies to that frame's calls (concept name → its rows; a concept with no
 * frame is absent or empty). Each figure is the first concept the company
 * reported, in FIGURES order.
 *
 * A frame can hold two of one company's periods under two concepts (a
 * company with 12- and 16-week quarters: revenue for one quarter, the same
 * revenue under another concept for the next). The row is one period: the
 * first duration figure found sets it (revenue first), and a figure filed for
 * another period is left out of this row; the balance sheet counts only at
 * that period's end. With no duration figure, the row is the balance sheet's
 * date alone. Revenue is the first concept at least as large as the period's
 * net income, operating income and gross profit. Gross profit with no line of
 * its own is revenue minus the cost of revenue when both were filed.
 */
export function periodsFromFrame(frame: string, replies: ReadonlyMap<string, readonly FrameRow[]>): Map<number, CompanyPeriodValues> {
  const quarter = isQuarterFrame(frame);
  const figures = FIGURES.filter((f) => !(f.read === "years" && quarter) && !(f.read === "instant" && !quarter));
  // Each company's rows per figure, in concept order.
  const rows = new Map<number, Partial<Record<FigureKey, FrameRow[]>>>();
  for (const figure of figures) {
    for (const concept of figure.concepts) {
      for (const row of replies.get(concept) ?? []) {
        if (typeof row.val !== "number" || !Number.isFinite(row.val)) continue;
        const g = rows.get(row.cik) ?? {};
        (g[figure.key] ??= []).push(row);
        rows.set(row.cik, g);
      }
    }
  }
  const out = new Map<number, CompanyPeriodValues>();
  for (const [cik, g] of rows) {
    const anchor = figures.filter((f) => f.read !== "instant").map((f) => g[f.key]?.[0]).find((r) => r != null) ?? g.equity?.[0];
    if (!anchor) continue;
    const v = (k: FigureKey, ok: (val: number) => boolean = () => true): number | null => {
      const list = g[k] ?? [];
      const hit = list.find((r) => (k === "equity" ? Math.abs(daysApart(r.end, anchor.end)) <= 3 : samePeriod(r, anchor)) && ok(r.val));
      return hit?.val ?? null;
    };
    // Revenue is at least what the company earned from it: a concept smaller than its
    // net income, operating income or gross profit is a footnote line (a bank's
    // "Revenues" for its fee income alone), and the next concept is tried.
    const floor = Math.max(0, v("netIncome") ?? 0, v("operatingIncome") ?? 0, v("grossProfit") ?? 0);
    const revenue = v("revenue", (val) => val >= floor);
    const cost = v("costOfRevenue");
    out.set(cik, {
      frame,
      start: anchor.start ?? null,
      end: anchor.end,
      revenue,
      netIncome: v("netIncome"),
      eps: v("eps"),
      grossProfit: v("grossProfit") ?? (revenue != null && cost != null ? revenue - cost : null),
      operatingIncome: v("operatingIncome"),
      operatingCashFlow: v("operatingCashFlow"),
      capex: v("capex"),
      equity: v("equity"),
    });
  }
  return out;
}

// ── A company's quarters ────────────────────────────────────────────────────

/** One fiscal quarter in a company's series; `derived` names the figures made from the year minus its other three quarters. */
export interface Quarter extends CompanyPeriodValues {
  derived: DurationKey[];
}

/** The figures a quarter can be missing and be given from its year. */
const QUARTER_KEYS = ["revenue", "netIncome", "eps", "grossProfit", "operatingIncome"] as const;

/**
 * A company's quarters, oldest first, with each fourth quarter's missing
 * figures made from its fiscal year: the year's figure minus the three
 * quarters inside it, when all three were filed. The fourth quarter is the
 * one ending within a week of the year's end; one with no row at all (only
 * the year was filed) is added.
 */
export function quarterSeries(periods: readonly CompanyPeriodValues[]): Quarter[] {
  const quarters: Quarter[] = periods
    .filter((p) => isQuarterFrame(p.frame))
    .map((p) => ({ ...p, derived: [] as DurationKey[] }))
    .sort((a, b) => a.end.localeCompare(b.end));
  const years = periods.filter((p) => isYearFrame(p.frame) && p.start != null);
  for (const year of years) {
    const inside = quarters.filter((q) => q.end > year.start! && daysApart(year.end, q.end) >= 45);
    if (inside.length !== 3) continue;
    let q4 = quarters.find((q) => Math.abs(daysApart(q.end, year.end)) <= 7);
    if (!q4) {
      q4 = {
        frame: year.frame,
        start: null,
        end: year.end,
        revenue: null,
        netIncome: null,
        eps: null,
        grossProfit: null,
        operatingIncome: null,
        operatingCashFlow: null,
        capex: null,
        equity: null,
        derived: [],
      };
      quarters.push(q4);
    }
    for (const k of QUARTER_KEYS) {
      if (q4[k] != null) continue;
      const total = year[k];
      if (total == null || inside.some((q) => q[k] == null)) continue;
      // Rounded to 4 places: EPS subtracted in floating point leaves a tail (2.5900000000000007).
      q4[k] = Math.round((total - inside.reduce((s, q) => s + (q[k] as number), 0)) * 1e4) / 1e4;
      q4.derived.push(k);
    }
    if (q4.derived.length > 0 && q4.start == null) q4.start = plusDays(inside[inside.length - 1].end, 1);
  }
  return quarters.sort((a, b) => a.end.localeCompare(b.end));
}

/** Is `later` the quarter after `earlier` (its end 70–110 days on)? */
const next = (earlier: string, later: string) => {
  const d = daysApart(later, earlier);
  return d >= 70 && d <= 110;
};

/**
 * The latest `n` back-to-back quarters for which `has` holds, newest first,
 * or null when a quarter in the run is missing. The run starts at the latest
 * quarter that has the figure.
 */
export function lastQuarters(series: readonly Quarter[], n: number, has: (q: Quarter) => boolean): Quarter[] | null {
  const withIt = series.filter(has);
  const out: Quarter[] = [];
  for (let i = withIt.length - 1; i >= 0 && out.length < n; i--) {
    const q = withIt[i];
    if (out.length > 0 && !next(q.end, out[out.length - 1].end)) return null;
    out.push(q);
  }
  return out.length === n ? out : null;
}

// ── The screen's columns ────────────────────────────────────────────────────

export interface FigureColumns {
  /** Revenue growth: the latest quarter against the same quarter a year before, and the last 4 quarters against the 4 before, percent. */
  revenueGrowthQ: number | null;
  revenueGrowthTtm: number | null;
  /** EPS growth the same two ways, percent; none when the year-ago EPS was zero or a loss. */
  epsGrowthQ: number | null;
  epsGrowthTtm: number | null;
  /** The latest quarter's revenue growth on the year minus the quarter before's, percentage points. */
  growthChange: number | null;
  /** Over the last 4 quarters, percent of revenue. */
  grossMargin: number | null;
  operatingMargin: number | null;
  /** The latest quarter's own operating margin minus the same quarter's a year before, percentage points. */
  operatingMarginChange: number | null;
  /** Net income over the last 4 quarters against shareholders' equity at the latest quarter's end, percent; none when equity is zero or negative. */
  returnOnEquity: number | null;
  /** Operating cash flow minus capital spending, percent of revenue, for the last fiscal year filed. */
  fcfMargin: number | null;
  /** The last day of the one quarter every quarter-based column above rests on, so a reader sees how old the figures are. */
  lastQuarterEnd: string | null;
}

export const NO_FIGURES: FigureColumns = {
  revenueGrowthQ: null,
  revenueGrowthTtm: null,
  epsGrowthQ: null,
  epsGrowthTtm: null,
  growthChange: null,
  grossMargin: null,
  operatingMargin: null,
  operatingMarginChange: null,
  returnOnEquity: null,
  fcfMargin: null,
  lastQuarterEnd: null,
};

const r1 = (n: number | null) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10) / 10);

/** Growth from a base, percent; none when the base is zero or negative (a loss or no revenue has no growth rate). */
export const growthPct = (now: number, base: number): number | null => (base > 0 ? r1(((now - base) / base) * 100) : null);

const sum = (qs: readonly Quarter[], k: (typeof QUARTER_KEYS)[number]) => qs.reduce((s, q) => s + (q[k] as number), 0);

/** The quarter ending a year before `q` (within 20 days) for which `has` holds. */
const yearBefore = (series: readonly Quarter[], q: Quarter, has: (x: Quarter) => boolean) =>
  series.find((x) => has(x) && Math.abs(daysApart(q.end, x.end) - 365) <= 20);

/** A quarter's figure against the quarter a year before it; none when the quarter lacks it. */
function yearOverYear(series: readonly Quarter[], latest: Quarter, k: (typeof QUARTER_KEYS)[number]): number | null {
  if (latest[k] == null) return null;
  const ago = yearBefore(series, latest, (q) => q[k] != null);
  return ago ? growthPct(latest[k] as number, ago[k] as number) : null;
}

/** The latest quarter's revenue growth on the year minus the quarter before's, percentage points; none when either is. */
function growthChange(series: readonly Quarter[], latest: Quarter): number | null {
  const before = series.find((q) => next(q.end, latest.end));
  const now = yearOverYear(series, latest, "revenue");
  const then = before ? yearOverYear(series, before, "revenue") : null;
  return now != null && then != null ? r1(now - then) : null;
}

/** One quarter's own operating margin, percent of revenue, unrounded. */
const quarterMargin = (q: Quarter | undefined): number | null =>
  q?.operatingIncome != null && q.revenue != null && q.revenue > 0 ? (q.operatingIncome / q.revenue) * 100 : null;

/** The latest quarter's operating margin minus the same quarter's a year before, percentage points; none when either is. */
function marginChange(series: readonly Quarter[], latest: Quarter): number | null {
  const now = quarterMargin(latest);
  const then = quarterMargin(yearBefore(series, latest, (q) => q.operatingIncome != null && q.revenue != null));
  return now != null && then != null ? r1(now - then) : null;
}

/** The `n` back-to-back quarters ending at the latest one, newest first, or null when one of them lacks the figure. */
function endingAt(series: readonly Quarter[], latest: Quarter, n: number, has: (q: Quarter) => boolean): Quarter[] | null {
  const run = lastQuarters(series.filter((q) => q.end <= latest.end), n, has);
  return run && run[0].end === latest.end ? run : null;
}

/** The last 4 quarters' total against the 4 before. */
function trailingGrowth(series: readonly Quarter[], latest: Quarter, k: (typeof QUARTER_KEYS)[number]): number | null {
  const eight = endingAt(series, latest, 8, (q) => q[k] != null);
  return eight ? growthPct(sum(eight.slice(0, 4), k), sum(eight.slice(4), k)) : null;
}

/** A margin over the last 4 quarters, each with both figures filed, percent of revenue. */
function trailingMargin(series: readonly Quarter[], latest: Quarter, k: "grossProfit" | "operatingIncome"): number | null {
  const four = endingAt(series, latest, 4, (q) => q[k] != null && q.revenue != null);
  if (!four) return null;
  const revenue = sum(four, "revenue");
  return revenue > 0 ? r1((sum(four, k) / revenue) * 100) : null;
}

/**
 * The screen table's columns from one company's stored periods. Every
 * quarter-based column rests on one latest quarter, the newest with any
 * figure filed. A figure that quarter lacks is missing, never an older
 * quarter's.
 */
export function figureColumns(periods: readonly CompanyPeriodValues[]): FigureColumns {
  if (periods.length === 0) return NO_FIGURES;
  const series = quarterSeries(periods);
  const latest = series.filter((q) => QUARTER_KEYS.some((k) => q[k] != null)).pop() ?? null;

  const income = latest ? endingAt(series, latest, 4, (q) => q.netIncome != null) : null;
  const equity = latest?.equity ?? null;
  const returnOnEquity = income && equity != null && equity > 0 ? r1((sum(income, "netIncome") / equity) * 100) : null;

  const year = periods
    .filter((p) => isYearFrame(p.frame) && p.operatingCashFlow != null && p.capex != null && p.revenue != null)
    .sort((a, b) => a.end.localeCompare(b.end))
    .pop();
  const fcfMargin = year && year.revenue! > 0 ? r1(((year.operatingCashFlow! - year.capex!) / year.revenue!) * 100) : null;

  return {
    revenueGrowthQ: latest && yearOverYear(series, latest, "revenue"),
    revenueGrowthTtm: latest && trailingGrowth(series, latest, "revenue"),
    epsGrowthQ: latest && yearOverYear(series, latest, "eps"),
    epsGrowthTtm: latest && trailingGrowth(series, latest, "eps"),
    growthChange: latest && growthChange(series, latest),
    grossMargin: latest && trailingMargin(series, latest, "grossProfit"),
    operatingMargin: latest && trailingMargin(series, latest, "operatingIncome"),
    operatingMarginChange: latest && marginChange(series, latest),
    returnOnEquity,
    fcfMargin,
    lastQuarterEnd: latest?.end ?? null,
  };
}
