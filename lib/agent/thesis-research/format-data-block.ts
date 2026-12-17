/**
 * format-data-block.ts: the section writers of a stock's market facts, and the two texts printed from them.
 *
 * `formatStockData` is get_stocks' text for each stock it reads at row or full (lib/agent/tools/get-stock-data.ts): at row the chart's
 * levels, the last report and the next, Wall Street with its change over the month, and the valuation; at full the
 * same, the reports before with how each day traded, then the five years of financials, the returns on capital, insider
 * trades and an event date on file. `formatDataBlock` is the Writer's own pull (pull-data.ts), sent up front to the
 * Writer, the trigger run and After the buy until they read get_stocks: the same section writers in its own order,
 * with its day, company, peers and filings sections.
 */

import { FLUSH_LOOKBACK, type PriceStructure, type ReportDay } from "@/lib/market-data/price-structure";
import { epsDetail, type StreetFacts } from "@/lib/market-data/street-consensus";
import { trailingPe, valuationLines } from "@/lib/agent/thesis-research/valuation";
import type { StockGics } from "@/lib/universe/stock-gics";
import { insiderDays } from "@/lib/agent/thesis-research/data/insider-activity";
import type { ReportRow, Reports } from "@/lib/agent/thesis-research/data/reports";
import type { CatalystOnFile } from "@/lib/agent/thesis-research/catalyst-on-file";

export interface StockDataInput {
  ticker: string;
  companyName?: string | null;
  exchange?: string | null;
  /** The saved GICS place and who set it; null when the stock isn't classified yet. */
  gics?: StockGics | null;
  /** Other vendors' words for the company, to pick or check the classification by. */
  classificationHints?: { finnhub: string | null; sic: string | null } | null;
  quote?: {
    current: number | null;
    changePercent: number | null;
    open?: number | null;
    dayHigh?: number | null;
    dayLow?: number | null;
    /** Shares outstanding × the live price. */
    marketCap?: number | null;
  };
  /** How old the price is, in words, when it isn't live (lib/market-data/quote-age.ts); absent when it is. */
  priceWarning?: string | null;
  /** The chart (lib/market-data/price-structure.ts) + which feed its volume came from, and today's session so far. */
  technicals?: (Omit<PriceStructure, "verdict"> & { volumeFeed?: "sip" | "iex"; today?: { gapPct: number | null } | null }) | null;
}

export interface FinancialsInput {
  annual: {
    year: string;
    revenue: number | null;
    revenueGrowthPct: number | null;
    grossProfit: number | null;
    grossMarginPct: number | null;
    ebitda: number | null;
    ebitdaMarginPct: number | null;
    netIncome: number | null;
    netMarginPct: number | null;
    dilutedEps: number | null;
    epsGrowthPct: number | null;
    operatingCashFlow: number | null;
    capex: number | null;
    freeCashFlow: number | null;
  }[];
  forwardEstimates: {
    year: string;
    revenue: number | null;
    revenueGrowthPct: number | null;
    eps: number | null;
    epsGrowthPct: number | null;
  }[];
  ratios: {
    pe: number | null;
    pegRatio: number | null;
    debtToEquity: number | null;
    currentRatio: number | null;
    roa: number | null;
    roe: number | null;
    roic: number | null;
  } | null;
  /** Shares outstanding (Finnhub profile); the pull prices the market cap with it. */
  sharesOutstanding?: number | null;
  /** The currency the company reports in (Finnhub profile); the valuation leaves its figures out when it isn't dollars. */
  reportingCurrency?: string | null;
  errors?: string[];
}

interface AnalystCoverageInput {
  consensus: {
    rating: string;
    bullish: number;
    neutral: number;
    bearish: number;
    totalAnalysts: number;
    asOf: string | null;
  } | null;
  priceTargets: {
    low: number | null;
    average: number | null;
    median: number | null;
    high: number | null;
    currentPrice: number | null;
    impliedUpsidePct: number | null;
    numAnalysts: number | null;
    asOf?: string;
  } | null;
  /** The newest StreetConsensus row (the coverage loader's `street`). */
  street?: StreetFacts | null;
  /** The newest row from about a month ago (monthAgoStreetRows): which way the Street moved. Undefined: not read. */
  monthAgo?: StreetFacts | null;
  errors?: string[];
}

export interface InsiderInput {
  windowDays: number;
  netDirection: "BUYING" | "SELLING" | "MIXED" | "FLAT";
  netValue: number;
  /** The part of the net made on plans set in advance (10b5-1); absent on a case saved before. */
  plannedValue?: number;
  totalTxns: number;
  topInsiders: { name: string; role: string; netValue: number; netShares: number; txnCount: number }[];
  recentTxns: {
    date: string;
    insider: string;
    role: string;
    side: "BUY" | "SELL";
    shares: number;
    avgPrice: number;
    value: number;
    /** How many fills the line sums (insiderDays); absent on a case saved before, one fill each. */
    count?: number;
    /** Made under a trading plan set in advance (10b5-1); absent on a case saved before. */
    planned?: true;
  }[];
}

interface PeersInput {
  peers: string[];
  comparison: {
    ticker: string;
    marketCap: number | null;
    peRatio: number | null;
    revenueGrowthYoYPct: number | null;
    ytdReturnPct: number | null;
  }[];
  errors?: string[];
}

interface FilingsInput {
  filings: { type: string; date: string; description: string; tier?: string; items?: string[]; url?: string }[];
  /** Set when EDGAR couldn't be read — said in words, never as "no filings". */
  error?: string;
}

export interface DataBlockInputs {
  ticker: string;
  pulledAt: Date;
  /**
     * Our history with the stock, as get_stocks writes it for every agent (formatTickerHistory): what we hold, our closed
     * trades on it with their result, the last thesis and what it believed, other seats' coverage and trades. Null when
     * there is none or the lookup failed: nothing is printed, never "no history".
     */
  history?: string | null;
  stockData: StockDataInput;
  financials: FinancialsInput | null;
  analystCoverage: AnalystCoverageInput | null;
  insider: InsiderInput | null;
  /**
     * The stock's reports (./data/reports.ts), get_stocks's: the last report and how many days ago (a drift window is
     * read off it), the next with its estimates, the beats over the last four, each report with how the stock traded it.
     * One section, the same as every agent's get_stocks reply. Null when they couldn't be read.
     */
  reports: Reports | null;
  peers: PeersInput | null;
  filings: FilingsInput | null;
  /**
     * Open-market insider buying, one sentence (lib/market-data/insider-cluster describeCluster, 30 days). Undefined: the
     * line reads "unavailable".
     */
  insiderCluster?: string | null;
  /**
   * The dated event the company announced in its own filing (a PDUFA date
   * from an 8-K), read from EDGAR. Undefined → not printed; null → none on
   * file; { failed } → said so. The writer takes the event date from here.
   */
  catalystOnFile?:
    | { kind: string; eventDate: string; daysAway: number | null; announcedDate: string; url: string; quote: string }
    | { failed: true }
    | null;
}

const CATALYST_KIND_LABEL: Record<string, string> = {
  PDUFA: "FDA decision (PDUFA date)",
  ADCOM: "FDA advisory committee",
  READOUT: "Trial readout",
};

function buildEventOnFile(c: DataBlockInputs["catalystOnFile"]): string | null {
  // Said only where the company's filings speak of the FDA (pull-data.ts), so a stock with no FDA process isn't told "no dated FDA decision".
  if (c === undefined) return null;
  if (c === null) return "None dated: the company's filings of the last ~13 months speak of the FDA, and none gives a dated decision.";
  if ("failed" in c) return "Unavailable: EDGAR could not be read for this pull — no event date on file to cite.";
  const when =
    c.daysAway == null ? "" : c.daysAway < 0 ? ` (${-c.daysAway} days ago)` : c.daysAway === 0 ? " (today)" : ` (in ${c.daysAway} days)`;
  return (
    `${CATALYST_KIND_LABEL[c.kind] ?? c.kind}: ${c.eventDate}${when} — announced ${c.announcedDate} in the company's own filing: "${c.quote}"\n` +
    `${c.url}\n` +
    `Use this as the event date (catalyst_date) unless a NEWER company statement moved it — a moved date is announced again, later, and the newest announcement is the date; cite that source. A possible slip belongs in the risks, never in the date.`
  );
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function fmtDollar(n: number | null | undefined, opts?: { compact?: boolean }): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (opts?.compact) {
    const abs = Math.abs(n);
    if (abs >= 1e12) return `${n < 0 ? "-" : ""}$${(abs / 1e12).toFixed(2)}T`;
    if (abs >= 1e9) return `${n < 0 ? "-" : ""}$${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${n < 0 ? "-" : ""}$${(abs / 1e6).toFixed(0)}M`;
    if (abs >= 1e3) return `${n < 0 ? "-" : ""}$${(abs / 1e3).toFixed(0)}K`;
  }
  return `$${n.toFixed(2)}`;
}

function fmtPct(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n >= 0 ? "+" : "";
  return `${sign}${n.toFixed(digits)}%`;
}

function fmtMillions(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return Math.round(n / 1e6).toLocaleString();
}

function pad(s: string, width: number): string {
  if (s.length >= width) return s;
  return s + " ".repeat(width - s.length);
}

function padLeft(s: string, width: number): string {
  if (s.length >= width) return s;
  return " ".repeat(width - s.length) + s;
}

// ── Section builders ────────────────────────────────────────────────────────

/**
 * The day beyond the stock's row: its range, how it opened against the last close, and a word on a price that
 * couldn't be read live. The price, the day's move, its volume and the market cap are the stock's row's
 * (lib/agent/stock-part.ts), said once. Null with nothing to say.
 */
function buildToday(s: StockDataInput): string | null {
  const q = s.quote;
  const lines: string[] = [];
  if (q?.dayLow != null && q.dayHigh != null) lines.push(`Day range: $${q.dayLow.toFixed(2)}-$${q.dayHigh.toFixed(2)}`);
  if (s.priceWarning) lines.push(s.priceWarning);
  const today = s.technicals?.today;
  if (today?.gapPct != null) lines.push(`Today — opened ${fmtPct(today.gapPct, 2)} from the last close`);
  return lines.length ? lines.join("\n") : null;
}

/**
 * The chart, in dollars: every level a playbook anchors to is printed here with its date, so the writer can cite a
 * level rather than only today's price.
 */
function buildPriceStructure(s: StockDataInput): string {
  const t = s.technicals;
  if (!t) return "(chart unavailable — no daily bars)";
  const $ = (n: number) => `$${n.toFixed(2)}`;
  const sp = (n: number, digits = 1) => `${n >= 0 ? "+" : ""}${n.toFixed(digits)}`;
  const slope = (x: string) => x.toLowerCase();
  const lines: string[] = [];

  const feed = t.volumeFeed === "iex" ? "IEX-only volume — ratios are rough, dollar volume understated" : "consolidated volume";
  lines.push(`Chart: ${t.bars} daily sessions through ${t.asOf} (${feed})`);

  // The averages, RSI, the ATR, the 20-day and 52-week ranges and strength against the S&P are the chart line's
  // (lib/agent/chart-line.ts), said once beside this block; the dated levels are this block's.
  if (t.adr20Pct != null) lines.push(`Volatility — average daily range (20d) ${t.adr20Pct.toFixed(1)}%`);

  const sw: string[] = [];
  if (t.swings.lastHigh) sw.push(`last swing high ${$(t.swings.lastHigh.price)} (${t.swings.lastHigh.date})`);
  if (t.swings.lastLow) sw.push(`last swing low ${$(t.swings.lastLow.price)} (${t.swings.lastLow.date})`);
  if (t.flush) {
    sw.push(`${FLUSH_LOOKBACK}-day low ${$(t.flush.low.price)} (${t.flush.low.date})`);
    sw.push(t.flush.higherLow ? `higher low since ${$(t.flush.higherLow.price)} (${t.flush.higherLow.date}, ${(((t.flush.higherLow.price - t.flush.low.price) / t.flush.low.price) * 100).toFixed(1)}% above it)` : "no higher low since");
  }
  lines.push(`Swings — ${sw.length ? sw.join(" · ") : "none confirmed in the window"}`);

  if (t.base) {
    const b = t.base;
    lines.push(
      `Base — ${b.lengthBars} sessions, ${b.startDate} to ${b.endDate}: pivot ${$(b.pivot)}, low ${$(b.low)}, ` +
        `${b.depthPct.toFixed(1)}% deep, last 10 sessions ${b.lastContractionPct.toFixed(1)}% tight; ` +
        `price ${b.brokenOut ? "above the pivot (broken out)" : "below the pivot"}`,
    );
  } else {
    lines.push("Base — none (no sideways stretch of 20+ sessions inside a 15% range)");
  }

  const v: string[] = [];
  if (t.volume.lastVsAvg20 != null) v.push(`last session ${t.volume.lastVsAvg20.toFixed(2)}× its 20-day average`);
  if (t.volume.upDownRatio20 != null) v.push(`up-day ÷ down-day volume (20d) ${t.volume.upDownRatio20.toFixed(2)}`);
  if (t.volume.avgDollarVolume50 != null) v.push(`average dollar volume (50d) ${fmtDollar(t.volume.avgDollarVolume50, { compact: true })}`);
  if (v.length) lines.push(`Volume — ${v.join(" · ")}`);

  lines.push(
    `Gaps (last 10 sessions, 3%+) — ` +
      (t.gaps.length
        ? t.gaps
            .map(
              (g) =>
                `${g.date} ${g.direction} ${sp(g.pct)}%` +
                (g.volumeRatio != null ? ` on ${g.volumeRatio.toFixed(1)}× volume` : "") +
                `: gap-day low ${$(g.low)} · mid ${$(g.mid)} · high ${$(g.high)}`,
            )
            .join("; ")
        : "none"),
  );

  // The report day: the drift's buy line, floor and watch end are its numbers.
  if (t.reportDay !== undefined) lines.push(`Report day — ${t.reportDay ? reportDayText(t.reportDay) : "none in the last 10 sessions"}`);

  const rs = (label: string, x: { m1: number | null; m3: number | null; m6: number | null }) =>
    `${label}: 1M ${x.m1 != null ? sp(x.m1) : "—"} · 3M ${x.m3 != null ? sp(x.m3) : "—"} · 6M ${x.m6 != null ? sp(x.m6) : "—"}`;
  // Against its group's fund; against the S&P is the stock's row's and its chart line's.
  const sector = t.relativeStrength.vsSector;
  if (sector) lines.push(`Relative strength (stock return minus benchmark, percentage points) — ${rs(`vs ${sector.etf}${sector.of ? ` (${sector.of})` : ""}`, sector)}${sector.etfVsSpy3M != null ? ` (${sector.etf} itself vs SPY: 3M ${sp(sector.etfVsSpy3M)})` : ""}`);

  if (t.trendTemplate) {
    const tt = t.trendTemplate;
    lines.push(`Trend Template — ${tt.passed}/${tt.of}${tt.failing.length ? `; failing: ${tt.failing.join("; ")}` : ""}`);
  }

  lines.push(
    `(These levels, and the averages and ranges on the stock's Charts line, are where the prices in your playbook's triggers come from.)`,
  );
  return lines.join("\n");
}

function buildCompany(s: StockDataInput): string {
  return [...(s.exchange ? [s.exchange] : []), classificationLine(s)].join("\n");
}

/**
 * Where the company sits in GICS, as saved, and who set it; or "not set yet".
 * Other vendors' words follow as hints, except on the owner's pick.
 */
export function classificationLine(s: Pick<StockDataInput, "gics" | "classificationHints">): string {
  const g = s.gics;
  const saved = g
    ? `GICS sub-industry: ${g.place.subIndustry.name} (${g.place.sector.name} › ${g.place.industry.name}), set by ${g.setBy === "OWNER" ? "the owner" : "the research agent"}.`
    : "GICS sub-industry: not set yet.";
  if (g?.setBy === "OWNER") return saved;
  const hints = [
    s.classificationHints?.finnhub ? `Finnhub calls it "${s.classificationHints.finnhub}"` : null,
    s.classificationHints?.sic ? `the SEC's industry code is ${s.classificationHints.sic}` : null,
  ].filter(Boolean);
  return hints.length ? `${saved} Other lists: ${hints.join("; ")}.` : saved;
}

function buildFinancials(f: FinancialsInput | null): string {
  if (!f) return "(financials unavailable)";
  if (f.annual.length === 0 && f.forwardEstimates.length === 0) {
    return `(no financial data returned${f.errors?.length ? ` — ${f.errors.join("; ")}` : ""})`;
  }

  const lines: string[] = [];
  // Table header — fixed-width columns so the model sees a real table.
  const periods = [
    ...f.annual.map((a) => a.year),
    ...f.forwardEstimates.map((e) => `${e.year}e`),
  ];
  const W = 9;
  lines.push("Annual ($M, growth %):");
  lines.push("");
  lines.push(pad("Metric", 18) + periods.map((p) => padLeft(p, W)).join(""));

  const metrics: { label: string; values: (string)[] }[] = [];
  const rows = [
    {
      label: "Revenue",
      annualPick: (a: typeof f.annual[number]) => fmtMillions(a.revenue),
      estimatePick: (e: typeof f.forwardEstimates[number]) => fmtMillions(e.revenue),
    },
    {
      label: "  % Growth",
      annualPick: (a: typeof f.annual[number]) => fmtPct(a.revenueGrowthPct, 1),
      estimatePick: (e: typeof f.forwardEstimates[number]) => fmtPct(e.revenueGrowthPct, 1),
    },
    {
      label: "Gross Profit",
      annualPick: (a: typeof f.annual[number]) => fmtMillions(a.grossProfit),
      estimatePick: () => "—",
    },
    {
      label: "  % Margin",
      annualPick: (a: typeof f.annual[number]) => fmtPct(a.grossMarginPct, 1),
      estimatePick: () => "—",
    },
    {
      label: "EBITDA",
      annualPick: (a: typeof f.annual[number]) => fmtMillions(a.ebitda),
      estimatePick: () => "—",
    },
    {
      label: "  % Margin",
      annualPick: (a: typeof f.annual[number]) => fmtPct(a.ebitdaMarginPct, 1),
      estimatePick: () => "—",
    },
    {
      label: "Net Income",
      annualPick: (a: typeof f.annual[number]) => fmtMillions(a.netIncome),
      estimatePick: () => "—",
    },
    {
      label: "Diluted EPS",
      annualPick: (a: typeof f.annual[number]) => (a.dilutedEps != null ? a.dilutedEps.toFixed(2) : "—"),
      estimatePick: (e: typeof f.forwardEstimates[number]) => (e.eps != null ? e.eps.toFixed(2) : "—"),
    },
    {
      label: "Operating CF",
      annualPick: (a: typeof f.annual[number]) => fmtMillions(a.operatingCashFlow),
      estimatePick: () => "—",
    },
    {
      label: "CapEx",
      annualPick: (a: typeof f.annual[number]) => fmtMillions(a.capex),
      estimatePick: () => "—",
    },
    {
      label: "Free Cash Flow",
      annualPick: (a: typeof f.annual[number]) => fmtMillions(a.freeCashFlow),
      estimatePick: () => "—",
    },
  ];

  for (const m of rows) {
    const values = [
      ...f.annual.map(m.annualPick),
      ...f.forwardEstimates.map(m.estimatePick),
    ];
    metrics.push({ label: m.label, values });
  }

  // A row with no number in any column says nothing (EBITDA and its margin are not in the filings we read).
  for (const m of metrics.filter((x) => x.values.some((v) => v !== "—"))) {
    lines.push(pad(m.label, 18) + m.values.map((v) => padLeft(v, W)).join(""));
  }
  lines.push("");
  if (f.ratios) {
    // ROA / ROE / ROIC are left out of the inline ratios line to trim tokens: the three are highly correlated and rarely
    // cited, and P/E + PEG + D/E + Current give the same first-look read. `f.ratios` still carries them; only the
    // rendered line is trimmed.
    const parts: string[] = [];
    if (f.ratios.pegRatio != null) parts.push(`PEG ${f.ratios.pegRatio.toFixed(2)}`);
    if (f.ratios.debtToEquity != null) parts.push(`D/E ${f.ratios.debtToEquity.toFixed(2)}`);
    if (f.ratios.currentRatio != null) parts.push(`Current ${f.ratios.currentRatio.toFixed(2)}`);
    if (parts.length > 0) lines.push(`Latest ratios — ${parts.join(" · ")}`);
  }
  if (f.errors && f.errors.length > 0) {
    lines.push(`(partial — ${f.errors.join("; ")})`);
  }
  return lines.join("\n");
}

/**
 * The report day in one line: the session that traded the report, its move
 * against the S&P's, its volume against normal, and its low, middle and high.
 */
export function reportDayText(r: ReportDay): string {
  const $ = (n: number) => `$${n.toFixed(2)}`;
  const sp = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}`;
  const when = r.hour === "amc" ? `after the close on ${r.reportDate}` : r.hour === "bmo" ? `before the open on ${r.reportDate}` : `on ${r.reportDate}`;
  const spy = r.spyPct != null ? ` against the S&P's ${sp(r.spyPct)}%` : "";
  const vol = r.volumeRatio != null ? `, ${r.volumeRatio.toFixed(1)}× its 20-day volume` : "";
  const ago = r.sessionsAgo === 0 ? "the last session" : `${r.sessionsAgo} session${r.sessionsAgo === 1 ? "" : "s"} ago`;
  return `${r.date} (the report came ${when}; ${ago}): closed ${sp(r.pct)}%${spy}, opened ${sp(r.openPct)}%${vol}; low ${$(r.low)} · middle ${$(r.mid)} · high ${$(r.high)}`;
}

function buildAnalystCoverage(a: AnalystCoverageInput | null): string {
  if (!a) return "(analyst coverage unavailable)";
  const lines: string[] = [];
  if (a.consensus) {
    lines.push(
      `Consensus: ${a.consensus.rating} · ${a.consensus.totalAnalysts} analyst(s) tracked ` +
        `(${a.consensus.bullish} Bullish / ${a.consensus.neutral} Neutral / ${a.consensus.bearish} Bearish)` +
        `${a.consensus.asOf ? ` · as of ${a.consensus.asOf}` : ""}`,
    );
  }
  if (a.priceTargets?.average != null) {
    const upText =
      a.priceTargets.impliedUpsidePct != null
        ? ` · Implied upside ${fmtPct(a.priceTargets.impliedUpsidePct, 1)} vs ${a.priceTargets.currentPrice != null ? `$${a.priceTargets.currentPrice.toFixed(2)}` : "current"}`
        : "";
    lines.push(
      `Targets: Low $${a.priceTargets.low?.toFixed(2) ?? "—"} · Avg $${a.priceTargets.average.toFixed(2)} · Median $${a.priceTargets.median?.toFixed(2) ?? "—"} · High $${a.priceTargets.high?.toFixed(2) ?? "—"}${upText}${a.priceTargets.asOf ? ` · as of ${a.priceTargets.asOf}` : ""}`,
    );
  }
  const eps = a.street ? epsDetail(a.street) : null;
  if (eps) lines.push(`EPS consensus: ${eps}`);
  const month = a.monthAgo !== undefined && a.street ? monthChange(a.street, a.monthAgo) : null;
  if (month) lines.push(month);
  if (a.errors && a.errors.length > 0) lines.push(`(partial — ${a.errors.join("; ")})`);
  return lines.join("\n");
}

/** Wall Street's move over the month: the average target and the ratings then against now, or that no row was stored then. */
export function monthChange(now: StreetFacts, ago: StreetFacts | null): string {
  if (!ago) return "A month ago: no row stored for it, so no change to compare.";
  const usd = (n: number) => `$${n.toFixed(2)}`;
  const moved = ago.targetAvg ? ` (${fmtPct(((now.targetAvg - ago.targetAvg) / ago.targetAvg) * 100, 1)})` : "";
  return `Since ${ago.asOf}: average target ${usd(ago.targetAvg)} to ${usd(now.targetAvg)}${moved}; ratings then ${ago.buy} buy / ${ago.hold} hold / ${ago.sell} sell.`;
}

/** The stock's multiples at today's price, worked out by code (valuation.ts). */
function buildValuation(v: {
  price: number | null;
  marketCap: number | null;
  street: StreetFacts | null;
  quarterlyEps: number[];
  nextReportEps: number | null;
  reportingCurrency: string | null;
  lastYear: { year: string; revenue: number | null; freeCashFlow: number | null } | null;
}): string | null {
  const body = valuationLines({
    price: v.price,
    marketCap: v.marketCap,
    quarterlyEps: v.quarterlyEps,
    epsFiscalYear: v.street?.epsFiscalYear ?? null,
    epsNextQuarter: v.street?.epsNextQuarter ?? null,
    nextQuarterEstimate: v.nextReportEps,
    reportingCurrency: v.reportingCurrency,
    lastYear: v.lastYear,
  });
  return body && v.price != null ? `## Valuation at $${v.price.toFixed(2)}\n\n${body}` : null;
}

/** An insider day's dollars: a summed day runs to millions, and "$5M" for $4.54M hides a third of a million. */
function insiderDollars(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(abs / 1e6).toFixed(abs >= 1e8 ? 0 : 1)}M`;
  return fmtDollar(n, { compact: true });
}

// One person's fills on one day are netted where they are read (data/insider-activity.ts), before the newest are kept.
export { insiderDays };

function buildInsider(i: InsiderInput | null): string {
  if (!i) return "(insider activity unavailable)";
  if (i.totalTxns === 0) return `No Form 4 transactions in the last ${i.windowDays} days.`;
  const lines: string[] = [];
  const money = (v: number) => `${v >= 0 ? "+" : "-"}${Math.abs(v) >= 1e6 ? `$${(Math.abs(v) / 1e6).toFixed(2)}M` : `$${Math.round(Math.abs(v) / 1e3)}K`}`;
  // The planned part as its own figure, by its side; left out when it rounds to nothing.
  const planned = i.plannedValue && Math.round(Math.abs(i.plannedValue) / 1e3) > 0 ? `; ${i.plannedValue < 0 ? "sales" : "buys"} on plans set in advance: ${money(i.plannedValue)}` : "";
  lines.push(`Net direction: ${i.netDirection} (${money(i.netValue)} across ${i.totalTxns} transaction(s), ${i.windowDays}d${planned})`);
  lines.push("");
  lines.push(`Top insiders by net value:`);
  for (const ins of i.topInsiders.slice(0, 5)) {
    const v = ins.netValue;
    const vStr = Math.abs(v) >= 1e6 ? `$${(Math.abs(v) / 1e6).toFixed(2)}M` : `$${Math.round(Math.abs(v) / 1e3)}K`;
    lines.push(
      `  ${ins.name} (${ins.role}) — ${v >= 0 ? "+" : "-"}${vStr} · ${ins.netShares >= 0 ? "+" : ""}${ins.netShares.toLocaleString()} shares · ${ins.txnCount} txn`,
    );
  }
  const days = insiderDays(i.recentTxns);
  if (days.length > 0) {
    lines.push("");
    lines.push(`Recent transactions, one line per person per day:`);
    for (const t of days.slice(0, 10)) {
      const fills = t.count > 1 ? ` in ${t.count} trades` : "";
      lines.push(
        `  ${t.date} — ${t.insider} (${t.role}): ${t.side} ${t.shares.toLocaleString()} shares${fills} @ $${t.avgPrice.toFixed(2)}${t.count > 1 ? " average" : ""} = ${insiderDollars(t.value)}${t.planned ? ", on a plan set in advance" : ""}`,
      );
    }
  }
  return lines.join("\n");
}

/** The stock's own numbers, the ones the rest of the block gives: its row in the peer table reads them, so each fact has one number. */
interface OwnNumbers {
  marketCap: number | null;
  pe: number | null;
}

function buildPeers(p: PeersInput | null, targetTicker: string, own: OwnNumbers): string {
  if (!p) return "(peer comparison unavailable)";
  // A table of the stock alone compares nothing: one line says no peers came back, and why when the lookup said.
  if (p.comparison.filter((c) => c.ticker !== targetTicker).length === 0) {
    return `No peers came back${p.errors?.length ? ` (${p.errors.join("; ")})` : ""}.`;
  }
  p = { ...p, comparison: p.comparison.map((c) => (c.ticker === targetTicker ? { ...c, marketCap: own.marketCap, peRatio: own.pe } : c)) };
  const lines: string[] = [];
  if (p.peers.length > 0) lines.push(`Peers: ${p.peers.join(", ")}`);
  lines.push("");
  // Table format.
  const W = 11;
  lines.push(
    pad("Ticker", 9) +
      padLeft("MktCap", W) +
      padLeft("P/E", W) +
      padLeft("RevGrth", W) +
      padLeft("YTD", W),
  );
  for (const c of p.comparison) {
    const mc = c.marketCap != null ? fmtDollar(c.marketCap, { compact: true }) : "—";
    const pe = c.peRatio != null ? c.peRatio.toFixed(1) : "—";
    const grth = c.revenueGrowthYoYPct != null ? fmtPct(c.revenueGrowthYoYPct, 1) : "—";
    const ytd = c.ytdReturnPct != null ? fmtPct(c.ytdReturnPct, 1) : "—";
    const marker = c.ticker === targetTicker ? "*" : " ";
    lines.push(
      pad(`${c.ticker}${marker}`, 9) +
        padLeft(mc, W) +
        padLeft(pe, W) +
        padLeft(grth, W) +
        padLeft(ytd, W),
    );
  }
  if (p.errors && p.errors.length > 0) lines.push(`(partial — ${p.errors.join("; ")})`);
  return lines.join("\n");
}

/** How far back the stock's filings are read: past one quarter's gap between two earnings releases (pull-data.ts). */
export const FILINGS_DAYS = 120;

/**
 * The company's own latest words, named with their links, so one `read` gets each. The newest earnings release (an 8-K
 * with item 2.02) and the newest 10-Q or 10-K.
 */
function latestOwnWords(f: FilingsInput): string[] {
  const release = f.filings.find((r) => r.type.startsWith("8-K") && r.items?.includes("2.02") && r.url);
  const report = f.filings.find((r) => /^10-[QK]/.test(r.type) && r.url);
  return [
    release ? `The latest earnings release: ${release.date}, ${release.url}` : null,
    report ? `The latest ${report.type.startsWith("10-K") ? "annual report (10-K)" : "quarterly report (10-Q)"}: ${report.date}, ${report.url}` : null,
  ].filter((x): x is string => !!x);
}

function buildFilings(f: FilingsInput | null): string {
  if (!f) return "(SEC filings not pulled)";
  if (f.error) return `(SEC filings unavailable — ${f.error})`;
  if (f.filings.length === 0) return `(no watched SEC filings in ${FILINGS_DAYS} days)`;
  const own = latestOwnWords(f);
  const rows = f.filings
    .slice(0, 12)
    .map((r) => `${r.date} — ${r.description}${r.tier && r.tier !== "CONTEXT" ? ` [${r.tier === "RED" ? "serious" : "material"}]` : ""}`)
    .join("\n");
  return own.length ? `${own.join("\n")}\n(get_sec_filings reads either with \`read\`: its link.)\n\n${rows}` : rows;
}

// ── The sections, each under its heading: one writer each, which both texts print ──

export const priceStructureSection = (s: StockDataInput) => `## Price structure\n\n${buildPriceStructure(s)}`;

/** Every report shown, with how each day traded, the count of beats and the average move. */
export const earningsSection = (r: Reports | null) => `## Earnings History\n\n${buildReports(r)}`;

/** The last report, with how its day traded, and the next: the reports as a decision reads them. */
export function lastAndNextSection(r: Reports | null): string {
  if (!r) return "## Earnings History\n\n(reports unavailable)";
  return `## Earnings History\n\n${[r.lastLine, ...(r.reports[0] ? [reportLine(r.reports[0])] : []), r.nextLine].join("\n")}`;
}

export const coverageSection = (a: AnalystCoverageInput | null) => `## Analyst Coverage\n\n${buildAnalystCoverage(a)}`;

export const financialsSection = (f: FinancialsInput | null) => `## Financials, Annual + Forward Estimates\n\n${buildFinancials(f)}`;

export const insiderSection = (cluster: string | null | undefined, insider: InsiderInput | null) =>
  `## Insider Activity\n\nOpen-market buying (Form 4 purchases only): ${cluster ?? "unavailable"}\n\n${buildInsider(insider)}`;

/** The company's own dated event; null where its filings never speak of the FDA. */
export function eventSection(c: DataBlockInputs["catalystOnFile"]): string | null {
  const body = buildEventOnFile(c);
  return body ? `## Event date on file\n\n${body}` : null;
}

/** The stock's heading: its ticker and name, and that its data is live as of the pull. */
function heading(T: string, company: string, pulledAt: Date): string {
  const at = `${pulledAt.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" })} at ${pulledAt.toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })} ET`;
  return `# $${T} (${company})\n\nThe stock's data, live as of ${at}.`;
}

/** Our own record leads, read before the price. */
function historySection(T: string, history: string | null | undefined): string | null {
  return history?.trim() ? `## Our history with $${T}\n\n${history.trim()}` : null;
}

/** The last fiscal year's revenue and free cash flow, for the valuation's sales and cash multiples. */
function lastYearOf(f: FinancialsInput | null | undefined) {
  const last = f?.annual.length ? f.annual[f.annual.length - 1] : null;
  return last ? { year: last.year, revenue: last.revenue, freeCashFlow: last.freeCashFlow } : null;
}

export function formatDataBlock(inputs: DataBlockInputs): string {
  const { ticker, pulledAt, stockData } = inputs;
  const T = ticker.toUpperCase();
  const company = stockData.companyName ?? T;

  const sections: string[] = [];

  sections.push(heading(T, company, pulledAt));

  const history = historySection(T, inputs.history);
  if (history) sections.push(history);

  const today = buildToday(stockData);
  if (today) sections.push(`## Today\n\n${today}`);

  sections.push(priceStructureSection(stockData));

  sections.push(`## Company\n\n${buildCompany(stockData)}`);

  sections.push(financialsSection(inputs.financials));

  sections.push(earningsSection(inputs.reports));

  const eventOnFile = eventSection(inputs.catalystOnFile);
  if (eventOnFile) sections.push(eventOnFile);

  sections.push(coverageSection(inputs.analystCoverage));

  const valuation = buildValuation({
    price: stockData.quote?.current ?? null,
    marketCap: stockData.quote?.marketCap ?? null,
    street: inputs.analystCoverage?.street ?? null,
    quarterlyEps: inputs.reports?.quarterlyEps ?? [],
    nextReportEps: inputs.reports?.nextReport?.epsEstimate ?? null,
    reportingCurrency: inputs.financials?.reportingCurrency ?? null,
    lastYear: lastYearOf(inputs.financials),
  });
  if (valuation) sections.push(valuation);

  sections.push(insiderSection(inputs.insiderCluster, inputs.insider));

  const ownPrice = stockData.quote?.current ?? null;
  sections.push(
    `## Peer Comparison\n\n${buildPeers(inputs.peers, T, {
      marketCap: stockData.quote?.marketCap ?? null,
      pe: trailingPe(ownPrice, inputs.reports?.quarterlyEps ?? []),
    })}`,
  );

  sections.push(`## Recent SEC Filings\n\n${buildFilings(inputs.filings)}`);

  return sections.join("\n\n");
}

// ── get_stocks's reply ──────────────────────────────────────────────────

/** A stock's depth in get_stocks past its line: row to decide, full to research. */
export type StockDetail = "row" | "full";

/** What a research read adds: the financials, the returns, the insiders and the company's own dated event. */
export interface StockResearch {
  financials: FinancialsInput | null;
  /** The returns on capital from the filed annual statements, under their own heading (businessQualityText). */
  quality: string;
  insider: InsiderInput | null;
  /** Open-market insider buying in a sentence; null when it couldn't be read. */
  insiderCluster: string | null;
  /** The company's own dated event: one, "none dated" (null), nothing to say (undefined), or EDGAR unread. */
  catalystOnFile: CatalystOnFile | { failed: true } | null | undefined;
}

export interface StockDataReplyInputs {
  ticker: string;
  pulledAt: Date;
  detail: StockDetail;
  stockData: StockDataInput;
  /** The reports (./data/reports.ts); null when they couldn't be read. */
  reports: Reports | null;
  analystCoverage: AnalystCoverageInput | null;
  /** The currency the company reports in (Finnhub's profile), for the valuation. */
  reportingCurrency?: string | null;
  /** The move since a date against the S&P's, one line; absent when no date was asked. */
  since?: string | null;
  /** Why the stock is outside the analyst's universe, when it is. */
  outsideUniverse?: string | null;
  /** At full: the research sections' facts. */
  research?: StockResearch | null;
}

/** One report in a line: "2026-11-23 before the open (quarter ended …): EPS $0.34 vs $0.32 est (+7.1%) · revenue $1.58B vs $1.56B est · traded 2026-11-23: gap +4.1%, close +2.0%, volume 2.8× normal". */
const OUTCOME: Record<string, string> = { BEAT: "a beat", MISS: "a miss", INLINE: "in line", UNK: "no estimate to judge" };
const signedPct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
const usd = (n: number) => `$${n.toFixed(2)}`;
const big = (n: number) => (Math.abs(n) >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : `$${(n / 1e6).toFixed(0)}M`);

export function reportLine(r: ReportRow): string {
  const head = `${r.reported}${r.quarter ? ` (${r.quarter})` : ""}`;
  const facts: string[] = [];
  if (r.eps) facts.push(`EPS ${usd(r.eps.actual)}${r.eps.estimate != null ? ` vs ${usd(r.eps.estimate)} est` : ""}${r.eps.surprisePct != null ? ` (${signedPct(r.eps.surprisePct)})` : ""}${r.outcome ? `, ${OUTCOME[r.outcome]}` : ""}`);
  if (r.revenue) {
    const est = r.revenue.estimate;
    facts.push(`revenue ${big(r.revenue.actual)}${est != null ? ` vs ${big(est)} est${est !== 0 ? ` (${signedPct(((r.revenue.actual - est) / Math.abs(est)) * 100)})` : ""}` : ""}`);
  }
  if (r.tradedOn)
    facts.push(
      r.move
        ? `traded ${r.tradedOn}: gap ${signedPct(r.move.gapPct)}, close ${signedPct(r.move.closePct)}${r.move.volumeVsNormal != null ? `, volume ${r.move.volumeVsNormal}× normal` : ""}`
        : `traded ${r.tradedOn}: no bars for that day`,
    );
  return `${head}: ${facts.join(" · ")}`;
}

function buildReports(r: Reports | null): string {
  if (!r) return "(reports unavailable)";
  return [r.lastLine, r.nextLine, ...(r.countLine ? [r.countLine] : []), ...(r.moveLine ? [r.moveLine] : []), ...r.reports.map(reportLine), ...r.notes].join("\n");
}

/**
 * One stock as get_stocks gives it past its line. At row: the chart's levels, the last report and the next, Wall
 * Street with its change over the month, and the valuation. At full: the same with every report shown, then the
 * financials, the returns on capital, insider trades and the event date on file. The price, the day and the averages
 * are the stock's line and chart line, said beside it.
 */
export function formatStockData(inputs: StockDataReplyInputs): string {
  const { ticker, pulledAt, stockData, research } = inputs;
  const T = ticker.toUpperCase();
  const sections: string[] = [heading(T, stockData.companyName ?? T, pulledAt)];
  const notes = [inputs.outsideUniverse ? `Outside the analyst's universe: ${inputs.outsideUniverse}.` : null, stockData.priceWarning ?? null, inputs.since ?? null].filter(Boolean);
  if (notes.length) sections.push(notes.join("\n"));
  sections.push(priceStructureSection(stockData));
  sections.push(inputs.detail === "full" ? earningsSection(inputs.reports) : lastAndNextSection(inputs.reports));
  sections.push(coverageSection(inputs.analystCoverage));
  const valuation = buildValuation({
    price: stockData.quote?.current ?? null,
    marketCap: stockData.quote?.marketCap ?? null,
    street: inputs.analystCoverage?.street ?? null,
    quarterlyEps: inputs.reports?.quarterlyEps ?? [],
    nextReportEps: inputs.reports?.nextReport?.epsEstimate ?? null,
    reportingCurrency: inputs.reportingCurrency ?? null,
    lastYear: lastYearOf(research?.financials),
  });
  if (valuation) sections.push(valuation);
  if (inputs.detail === "full" && research) {
    sections.push(financialsSection(research.financials));
    sections.push(research.quality);
    sections.push(insiderSection(research.insiderCluster, research.insider));
    const event = eventSection(research.catalystOnFile);
    if (event) sections.push(event);
  }
  return sections.join("\n\n");
}
