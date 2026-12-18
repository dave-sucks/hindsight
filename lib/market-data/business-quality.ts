/**
 * The business's quality numbers from its filed annual statements (Finnhub's
 * as-reported 10-Ks, ./finnhub-financials.ts), as the compounder playbook's
 * test reads them: return on capital, and on tangible capital beside it, free
 * cash flow against net income, and the gross margin against its five-year high. Only statements filed by the
 * day asked are read, so a replay as of an earlier day sees what was filed
 * then. Pure; the loader is qualityText in lib/agent/tools/get-stock-data.ts.
 */
import type { ReportedPeriod } from "./finnhub-financials";

/** How many fiscal years the test reads. */
export const QUALITY_YEARS = 5;

/**
 * What a year's return on capital is worked from: operating income; where none is filed, income
 * before tax plus interest expense (the usual stand-in); where no interest expense is filed on its
 * own line either, income before tax alone, which reads a little low (expert review 1.0a-8).
 */
export type EarningsFrom = "OPERATING" | "PRETAX_PLUS_INTEREST" | "PRETAX";

export interface QualityYear {
  year: string;
  /** Operating income (or its stand-in, `from`) ÷ (total assets − current liabilities), %. */
  returnOnCapital: number;
  /** Goodwill plus other intangibles, % of that capital; null when the year files neither. */
  boughtPct: number | null;
  /** The same earnings ÷ that capital less goodwill and intangibles, %; null when it files neither, or they are all its capital or more. */
  returnOnTangible: number | null;
  from: EarningsFrom;
  grossMarginPct: number | null;
  freeCashFlow: number | null;
  netIncome: number | null;
}

export interface Quality {
  years: QualityYear[];
  averageReturn: number;
  lowestReturn: number;
  /** Return on tangible capital over the years that have one; null when none does. */
  averageTangible: number | null;
  lowestTangible: number | null;
  /** Goodwill and intangibles, % of capital, over the years that file them; null when none does. */
  averageBoughtPct: number | null;
  /** The years' free cash flow over their net income, %; null when the net income adds up to a loss. */
  cashPct: number | null;
  /** Points the latest gross margin sits under the years' highest; null when no gross margin is filed. */
  marginUnderHigh: number | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** A year's operating income, or its stand-in when the filing has no operating income line. */
function earningsOf(p: ReportedPeriod): { amount: number; from: EarningsFrom } | null {
  if (p.operatingIncome != null) return { amount: p.operatingIncome, from: "OPERATING" };
  const pretax = p.pretaxIncome ?? null;
  if (pretax == null) return null;
  const interest = p.interestExpense ?? null;
  return interest != null ? { amount: pretax + Math.abs(interest), from: "PRETAX_PLUS_INTEREST" } : { amount: pretax, from: "PRETAX" };
}

/**
 * Why no year could be worked out, naming the numbers the newest annual statement filed by `asOf`
 * lacks; null when some year can be (businessQuality is not null).
 */
export function qualityGap(periods: ReportedPeriod[], asOf: Date): string | null {
  const by = asOf.toISOString().slice(0, 10);
  const annual = periods.filter((p) => p.quarter == null && (p.filed == null || p.filed <= by));
  if (!annual.length) return "No annual statement is filed, so these numbers can't be worked out.";
  const latest = annual[annual.length - 1];
  const missing = [
    ...(latest.operatingIncome == null && latest.pretaxIncome == null ? ["operating income or income before tax"] : []),
    ...(latest.totalAssets == null ? ["total assets"] : []),
    ...(latest.currentLiabilities == null ? ["current liabilities"] : []),
  ];
  if (!missing.length) {
    return businessQuality(periods, asOf) ? null : "Total assets less current liabilities is not above zero in the filed years, so return on capital can't be worked out.";
  }
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} or ${missing[missing.length - 1]}`;
  return `The newest annual statement files no ${list}, so return on capital can't be worked out.`;
}

/** The last five fiscal years filed by `asOf` with a balance sheet, and the test's numbers over them. Null with none. */
export function businessQuality(periods: ReportedPeriod[], asOf: Date): Quality | null {
  const by = asOf.toISOString().slice(0, 10);
  const years = periods
    .filter((p) => p.quarter == null && (p.filed == null || p.filed <= by))
    .flatMap((p): QualityYear[] => {
      const capital = p.totalAssets != null && p.currentLiabilities != null ? p.totalAssets - p.currentLiabilities : null;
      const earned = earningsOf(p);
      if (earned == null || capital == null || !(capital > 0)) return [];
      const bought = p.goodwill == null && p.intangibles == null ? null : (p.goodwill ?? 0) + (p.intangibles ?? 0);
      const tangible = bought == null ? null : capital - bought;
      return [
        {
          year: p.period.slice(0, 4),
          returnOnCapital: round1((earned.amount / capital) * 100),
          boughtPct: bought == null ? null : round1((bought / capital) * 100),
          returnOnTangible: tangible != null && tangible > 0 ? round1((earned.amount / tangible) * 100) : null,
          from: earned.from,
          grossMarginPct: p.grossProfit != null && p.revenue ? round1((p.grossProfit / p.revenue) * 100) : null,
          freeCashFlow: p.freeCashFlow,
          netIncome: p.netIncome,
        },
      ];
    })
    .slice(-QUALITY_YEARS);
  if (!years.length) return null;
  const returns = years.map((y) => y.returnOnCapital);
  const tangibles = years.flatMap((y) => (y.returnOnTangible != null ? [y.returnOnTangible] : []));
  const boughts = years.flatMap((y) => (y.boughtPct != null ? [y.boughtPct] : []));
  const mean = (ns: number[]) => (ns.length ? round1(ns.reduce((n, r) => n + r, 0) / ns.length) : null);
  const cash = years.reduce((n, y) => n + (y.freeCashFlow ?? 0), 0);
  const income = years.reduce((n, y) => n + (y.netIncome ?? 0), 0);
  const margins = years.flatMap((y) => (y.grossMarginPct != null ? [y.grossMarginPct] : []));
  return {
    years,
    averageReturn: round1(returns.reduce((n, r) => n + r, 0) / returns.length),
    lowestReturn: Math.min(...returns),
    averageTangible: mean(tangibles),
    lowestTangible: tangibles.length ? Math.min(...tangibles) : null,
    averageBoughtPct: mean(boughts),
    cashPct: income > 0 && years.every((y) => y.freeCashFlow != null && y.netIncome != null) ? Math.round((cash / income) * 100) : null,
    marginUnderHigh: margins.length ? round1(Math.max(...margins) - margins[margins.length - 1]) : null,
  };
}

const pct = (n: number | null) => (n == null ? "—" : `${n.toFixed(1)}%`);

/** The numbers as the Writer reads them: a row per measure, a column per fiscal year, then the five years together. */
export function businessQualityText(ticker: string, q: Quality | null, gap?: string | null): string {
  const head = `## $${ticker.toUpperCase()}'s returns, from its filed annual statements`;
  if (!q) return `${head}\n${gap ?? "No annual statement with a balance sheet is filed, so these numbers can't be worked out."}`;
  const col = (s: string) => s.padStart(8);
  const row = (label: string, cells: string[]) => label.padEnd(30) + cells.map(col).join("");
  const span = q.years.length === 1 ? `Fiscal year ${q.years[0].year}` : `Fiscal years ${q.years[0].year}–${q.years[q.years.length - 1].year}`;
  // Only a business that files goodwill or intangibles gets the tangible rows: for any other they would repeat the first.
  const bought = q.averageBoughtPct != null;
  return [
    head,
    `${span}${q.years.length < QUALITY_YEARS ? `: only ${q.years.length} filed with a balance sheet` : ""}. Return on capital is operating income ÷ (total assets − current liabilities).${bought ? " Return on tangible capital is the same without goodwill and intangible assets, what the company paid for the companies it bought." : ""}${standInWords(q.years)}`,
    "",
    row("Fiscal year", q.years.map((y) => y.year)),
    row("Return on capital", q.years.map((y) => pct(y.returnOnCapital))),
    ...(bought
      ? [
          row("Goodwill and intangibles", q.years.map((y) => (y.boughtPct != null ? `${Math.round(y.boughtPct)}%` : "—"))),
          row("Return on tangible capital", q.years.map((y) => pct(y.returnOnTangible))),
        ]
      : []),
    row("Gross margin", q.years.map((y) => pct(y.grossMarginPct))),
    row("Free cash flow ÷ net income", q.years.map((y) => (y.freeCashFlow != null && y.netIncome != null && y.netIncome > 0 ? `${Math.round((y.freeCashFlow / y.netIncome) * 100)}%` : "—"))),
    "",
    `The years together: return on capital averaged ${pct(q.averageReturn)}, lowest ${pct(q.lowestReturn)}; ` +
      (bought ? `${tangibleWords(q)}; ` : "") +
      (q.cashPct != null ? `free cash flow was ${q.cashPct}% of net income; ` : `${noCashWhy(q.years)}, so there is no cash ratio; `) +
      (q.marginUnderHigh != null ? `the latest gross margin is ${q.marginUnderHigh.toFixed(1)} points under the years' high.` : "no gross margin is filed."),
  ].join("\n");
}

/** The tangible return over the years, and the years with none because goodwill and intangibles were all the capital or more. */
function tangibleWords(q: Quality): string {
  const share = `goodwill and intangibles were ${Math.round(q.averageBoughtPct!)}% of its capital`;
  const none = q.years.filter((y) => y.boughtPct != null && y.returnOnTangible == null).map((y) => y.year);
  const noneWords = none.length ? `goodwill and intangibles were all its capital or more in ${none.join(", ")}, so there is no tangible return then` : "";
  if (q.averageTangible == null) return `${share}; ${noneWords}`;
  return `on tangible capital it averaged ${pct(q.averageTangible)}, lowest ${pct(q.lowestTangible)}, and ${share}${noneWords ? `; ${noneWords}` : ""}`;
}

/** Which years stand in for operating income, and with what: "" when every year files it. */
function standInWords(years: QualityYear[]): string {
  const when = (ys: QualityYear[]) => (ys.length === years.length ? "in these years" : `for ${ys.map((y) => y.year).join(", ")}`);
  const plus = years.filter((y) => y.from === "PRETAX_PLUS_INTEREST");
  const alone = years.filter((y) => y.from === "PRETAX");
  return [
    plus.length ? ` No operating income is filed ${when(plus)}, so it is income before tax plus interest expense, the usual stand-in.` : "",
    alone.length ? ` No operating income or interest expense is filed ${when(alone)}, so it is income before tax alone, and the return reads a little low.` : "",
  ].join("");
}

/** Why there is no cash ratio, naming the number that isn't filed. */
function noCashWhy(years: QualityYear[]): string {
  const noCash = years.filter((y) => y.freeCashFlow == null).map((y) => y.year);
  const noIncome = years.filter((y) => y.netIncome == null).map((y) => y.year);
  if (noCash.length) return `free cash flow can't be worked out for ${noCash.join(", ")} (no operating cash flow or capital spending is filed)`;
  if (noIncome.length) return `no net income is filed for ${noIncome.join(", ")}`;
  return "net income added up to a loss";
}
