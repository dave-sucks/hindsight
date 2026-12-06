/**
 * pull-data.ts — Phase-1 structured data pulls for a thesis write.
 *
 * Extracted from lib/agent/tools/write-thesis-research.ts (THESIS_WRITER_V2)
 * so the V2 writer pipeline can run the pulls as its own deterministic
 * phase (an Inngest step) instead of inside a model-invoked meta-tool.
 * Parallel-pulls 7 sources (Finnhub / FMP / SEC EDGAR) with partial
 * tolerance and formats them into the markdown ground-truth data block.
 */

import type { ToolContext } from "@/lib/agent/tool-context";
import { describeCluster, fetchOpenMarketBuys, insiderCluster } from "@/lib/market-data/insider-cluster";
import { fetchCalendarRows, latestReport } from "@/lib/market-data/earnings-calendar";
import { searchCatalystEvents } from "@/lib/market-data/catalyst-calendar";
import { pickCatalystOnFile, type CatalystOnFile } from "./catalyst-on-file";
import { daysUntilReport } from "@/lib/agent/triggers/earnings";
import type { PriceStructure } from "@/lib/market-data/price-structure";
import {
  formatDataBlock,
  type DataBlockInputs,
} from "@/lib/agent/thesis-research/format-data-block";
// The two tools agents also call, each imported directly so we don't pull
// createResearchTools (which would create a circular import via the
// barrel); at call time each is instantiated with the caller's ctx. The rest
// are the Writer's own loaders: no agent looks them up (expert review 4.4-1).
import { getStockData } from "@/lib/agent/tools/get-stock-data";
import { getSecFilings } from "@/lib/agent/tools/get-sec-filings";
import { getStockGics, type StockGics } from "@/lib/universe/stock-gics";
import { loadCompanyList, loadCompanySic } from "@/lib/market-data/sec-filings";
import { loadFinancials } from "./data/financials-deep";
import { loadAnalystCoverage } from "./data/analyst-coverage";
import { loadInsiderActivity } from "./data/insider-activity";
import { loadEarningsHistory } from "./data/earnings-history";
import { loadPeers } from "./data/peers-with-metrics";
import { finnhub } from "@/lib/agent/research-helpers";

// Match the loose tool-runtime shape the bake-off route uses. The AI SDK's
// strict tool-runtime opts are over-specified for our internal sub-call.
type RunnableTool = {
  execute: (
    args: Record<string, unknown>,
    opts: Record<string, unknown>,
  ) => Promise<unknown>;
};

const SUB_TOOL_OPTS = {
  toolCallId: "thesis-research-pull",
  messages: [] as never[],
};

interface ToolEnvelope<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

function unwrap<T>(result: unknown): T | null {
  const env = result as ToolEnvelope<T>;
  if (!env || typeof env !== "object" || env.ok === false) return null;
  return (env.data ?? null) as T | null;
}

interface StockDataShape {
  /** Our history with the stock (formatTickerHistory): our trades on it, the last thesis, other seats'. Absent when there is none. */
  priorCoverage?: string;
  quote?: {
    price: number;
    change: number;
    changePct: number;
    high: number;
    low: number;
    open: number;
    prevClose: number;
  } | null;
  company?: {
    name: string;
    sector: string;
    marketCap: number | null;
    exchange: string;
    country: string;
  } | null;
  financials?: { peTrailing: number | null } | null;
  technicals?: (Omit<PriceStructure, "verdict"> & { volumeFeed: "sip" | "iex" }) | null;
  priceTargets?: {
    consensus?: number;
    high?: number;
    low?: number;
    median?: number;
    numAnalysts?: number;
  } | null;
}

export interface ThesisPullResult {
  /** Markdown ground-truth block the research model is grounded on. */
  rawDataBlock: string;
  /** Source keys whose pull rejected outright (partial tolerance). */
  pullErrors: string[];
  /** Live quote price, when the stock pull succeeded — used by decision validation. */
  currentPrice: number | null;
  /** The chart the data block shows: the save prices the playbook's watch triggers from it. */
  priceStructure: PriceStructure | null;
  /** The 20- and 50-day averages, for the reply to a view with nothing on it. */
  chart: {
    sma20: { value: number; rising: boolean } | null;
    sma50: { value: number; rising: boolean } | null;
  };
  /** Company name / exchange passthrough for record_thesis card data. */
  companyName: string | null;
  exchange: string | null;
  pulledAt: string;
  /**
   * The dated event the company itself announced (its PDUFA date, from its
   * own 8-K), when EDGAR has one. The writer is shown it; the save fills a
   * missing date from it and records a disagreement, never overwrites (EXEL
   * 2026-09-25: the writer's March 3, 2027 was the newer filing, the
   * calendar's December 3 the older). Null = none on file or EDGAR
   * unreachable — said in the data block either way.
   */
  catalystOnFile: CatalystOnFile | null;
  /** The stock's saved GICS place and who set it (StockInfo), null when it isn't classified yet. */
  gics: StockGics | null;
}

/** The stock's saved GICS place, and Finnhub's word and the SEC's industry code as hints for picking or checking it. */
async function loadClassification(T: string): Promise<{ gics: StockGics | null; sic: string | null; finnhub: string | null }> {
  const [saved, list, profile] = await Promise.all([
    getStockGics([T]).catch(() => new Map<string, StockGics>()),
    loadCompanyList().catch(() => null),
    finnhub(`/stock/profile2?symbol=${encodeURIComponent(T)}`).catch(() => ({ data: null })),
  ]);
  const cik = list?.byTicker.get(T)?.cik;
  const sic = cik ? await loadCompanySic(cik).catch(() => null) : null;
  const word = (profile.data as { finnhubIndustry?: unknown } | null)?.finnhubIndustry;
  return { gics: saved.get(T) ?? null, sic: sic ? `${sic.sic} ${sic.description}`.trim() : null, finnhub: typeof word === "string" && word ? word : null };
}

export { pickCatalystOnFile, type CatalystOnFile } from "./catalyst-on-file";

/**
 * Run the 7 parallel structured pulls and format the data block.
 * Never throws — a total failure returns an (honest) empty-ish block
 * with every source listed in pullErrors.
 */
export async function pullThesisData(
  ticker: string,
  ctx: ToolContext,
): Promise<ThesisPullResult> {
  const T = ticker.toUpperCase();
  const pulledAt = new Date();

  const stockTool = getStockData(ctx) as unknown as RunnableTool;
  const filingsTool = getSecFilings(ctx) as unknown as RunnableTool;

  const [
    stockRes,
    financialsRes,
    analystCovRes,
    insiderRes,
    earningsHistRes,
    peersRes,
    filingsRes,
    catalystRes,
    classificationRes,
  ] = await Promise.allSettled([
    stockTool.execute({ ticker: T, include_technicals: true }, SUB_TOOL_OPTS),
    loadFinancials(T),
    loadAnalystCoverage(T, ctx.alpacaCreds),
    loadInsiderActivity(T, 90),
    loadEarningsHistory(T, 8),
    // 3 peers: see the 2026-05-18 data-block trim note in git history.
    loadPeers(T, 3),
    filingsTool.execute({ symbol: T }, SUB_TOOL_OPTS),
    // The company's own dated event, fenced to this one filer: one EDGAR
    // search and a filing or two, a second or so. Fail-open.
    searchCatalystEvents({ now: pulledAt, tickers: [T], eventWindowDays: [-60, 400], announcedWithinDays: 400, maxFilings: 6 }),
    loadClassification(T),
  ]);
  const classification = classificationRes.status === "fulfilled" ? classificationRes.value : { gics: null, sic: null, finnhub: null };

  const stockData =
    stockRes.status === "fulfilled" ? unwrap<StockDataShape>(stockRes.value) : null;
  const financials: DataBlockInputs["financials"] = financialsRes.status === "fulfilled" ? financialsRes.value : null;
  const analystCoverage: DataBlockInputs["analystCoverage"] = analystCovRes.status === "fulfilled" ? analystCovRes.value : null;
  const insider: DataBlockInputs["insider"] = insiderRes.status === "fulfilled" ? insiderRes.value : null;
  const earningsHistory: DataBlockInputs["earningsHistory"] = earningsHistRes.status === "fulfilled" ? earningsHistRes.value : null;
  const peers: DataBlockInputs["peers"] = peersRes.status === "fulfilled" ? peersRes.value : null;
  const filings =
    filingsRes.status === "fulfilled"
      ? unwrap<DataBlockInputs["filings"]>(filingsRes.value)
      : null;
  // A dated event, else "none dated" where the filings matched the FDA phrases, else nothing: a company that never
  // speaks of the FDA gets no FDA line (expert review F2-5).
  const catalystOnFile =
    catalystRes.status === "fulfilled" && !catalystRes.value.error
      ? (pickCatalystOnFile(catalystRes.value.events) ?? (catalystRes.value.matched > 0 ? null : undefined))
      : null;
  const catalystLookupFailed =
    catalystRes.status === "rejected" || (catalystRes.status === "fulfilled" && !!catalystRes.value.error);

  // Map get_stock_data's snapshot shape into the formatter's StockDataInput.
  const sd = stockData;
  const stockBlockInput: DataBlockInputs["stockData"] = {
    ticker: T,
    companyName: sd?.company?.name ?? null,
    exchange: sd?.company?.exchange ?? null,
    gics: classification.gics,
    // Other vendors' words, to pick or check the classification by: never the answer.
    classificationHints: {
      finnhub: classification.finnhub,
      sic: classification.sic,
    },
    description: null,
    quote: sd?.quote
      ? {
          current: sd.quote.price ?? null,
          changePercent: sd.quote.changePct ?? null,
          open: sd.quote.open ?? null,
          dayHigh: sd.quote.high ?? null,
          dayLow: sd.quote.low ?? null,
          // At today's price when the share count came back; the tool's own is at today's price too.
          marketCap:
            financials?.sharesOutstanding && sd.quote.price ? financials.sharesOutstanding * sd.quote.price : (sd?.company?.marketCap ?? null),
        }
      : undefined,
    technicals: sd?.technicals ?? null,
    analystTargets: sd?.priceTargets ?? null,
  };

  // Open-market insider buying (DAV-252) — one Finnhub call, fail-open.
  const buys = await fetchOpenMarketBuys(T).catch(() => null);
  const clusterLine = buys ? describeCluster(insiderCluster(buys, 30)) : null;

  // The last report's date — one Finnhub calendar call, fail-open. The EPS
  // history above carries no report dates, so without this the writer can't
  // tell whether a drift window is open (HPE 2026-09-15 was written as PEAD
  // 13 days after the print). Counted the way the after-earnings trigger
  // counts it, so the check and the trigger agree.
  const lastReport = await latestReport(T, pulledAt)
    .then((r) => (r ? { date: r.reportDate, daysAgo: -daysUntilReport(r, pulledAt) } : null))
    .catch((): { failed: true } => ({ failed: true }));

  // The next report's EPS estimate on the reported quarters' own basis (the
  // valuation checks Nasdaq's consensus against it, valuation.ts). Fail-open.
  const nextReportEps = await fetchCalendarRows({
    symbol: T,
    from: pulledAt.toISOString().slice(0, 10),
    to: new Date(pulledAt.getTime() + 120 * 86_400_000).toISOString().slice(0, 10),
  })
    .then((rows) => rows.filter((r) => r.epsActual == null && r.epsEstimate != null).sort((a, b) => a.reportDate.localeCompare(b.reportDate))[0]?.epsEstimate ?? null)
    .catch(() => null);

  const rawDataBlock = formatDataBlock({
    nextReportEps,
    history: sd?.priorCoverage ?? null,
    insiderCluster: clusterLine,
    lastReport,
    catalystOnFile: catalystLookupFailed ? { failed: true } : catalystOnFile,
    ticker: T,
    pulledAt,
    stockData: stockBlockInput,
    financials,
    analystCoverage,
    insider,
    earningsHistory,
    peers,
    filings,
  });

  // A pull that resolved with nothing in it is reported like a pull that
  // failed. "All sources ok" was true for months while FMP returned empty
  // bodies for 26 of 28 names (2026-09-08) — the writer reasoned without
  // financials and nobody could see it in the run.
  const pullErrors: string[] = [];
  if (stockRes.status === "rejected" || stockData == null) pullErrors.push("stock_data");
  else if (!stockData.technicals) pullErrors.push("chart(empty)");
  if (financialsRes.status === "rejected") pullErrors.push("financials");
  else if (!financials || (financials.annual?.length ?? 0) === 0) pullErrors.push("financials(empty)");
  if (analystCovRes.status === "rejected") pullErrors.push("analyst_coverage");
  else if (!analystCoverage?.consensus) pullErrors.push("analyst_coverage(empty)");
  if (insiderRes.status === "rejected") pullErrors.push("insider");
  if (earningsHistRes.status === "rejected") pullErrors.push("earnings_history");
  else if (!earningsHistory || (earningsHistory.history?.length ?? 0) === 0) pullErrors.push("earnings_history(empty)");
  if (peersRes.status === "rejected") pullErrors.push("peers");
  if (filingsRes.status === "rejected") pullErrors.push("filings");

  return {
    rawDataBlock,
    pullErrors,
    currentPrice: sd?.quote?.price ?? sd?.technicals?.price ?? null,
    // The tool sends the chart without its one-word verdict (expert review 2.4); nothing the Writer prices reads it.
    priceStructure: sd?.technicals ? { ...sd.technicals, verdict: null } : null,
    chart: {
      sma20: sd?.technicals?.sma.d20
        ? { value: sd.technicals.sma.d20.value, rising: sd.technicals.sma.d20.slope === "RISING" }
        : null,
      sma50: sd?.technicals?.sma.d50
        ? { value: sd.technicals.sma.d50.value, rising: sd.technicals.sma.d50.slope === "RISING" }
        : null,
    },
    companyName: sd?.company?.name ?? null,
    exchange: sd?.company?.exchange ?? null,
    pulledAt: pulledAt.toISOString(),
    catalystOnFile: catalystOnFile ?? null,
    gics: classification.gics,
  };
}
