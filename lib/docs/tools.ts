/**
 * The plain-words layer of the /docs tool catalog: each tool's name, kind,
 * sources and summary, and the agents the page filters by. Client-safe: it
 * imports no agent code. Which agent has which tool is read from the modes on
 * the server (./tool-catalog.ts).
 */

import type { AgentMode } from "@/lib/agent/modes";

export type DocsAgentId = "morning" | "trigger" | "chat" | "writer" | "builder";
export type ToolKind = "market" | "book" | "thesis" | "trade" | "run";
export type ToolSource = "alpaca" | "finnhub" | "sec" | "openai" | "anthropic" | "hindsight" | "inngest";

export interface DocsAgent {
  id: DocsAgentId;
  name: string;
  /** The modes whose allowlists make up this agent. */
  modes: readonly AgentMode[];
}

export const DOCS_AGENTS: readonly DocsAgent[] = [
  { id: "morning", name: "Morning run", modes: ["research-run"] },
  { id: "trigger", name: "Trigger run", modes: ["tactical"] },
  { id: "chat", name: "Chat", modes: ["principal"] },
  { id: "writer", name: "Writer", modes: [] },
  { id: "builder", name: "Analyst builder", modes: ["builder", "editor"] },
];

/**
 * The Writer's tools. Its mode has no allowlist: its research data is read
 * by its up-front calls before it writes (get_stocks in full, with the
 * financials, the reports, insiders and Wall Street's coverage, and
 * get_sec_filings; lib/agent/engine/agents/writer.ts), then one
 * research call uses Claude's own web search, saves with submit_thesis and
 * tailors the triggers with edit_triggers (lib/agent/run-thesis-writer.ts).
 */
export const WRITER_TOOLS: readonly string[] = [
  "get_stocks",
  "get_sec_filings",
  "web_search",
  "submit_thesis",
  "edit_triggers",
];

export const TOOL_KINDS: readonly { id: ToolKind; name: string; short: string }[] = [
  { id: "market", name: "Market & research", short: "Market data" },
  { id: "book", name: "Your book", short: "Your book" },
  { id: "thesis", name: "Changing a thesis", short: "Thesis edits" },
  { id: "trade", name: "Trades", short: "Trades" },
  { id: "run", name: "Running the run", short: "Run steps" },
];

export const TOOL_SOURCES: Record<ToolSource, string> = {
  alpaca: "Alpaca",
  finnhub: "Finnhub",
  sec: "SEC EDGAR",
  openai: "OpenAI",
  anthropic: "Anthropic",
  hindsight: "Hindsight",
  inngest: "Inngest",
};

export interface ToolResource {
  source: ToolSource;
  title: string;
  description: string;
  endpoint: string;
  example?: string;
}

export interface ToolDoc {
  name: string;
  kind: ToolKind;
  sources: readonly ToolSource[];
  summary: string;
  /** A trade: it becomes a proposal that waits for your approval. */
  approval?: boolean;
  resources?: readonly ToolResource[];
  notes?: readonly string[];
}

export interface CatalogTool extends ToolDoc {
  code: string;
  agents: DocsAgentId[];
}

export const TOOL_DOCS: Record<string, ToolDoc> = {
  // ── Market & research ────────────────────────────────────────────────
  get_stocks: {
    name: "Stocks",
    kind: "market",
    sources: ["alpaca", "finnhub", "sec", "hindsight"],
    summary: "Any US stock, ours or not. With no screen filter, our stocks: the book, a part of it (by status, analyst, playbook or situation), or stocks by ticker, as a line, a row or in full, each with its situations and the guidance for them. A screen: a row each in the same columns as our stocks' rows: price, the day, volume, 5-day, against the S&P over a month and three, against the 20-day and 50-day, off the 52-week high, industry, market cap, next report, and our status on it. A named stock we passed on or dropped says why. Filters combine (industry, market cap, the moves, the numbers the triggers read, reporting in the next days, by name, ours kept or left out). Up to 10 named stocks read in full: the chart, the company's GICS place, its last eight reports with how the stock traded each, Wall Street's ratings and targets, and the valuation. The page draws the rows as the stock table.",
    resources: [
      { source: "hindsight", title: "The screen table", description: "Every US stock's numbers as of the last close, built each trading evening at 5:30 ET from the stored daily prices, the reports and the SEC's figures (ScreenRow): the moves, volume, the averages, the 52-week high, strength against the S&P, the last report and the next. Every row and filter reads it.", endpoint: "ScreenRow", example: "ACME $41.20 · +3.1% · 2.2× volume · +9.5% vs S&P over a month · Dec 17 report" },
      { source: "alpaca", title: "Today's movers", description: "In the session, a filter or sort on the day's move reads the top gainers and losers, warrants and rights filtered out.", endpoint: "/v1beta1/screener/stocks/movers", example: "SMMT +18.4%" },
      { source: "alpaca", title: "Live price", description: "The current price with the time it printed, the change and the day's range, one call for every stock in the read.", endpoint: "/v2/stocks/snapshots?symbols={tickers}", example: "NVDA $134.23 +2.1%" },
      { source: "hindsight", title: "This morning's chart numbers", description: "The averages, range, ATR, RSI and strength against the S&P, from the 6:30 snapshot (TickerIndicators): the numbers the stock's row and the triggers read.", endpoint: "TickerIndicators", example: "50-day $121.40 (rising; price +10.6%)" },
      { source: "alpaca", title: "The rest of the chart", description: "Swings, the base and its pivot, gaps, volume and the report day, from a year of daily bars through the same session. Today's volume is a count so far, N minutes into the session, against a full day's average, beside the last session's.", endpoint: "/v2/stocks/{ticker}/bars?timeframe=1Day", example: "Base — 34 sessions: pivot $128.10 · volume so far today, 39 minutes in: 0.48× a full day's average" },
      { source: "finnhub", title: "Company profile", description: "Name, exchange, shares outstanding (the market cap at the live price); the sector and industry are the stock's saved GICS place.", endpoint: "/stock/profile2?symbol={ticker}", example: "NVIDIA Corp · Semiconductors · $3.3T" },
      { source: "finnhub", title: "Reports", description: "The next report with its estimates (the earnings calendar), the last reports' EPS against the estimate (the plan gives four) and the filed revenue.", endpoint: "/calendar/earnings?symbol={ticker} · /stock/earnings?symbol={ticker}", example: "Next report Mar 26 after the close, EPS est $0.84" },
      { source: "sec", title: "Report days", description: "The company's results 8-Ks (item 2.02), with the minute SEC accepted each, and the stock's gap, close and volume on the session that traded it.", endpoint: "data.sec.gov/submissions/CIK{cik}.json", example: "2026-11-23 before the open: EPS $0.34 vs $0.32 est (+7.1%) · traded 2026-11-23: gap +4.1%, close +2.0%, volume 2.8× normal" },
      { source: "finnhub", title: "Wall Street ratings and targets", description: "The stored row: Finnhub's buys, holds and sells, and SentiSense's target range. A stock with no row gets the ratings alone. Then Alpha Vantage's EPS estimates for the next quarter and this fiscal year, each now and 30 days ago.", endpoint: "StreetConsensus · EpsEstimate · /stock/recommendation?symbol={ticker}", example: "Consensus: BUY · 44 analysts · Targets: Avg $175.00" },
    ],
    notes: ["It replaced the stock screen, the market movers, the earnings calendar and one stock's data (ER-150). Forward revenue estimates and annual statements are not on it (ER-91). No news: that is the web search's."],
  },
  get_market_context: {
    name: "Market context",
    kind: "market",
    sources: ["alpaca"],
    summary: "The market's numbers: SPY and QQQ, the regime (SPY against its 50- and 200-day averages), how the S&P has traded since its low, the 11 sector funds on the day, over their 50-day and over 3 months, and VIXY's day move; in full, each industry fund against the S&P over 3 months. The trigger run, the morning run, the post-trade write-up, the Portfolio Manager, the Market Reviewer and the look back read it before their first step.",
    resources: [
      { source: "alpaca", title: "Index and sector quotes", description: "SPY, QQQ, VIXY and the 11 sector funds in one call. VIXY is a fund of VIX futures; no plan we hold serves the VIX index itself.", endpoint: "/v2/stocks/snapshots?symbols=SPY,QQQ,VIXY,XLK,...", example: "S&P 500 (SPY) $542.31 +0.80% · Nasdaq 100 (QQQ) $480.10 +1.10%" },
      { source: "alpaca", title: "The morning chart numbers", description: "SPY's, the sector funds' and the industry funds' daily snapshot (TickerIndicators, 6:30 ET): the regime, the S&P since its low, the funds over their 50-day and over 3 months.", endpoint: "TickerIndicators", example: "Market risk-on: SPY $603.00 is 2.2% over its 50-day ($590.00) and 7.7% over its 200-day ($560.00)" },
    ],
    notes: ["No economic calendar: neither vendor we pay for serves one, and the tool's description says so; Fed, jobs and inflation dates come from the web search."],
  },
  get_sec_filings: {
    name: "SEC filings",
    kind: "market",
    sources: ["sec"],
    summary: "Recent filings for one company or several: annual and quarterly reports, material events and insider trades. It can read a filing's text, or find a phrase in each stock's newest filing of a form in one call.",
    resources: [
      { source: "sec", title: "Company lookup", description: "Finds the SEC CIK identifier.", endpoint: "sec.gov/files/company_tickers_exchange.json", example: "NVDA → CIK 0001045810" },
      { source: "sec", title: "Recent filings", description: "The filings of the companies named, our stocks or the market, by form, 8-K item and day, from the SEC's search. When the search is down, the companies' own filing lists answer (data.sec.gov/submissions); the whole market has no such list.", endpoint: "efts.sec.gov/LATEST/search-index", example: "CRWD 8-K Dec 23, officer or director leaving or joining (5.02), material" },
      { source: "sec", title: "Filing text", description: "The words of one filing or its press-release exhibit, cleaned, with 8-K items labelled.", endpoint: "sec.gov/Archives/edgar/data/{cik}/{accession}/{document}", example: "[Item 8.01, other events] On September 21, 2026, the Company…" },
      { source: "sec", title: "Find in the newest filing", description: "For each stock named, its newest filing of one form, and the lines of it that hold a phrase.", endpoint: "sec.gov/Archives/edgar/data/{cik}/{accession}/{document}", example: "MRNA 10-Q filed 2026-11-06: Cash and cash equivalents $1,927 …" },
    ],
  },
  web_search: {
    name: "Web search",
    kind: "market",
    sources: ["openai", "anthropic"],
    summary: "The model's own web search, the way you ask ChatGPT or Claude a question and it searches: OpenAI's on a GPT agent, Anthropic's on a Claude one. The model searches inside its call as often as it needs; the Writer's is capped at 4 searches. Every agent that lists web_search gets it (toolsByName, lib/agent/model.ts; ER-132).",
    resources: [
      { source: "openai", title: "OpenAI web search", description: "The GPT agents' searches, run by OpenAI inside the call (the Responses API).", endpoint: "openai.tools.webSearch({})" },
      { source: "anthropic", title: "Claude web search", description: "The Claude agents' searches (the Writer, the holding refresh, chat), run by Claude inside the call.", endpoint: "anthropic.tools.webSearch_20250305({ maxUses })" },
    ],
  },

  // ── Your book ────────────────────────────────────────────────────────
  get_trades: {
    name: "Trades",
    kind: "book",
    sources: ["hindsight"],
    summary: "The trades, a line each: the ones waiting for you (and when each ends) and your answers (the price it was proposed at, the price now, the move since and the S&P since, what your answer made or lost), or one position's buy, adds, trims and sale. Or the totals by analyst, by playbook or by your answer. Read only: approving is yours.",
  },
  get_positions: {
    name: "Positions",
    kind: "book",
    sources: ["hindsight", "alpaca"],
    summary: "The account, then our record: the portfolio snapshot (its value and cash, the day and since the start, its sectors and industries, the day's fills), then the positions we sold, a row each: what it made (trims included), R, the S&P over the same days, the give-back from the high, why it closed, its analyst and playbook. Or the record by analyst or playbook. A stock we hold is get_stocks' row.",
  },
  get_writeups: {
    name: "Write-ups",
    kind: "book",
    sources: ["hindsight"],
    summary: "The write-ups the account's agents keep at the end of their runs (the Market Reviewer's digest, the evening summary, the Portfolio Manager's, the look back's): one agent's, newest first, each with the day it was written, from a date or the last few.",
  },
  get_playbooks: {
    name: "Playbooks",
    kind: "book",
    sources: ["hindsight"],
    summary: "The playbooks as Settings → Playbook shows them, each one's words and its triggers: by name, an analyst's, or a stock's (its analyst's, then its own).",
  },
  get_news: {
    name: "News",
    kind: "market",
    sources: ["finnhub"],
    summary: "Headlines on stocks since a time, from Finnhub's company news: the ones you name, every stock we hold and watch, or the ones in a situation, newest first, each with its outlet and time. Titles only; a stock whose news couldn't be read is named.",
  },
  get_analysts: {
    name: "Analysts",
    kind: "book",
    sources: ["hindsight"],
    summary: "The analysts: a line each (on or paused, what it is for, its positions against its limit, its sizes and its playbooks), or one in full with its strategy, its settings and its Triggers-tab rules.",
  },
  read_knowledge_library: {
    name: "Strategy library",
    kind: "book",
    sources: ["hindsight"],
    summary: "Strategy archetypes and vetted research sources, used when building or editing an analyst.",
  },

  // ── Changing a thesis ────────────────────────────────────────────────
  watch_stock: {
    name: "Watch a stock",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "Puts a stock you want back at a price or on a day on watch, with no view yet, and writes its one Review.",
  },
  pass_on_stock: {
    name: "Pass on a stock",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "For a stock we don't cover: records that we researched it and pass, with the reason. Saved as Passed, never woken, so the idea isn't pitched again. The chat with no analyst pinned names the analyst.",
  },
  write_note: {
    name: "Note",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "A note on a stock, one line in its Activity. In a run it is the analyst's review and its verdict, and the reason on any trade the run proposed; in chat it is your reasoning, in your words.",
  },
  edit_triggers: {
    name: "Edit triggers",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "Adds, edits or removes a stock's triggers one at a time, by id, and names the playbook they come from. Only you move a sale's price down.",
  },
  set_conviction: {
    name: "Set conviction",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "Changes the analyst's conviction on a stock, with the reason.",
  },
  set_catalyst_date: {
    name: "Set the catalyst date",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "Sets the day a stock's dated event lands, as the company announced it; the pre-catalyst triggers count the days to it.",
  },
  stop_watching: {
    name: "Stop watching",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "For a stock we watch: drops it, with the reason. It leaves the watchlist for good.",
  },
  watch_again: {
    name: "Watch again",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "For a stock we sold, or one promoted and not bought again: puts it back on watch, its sale triggers off.",
  },
  dispatch_thesis_research: {
    name: "Send to the Writer",
    kind: "thesis",
    sources: ["hindsight", "inngest"],
    summary: "Starts the Writer on one stock, for this analyst or another named by its name: fresh research and a rewritten thesis in about four minutes. A stock an agent sends to an analyst new to it must pass that analyst's settings: it is on, and the stock is in its universe.",
    resources: [
      { source: "inngest", title: "app/thesis.write.requested", description: "Starts the Writer as its own run, linked to the run that asked.", endpoint: "inngest.send({ name: 'app/thesis.write.requested' })" },
    ],
  },
  wait_for_thesis_refresh: {
    name: "Check on the Writer",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "Waits for, or checks on, a Writer it started, and returns the fresh thesis when it lands.",
  },
  submit_thesis: {
    name: "Submit the thesis",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "The Writer's last step: the decision (direction, plan, triggers, conviction) handed back and checked before it's saved.",
  },

  // ── Trades ───────────────────────────────────────────────────────────
  place_trade: {
    name: "Buy",
    kind: "trade",
    sources: ["alpaca", "hindsight"],
    approval: true,
    summary: "Proposes a buy on a stock with a thesis: the analyst's trade size, full or half, never past the most in one stock.",
    resources: [
      { source: "alpaca", title: "Submit order", description: "The order on its ticket's terms: a buy a Day limit at the price it fired at plus your chase, a sale at the market; sent once you approve.", endpoint: "placeMarketOrder({ symbol, qty, side })", example: "BUY 74 shares NVDA @ $134.23" },
      { source: "hindsight", title: "Record position", description: "Saves the position and moves the thesis from Watching to Holding.", endpoint: "prisma.position.create()" },
    ],
  },
  add: {
    name: "Add",
    kind: "trade",
    sources: ["alpaca", "hindsight"],
    approval: true,
    summary: "Proposes buying more of a stock we hold, sized at half a new buy's risk and capped by the most the analyst may hold in one stock.",
  },
  sell: {
    name: "Sell",
    kind: "trade",
    sources: ["alpaca", "hindsight"],
    approval: true,
    summary: "Proposes selling all or part of a holding. Its label comes from the trigger that fired: a stop, a target, or the analyst's own call. It replaces any other trade on the stock that waits for you; the same kind already waiting stays.",
    resources: [
      { source: "alpaca", title: "Sell all shares", description: "Closes the full position once you approve.", endpoint: "closeOpenPosition(symbol)", example: "Closed 50 AAPL @ $192.40 · +$710 (+7.9%)" },
      { source: "hindsight", title: "Record outcome", description: "Marks the position closed with the gain and the reason.", endpoint: "tradeDecision.create({ SELL })", example: "EXIT: TARGET · WIN · +$710" },
    ],
  },

  withdraw_trade: {
    name: "Withdraw a waiting trade",
    kind: "thesis",
    sources: ["hindsight"],
    summary: "Takes back the trade on a stock that waits for you, when the run no longer wants it made. The proposal comes down and the stock's Activity says who withdrew it, its analyst or the Portfolio Manager; the run's note on the stock says why.",
    resources: [
      { source: "hindsight", title: "Withdraw the proposal", description: "The waiting order comes down; a proposed buy's staged position goes with it.", endpoint: "order.updateMany({ WITHDRAWN })", example: "Withdrew a buy of 14 shares, waiting since Nov 25" },
    ],
  },

  propose_move: {
    name: "Propose a move",
    kind: "thesis",
    sources: ["hindsight"],
    approval: true,
    summary: "Proposes moving a stock we hold to another analyst, which you approve or reject like a trade. Once approved the new analyst's rules and sizing apply, the stock's triggers stay as they were (the floor included), and that analyst's Writer files it under one of its playbooks. The run's note on the stock is the proposal's reason.",
    resources: [
      { source: "hindsight", title: "Propose the move", description: "A move order waits for you; one trade or move waits per stock.", endpoint: "order.create({ intent: MOVE })", example: "Move MU to Tech Leaders, on the compounder playbook" },
    ],
  },

  // ── Running the run ──────────────────────────────────────────────────
  ask_question: {
    name: "Ask you",
    kind: "run",
    sources: ["hindsight"],
    summary: "A question with two to five answers to tap, after its advice, its recommended answer first.",
  },
  suggest_config: {
    name: "Propose settings",
    kind: "run",
    sources: ["hindsight"],
    summary: "An analyst's full setup, shown beside today's for you to accept.",
  },
};


/** A setup as the docs show it: the playbook entry in lib/agent/knowledge/setups.ts, text only. */
export interface DocsSetup {
  id: string;
  name: string;
  /** What it is. */
  about: string;
  qualifies: readonly string[];
  howToRead: readonly string[];
  rules: readonly string[];
  /** Its playbook's triggers as the catalog seeds them, one list per moment they are written. */
  triggers: ReadonlyArray<{ label: string; sentences: readonly string[] }>;
}
