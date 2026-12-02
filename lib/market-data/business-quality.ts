/**
 * The business's quality numbers from its filed annual statements (Finnhub's
 * as-reported 10-Ks, ./finnhub-financials.ts), as the compounder playbook's
 * test reads them: return on capital, free cash flow against net income, and
 * the gross margin against its five-year high. Only statements filed by the
 * day asked are read, so a replay as of an earlier day sees what was filed
 * then. Pure; the loader is lib/agent/context/quality.ts.
 */
import type { ReportedPeriod } from "./finnhub-financials";

/** How many fiscal years the test reads. */
export const QUALITY_YEARS = 5;

export interface QualityYear {
  year: string;
  /** Operating income ÷ (total assets − current liabilities), %. */
  returnOnCapital: number;
  grossMarginPct: number | null;
  freeCashFlow: number | null;
  netIncome: number | null;
}

export interface Quality {
  years: QualityYear[];
  averageReturn: number;
  lowestReturn: number;
  /** The years' free cash flow over their net income, %; null when the net income adds up to a loss. */
  cashPct: number | null;
  /** Points the latest gross margin sits under the years' highest; null when no gross margin is filed. */
  marginUnderHigh: number | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The last five fiscal years filed by `asOf` with a balance sheet, and the test's numbers over them. Null with none. */
export function businessQuality(periods: ReportedPeriod[], asOf: Date): Quality | null {
  const by = asOf.toISOString().slice(0, 10);
  const years = periods
    .filter((p) => p.quarter == null && (p.filed == null || p.filed <= by))
    .flatMap((p): QualityYear[] => {
      const capital = p.totalAssets != null && p.currentLiabilities != null ? p.totalAssets - p.currentLiabilities : null;
      if (p.operatingIncome == null || capital == null || !(capital > 0)) return [];
      return [
        {
          year: p.period.slice(0, 4),
          returnOnCapital: round1((p.operatingIncome / capital) * 100),
          grossMarginPct: p.grossProfit != null && p.revenue ? round1((p.grossProfit / p.revenue) * 100) : null,
          freeCashFlow: p.freeCashFlow,
          netIncome: p.netIncome,
        },
      ];
    })
    .slice(-QUALITY_YEARS);
  if (!years.length) return null;
  const returns = years.map((y) => y.returnOnCapital);
  const cash = years.reduce((n, y) => n + (y.freeCashFlow ?? 0), 0);
  const income = years.reduce((n, y) => n + (y.netIncome ?? 0), 0);
  const margins = years.flatMap((y) => (y.grossMarginPct != null ? [y.grossMarginPct] : []));
  return {
    years,
    averageReturn: round1(returns.reduce((n, r) => n + r, 0) / returns.length),
    lowestReturn: Math.min(...returns),
    cashPct: income > 0 && years.every((y) => y.freeCashFlow != null && y.netIncome != null) ? Math.round((cash / income) * 100) : null,
    marginUnderHigh: margins.length ? round1(Math.max(...margins) - margins[margins.length - 1]) : null,
  };
}

const pct = (n: number | null) => (n == null ? "—" : `${n.toFixed(1)}%`);

/** The numbers as the Writer reads them: a row per measure, a column per fiscal year, then the five years together. */
export function businessQualityText(ticker: string, q: Quality | null): string {
  const head = `## $${ticker.toUpperCase()}'s returns, from its filed annual statements`;
  if (!q) return `${head}\nNo annual statement with a balance sheet is filed, so these numbers can't be worked out.`;
  const col = (s: string) => s.padStart(8);
  const row = (label: string, cells: string[]) => label.padEnd(30) + cells.map(col).join("");
  const span = q.years.length === 1 ? `Fiscal year ${q.years[0].year}` : `Fiscal years ${q.years[0].year}–${q.years[q.years.length - 1].year}`;
  return [
    head,
    `${span}${q.years.length < QUALITY_YEARS ? `: only ${q.years.length} filed with a balance sheet` : ""}. Return on capital is operating income ÷ (total assets − current liabilities).`,
    "",
    row("Fiscal year", q.years.map((y) => y.year)),
    row("Return on capital", q.years.map((y) => pct(y.returnOnCapital))),
    row("Gross margin", q.years.map((y) => pct(y.grossMarginPct))),
    row("Free cash flow ÷ net income", q.years.map((y) => (y.freeCashFlow != null && y.netIncome != null && y.netIncome > 0 ? `${Math.round((y.freeCashFlow / y.netIncome) * 100)}%` : "—"))),
    "",
    `The years together: return on capital averaged ${pct(q.averageReturn)}, lowest ${pct(q.lowestReturn)}; ` +
      (q.cashPct != null ? `free cash flow was ${q.cashPct}% of net income; ` : "net income was a loss or wasn't filed, so there is no cash ratio; ") +
      (q.marginUnderHigh != null ? `the latest gross margin is ${q.marginUnderHigh.toFixed(1)} points under the years' high.` : "no gross margin is filed."),
  ].join("\n");
}
