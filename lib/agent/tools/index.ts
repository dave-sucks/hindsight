/**
 * Tool registry — single export point for all agent tools.
 *
 * All tools live in individual defineTool() files in this directory.
 * createResearchTools() assembles them for the unified route and crons.
 *
 * Pull tools for firm aggregates (get_earnings_calendar, get_market_movers)
 * are how any analyst reads the calendar and the movers, on demand.
 */

import type { AlpacaCredentials } from "@/lib/alpaca";

import { getMarketContext } from "./get-market-context";
import { getStockData } from "./get-stock-data";
import { getEarningsData } from "./get-earnings-data";
import { getEarningsCalendar } from "./get-earnings-calendar";
import { getMarketMovers } from "./get-market-movers";
import { runScreenTool } from "./run-screen";
import { readTradeResultsTool } from "./read-trade-results";
import { getSecFilings } from "./get-sec-filings";
import { getCatalystCalendar } from "./get-catalyst-calendar";
// THESIS_RESEARCH_V2 — Phase 1 deep-research data tools.
// See docs/plans/THESIS_RESEARCH_V2.md §3.
import { getFinancialsDeep } from "./get-financials-deep";
import { getAnalystCoverage } from "./get-analyst-coverage";
import { getInsiderActivity } from "./get-insider-activity";
import { getEarningsHistory } from "./get-earnings-history";
import { getPeersWithMetrics } from "./get-peers-with-metrics";
// THESIS_RESEARCH_V2 — Phase 1 meta-tool + orchestrator dispatch.
import { dispatchThesisResearch } from "./dispatch-thesis-research";
// THESIS_LIFECYCLE_FIX Phase 2 — polling wait for a dispatched refresh
// to land before the parent agent proceeds.
import { waitForThesisRefresh } from "./wait-for-thesis-refresh";
import { webSearch } from "./web-search";
import { recordThesis } from "./record-thesis";
import { passOnStock } from "./pass-on-stock";
import { watchStock } from "./watch-stock";
import { updateThesis } from "./update-thesis";
import { writeNoteTool } from "./write-note";
import { editTriggers } from "./edit-triggers";
import { setConviction } from "./set-conviction";
import { setCatalystDate } from "./set-catalyst-date";
import { stopWatching } from "./stop-watching";
import { watchAgain } from "./watch-again";
import { getTheses } from "./get-theses";
import { placeTrade } from "./place-trade";
import { sell } from "./sell";
import { withdrawTrade } from "./withdraw-trade";
import { add } from "./add";
import { recordRunSummary } from "./record-run-summary";
import { completeRun } from "./complete-run";
import { getPortfolioContext } from "./get-portfolio-context";
import { readKnowledgeLibrary } from "./read-knowledge-library";
import { askQuestion } from "./ask-question";
import { writeSegmentTranscript } from "./write-segment-transcript";
import { readPastTranscripts } from "./read-past-transcripts";
// Principal-chat cross-cutting read tools
import { listAnalysts } from "./list-analysts";
import { readAnalystConfig } from "./read-analyst-config";
import { listRuns } from "./list-runs";
import { readRun } from "./read-run";
import { readAccuracyReports } from "./read-accuracy-reports";
import { listProposals } from "./list-proposals";

interface ToolCtx {
  runId: string;
  userId: string;
  accountId: string;
  analystId?: string;
  /** Podcast feature — FK to PodcastSegment for segment runs. */
  podcastSegmentId?: string;
  /** ResearchRun.mode — needed for mode-specific tool gates. See ToolContext.runMode. */
  runMode?: string;
  watchlist?: string[];
  /** Open-position tickers (status=OPEN) for the analyst — fence bypass. */
  positionTickers?: string[];
  exclusionList?: string[];
  sectors?: string[];
  marketCapMin?: number | null;
  marketCapMax?: number | null;
  /** Trade size — see ToolContext.tradeSize. */
  tradeSize?: number;
  /** Most in one stock — see ToolContext.maxPositionTotal. */
  maxPositionTotal?: number;
  maxOpenPositions?: number;
  alpacaCreds?: AlpacaCredentials;
  /** Snapshot of ResearchRun.environment — see ToolContext.runEnvironment. */
  runEnvironment?: "PAPER" | "LIVE";
  /**
   * Deterministic STOP/TARGET close tag for a protective/price EXIT tactical
   * run — see ToolContext.protectiveExitReason. Set by tactical-run.ts when
   * the fired trigger is a price-level protective exit; sell uses
   * it in place of the model-chosen reason, so the sale label doesn't depend
   * on the model.
   */
  protectiveExitReason?: "STOP" | "TARGET";
  /**
   * Human phrase for that protective trigger — see
   * ToolContext.protectiveExitTriggerLabel. Named in the sale-label
   * auto-correction audit note.
   */
  protectiveExitTriggerLabel?: string;
  /** A trigger run woken by a trim — see ToolContext.firedTrim. */
  firedTrim?: { ticker: string; pct: number };
  /** A trigger run woken by a trade — see ToolContext.firedTrigger. */
  firedTrigger?: import("@/lib/proposals/staged").FiredTrigger;
  /** A trigger fire's one stock — see ToolContext.runStock. */
  runStock?: { ticker: string; thesisId: string; triggerId: string };
}

export function createResearchTools(ctx: ToolCtx) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const newCtx: any = {
    ...ctx,
    groupId: (phase: string) => phase,
  };

  const toolsBase = {
    get_market_context: getMarketContext(newCtx),
    get_stock_data: getStockData(newCtx),
    get_earnings_data: getEarningsData(newCtx),
    get_earnings_calendar: getEarningsCalendar(newCtx),
    get_market_movers: getMarketMovers(newCtx),
    run_screen: runScreenTool(newCtx),
    read_trade_results: readTradeResultsTool(newCtx),
    get_sec_filings: getSecFilings(newCtx),
    get_catalyst_calendar: getCatalystCalendar(newCtx),
    // THESIS_RESEARCH_V2 — Phase 1 deep-research data tools.
    get_financials_deep: getFinancialsDeep(newCtx),
    get_analyst_coverage: getAnalystCoverage(newCtx),
    get_insider_activity: getInsiderActivity(newCtx),
    get_earnings_history: getEarningsHistory(newCtx),
    get_peers_with_metrics: getPeersWithMetrics(newCtx),
    // THESIS_RESEARCH_V2 — Phase 1.
    dispatch_thesis_research: dispatchThesisResearch(newCtx),
    wait_for_thesis_refresh: waitForThesisRefresh(newCtx),
    web_search: webSearch(newCtx),
    record_thesis: recordThesis(newCtx),
    pass_on_stock: passOnStock(newCtx),
    watch_stock: watchStock(newCtx),
    // On no agent's list: code runs it as the Writer's save (run-thesis-writer.ts).
    update_thesis: updateThesis(newCtx),
    // An agent's edits to a stock, one job each (2026-11-18).
    write_note: writeNoteTool(newCtx),
    edit_triggers: editTriggers(newCtx),
    set_conviction: setConviction(newCtx),
    set_catalyst_date: setCatalystDate(newCtx),
    stop_watching: stopWatching(newCtx),
    watch_again: watchAgain(newCtx),
    get_theses: getTheses(newCtx),
    place_trade: placeTrade(newCtx),
    sell: sell(newCtx),
    withdraw_trade: withdrawTrade(newCtx),
    add: add(newCtx),
    get_portfolio_context: getPortfolioContext(newCtx),
    record_run_summary: recordRunSummary(newCtx),
    complete_run: completeRun(newCtx),
    read_knowledge_library: readKnowledgeLibrary(newCtx),
    ask_question: askQuestion(newCtx),
    // Podcast feature — see docs/PODCAST_PLAN.md.
    write_segment_transcript: writeSegmentTranscript(newCtx),
    read_past_transcripts: readPastTranscripts(newCtx),
    // Principal-chat cross-cutting read tools — only included in
    // principal-mode toolAllowlist; safe to register here unconditionally
    // because the per-mode allowlist filters them out everywhere else.
    list_analysts: listAnalysts(newCtx),
    read_analyst_config: readAnalystConfig(newCtx),
    list_runs: listRuns(newCtx),
    read_run: readRun(newCtx),
    read_accuracy_reports: readAccuracyReports(newCtx),
    list_proposals: listProposals(newCtx),
  };

  return toolsBase;
}

// ── Individual tool exports ────────────────────────────────────────────────────
export { getMarketContext } from "./get-market-context";
export { getStockData } from "./get-stock-data";
export { getEarningsData } from "./get-earnings-data";
export { getEarningsCalendar } from "./get-earnings-calendar";
export { getMarketMovers } from "./get-market-movers";
export { runScreenTool } from "./run-screen";
export { readTradeResultsTool } from "./read-trade-results";
export { getSecFilings } from "./get-sec-filings";
export { getCatalystCalendar } from "./get-catalyst-calendar";
// THESIS_RESEARCH_V2 — Phase 1 deep-research data tools.
export { getFinancialsDeep } from "./get-financials-deep";
export { getAnalystCoverage } from "./get-analyst-coverage";
export { getInsiderActivity } from "./get-insider-activity";
export { getEarningsHistory } from "./get-earnings-history";
export { getPeersWithMetrics } from "./get-peers-with-metrics";
// THESIS_RESEARCH_V2 — Phase 1.
export { dispatchThesisResearch } from "./dispatch-thesis-research";
// THESIS_LIFECYCLE_FIX Phase 2.
export { waitForThesisRefresh } from "./wait-for-thesis-refresh";
export { webSearch } from "./web-search";
export { recordThesis } from "./record-thesis";
export { passOnStock } from "./pass-on-stock";
export { watchStock } from "./watch-stock";
export { updateThesis } from "./update-thesis";
export { writeNoteTool } from "./write-note";
export { editTriggers } from "./edit-triggers";
export { setConviction } from "./set-conviction";
export { setCatalystDate } from "./set-catalyst-date";
export { stopWatching } from "./stop-watching";
export { watchAgain } from "./watch-again";
export { getTheses } from "./get-theses";
export { placeTrade } from "./place-trade";
export { sell } from "./sell";
export { withdrawTrade } from "./withdraw-trade";
export { add } from "./add";
export { getPortfolioContext } from "./get-portfolio-context";
export { recordRunSummary } from "./record-run-summary";
export { completeRun } from "./complete-run";
export { readKnowledgeLibrary } from "./read-knowledge-library";
export { askQuestion } from "./ask-question";
export { writeSegmentTranscript } from "./write-segment-transcript";
export { readPastTranscripts } from "./read-past-transcripts";
export { suggestPodcastConfigTool } from "./suggest-podcast-config";
export type { SuggestedPodcastConfig } from "./suggest-podcast-config";
// Principal-chat tools
export { listAnalysts } from "./list-analysts";
export { readAnalystConfig } from "./read-analyst-config";
export { listRuns } from "./list-runs";
export { readRun } from "./read-run";
export { readAccuracyReports } from "./read-accuracy-reports";
export { listProposals } from "./list-proposals";
