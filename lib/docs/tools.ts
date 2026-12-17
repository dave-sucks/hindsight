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
 * The Writer's tools. Its mode has no allowlist: its research data is pulled
 * in code before it writes (lib/agent/thesis-research/pull-data.ts: the stock
 * lookup and the filings, then its own loaders for the financials, the
 * earnings history, insiders, rivals and Wall Street's coverage), then one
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
    summary: "Any US stock, ours or not, at one of three depths, the words every read tool uses. A line to scan: price, the day, volume, against the S&P over a month, against the 21-day and 50-day, off the 52-week high, next report, and our status on it; the 5-day move, the 3-month strength, the market cap and the industry only when the screen filters or sorts on them. Filters combine (industry, market cap, the moves, the numbers the triggers read, reporting in the next days, by name, ours kept or left out). A row to decide, up to 10 named stocks: the line and chart line, then the chart's levels (swings, gaps, base, report day, pivot), the last report with how its day traded and the next, Wall Street's ratings, targets and EPS consensus with their change over the last month, and the valuation. Full to research: the row with its last eight reports, five years of filed financials, returns on capital, insider trades and an event date on file. The page draws the lines as the stock table.",
    resources: [
      { source: "hindsight", title: "The screen table", description: "Every US stock's numbers as of the last close, built each trading evening at 5:30 ET from the stored daily prices, the reports and the SEC's figures (ScreenRow): the moves, volume, the averages, the 52-week high, strength against the S&P, the last report and the next. Every row and filter reads it.", endpoint: "ScreenRow", example: "ACME $41.20 · +3.1% · 2.2× volume · +9.5% vs S&P over a month · Dec 17 report" },
      { source: "alpaca", title: "Today's movers", description: "In the session, a filter or sort on the day's move reads the top gainers and losers, warrants and rights filtered out.", endpoint: "/v1beta1/screener/stocks/movers", example: "SMMT +18.4%" },
      { source: "alpaca", title: "Live price", description: "The current price with the time it printed, the change and the day's range, one call for every stock in the read.", endpoint: "/v2/stocks/snapshots?symbols={tickers}", example: "NVDA $134.23 +2.1%" },
      { source: "hindsight", title: "This morning's chart numbers", description: "The averages, range, ATR, RSI and strength against the S&P, from the 6:30 snapshot (TickerIndicators): the numbers the stock's row and the triggers read.", endpoint: "TickerIndicators", example: "50-day $121.40 (rising; price +10.6%)" },
      { source: "alpaca", title: "The rest of the chart", description: "Swings, the base and its pivot, gaps, volume and the report day, from a year of daily bars through the same session. Today's volume is a count so far, N minutes into the session, against a full day's average, beside the last session's.", endpoint: "/v2/stocks/{ticker}/bars?timeframe=1Day", example: "Base — 34 sessions: pivot $128.10 · volume so far today, 39 minutes in: 0.48× a full day's average" },
      { source: "finnhub", title: "Company profile", description: "Name, exchange, shares outstanding (the market cap at the live price); the sector and industry are the stock's saved GICS place.", endpoint: "/stock/profile2?symbol={ticker}", example: "NVIDIA Corp · Semiconductors · $3.3T" },
      { source: "finnhub", title: "Reports", description: "The next report with its estimates (the earnings calendar), the last reports' EPS against the estimate (the plan gives four) and the filed revenue.", endpoint: "/calendar/earnings?symbol={ticker} · /stock/earnings?symbol={ticker}", example: "Next report Mar 26 after the close, EPS est $0.84" },
      { source: "sec", title: "Report days", description: "The company's results 8-Ks (item 2.02), with the minute SEC accepted each, and the stock's gap, close and volume on the session that traded it.", endpoint: "data.sec.gov/submissions/CIK{cik}.json", example: "2026-11-23 before the open: EPS $0.34 vs $0.32 est (+7.1%) · traded 2026-11-23: gap +4.1%, close +2.0%, volume 2.8× normal" },
      { source: "finnhub", title: "Wall Street ratings", description: "The stored Nasdaq row's targets and rating split, and the row from about a month before for the change; Finnhub's monthly trend only when the row has no split.", endpoint: "StreetConsensus · /stock/recommendation?symbol={ticker}", example: "Since 2026-11-16: average target $160.00 to $175.00 (+9.4%); ratings then 38 buy / 5 hold / 1 sell." },
      { source: "finnhub", title: "Financials and returns (full)", description: "Five years of the filed annual statements and the ratios; the return on capital, gross margin and cash against income of the last five filed years.", endpoint: "/stock/financials-reported?symbol={ticker}&freq=annual · /stock/metric?symbol={ticker}", example: "Return on capital 31.2% 28.4% 35.0% 41.7% 44.1%" },
      { source: "sec", title: "Insider trades (full)", description: "Form 4 trades over 90 days, one line per person per day, and the open-market buying of the last 30.", endpoint: "Form 4 · /stock/insider-transactions?symbol={ticker}", example: "Net direction: SELLING (-$4.60M across 12 transaction(s), 90d)" },
      { source: "sec", title: "Event date on file (full)", description: "The company's own dated FDA event from its 8-Ks, where its filings speak of one.", endpoint: "efts.sec.gov full-text search", example: "FDA decision (PDUFA date): 2027-01-29 (in 44 days)" },
    ],
    notes: ["It replaced the stock screen, the market movers, the earnings calendar and one stock's data (ER-150). Forward revenue estimates are not on it. No news: that is the web search's. The company paragraph, the peer table and the filings list are not on it (ER-189): listing filings is get_sec_filings'."],
  },
  get_market_context: {
    name: "Market context",
    kind: "market",
    sources: ["alpaca"],
    summary: "The market's numbers, the part every agent's Market and portfolio block opens with, word for word: SPY and QQQ, the regime (SPY against its 50- and 200-day averages), how the S&P has traded since its low, the 11 sector funds on the day, over their 50-day and over 3 months, and VIXY's day move. For the analyst builder and editor, which have no such block.",
    resources: [
      { source: "alpaca", title: "Index and sector quotes", description: "SPY, QQQ, VIXY and the 11 sector funds in one call. VIXY is a fund of VIX futures; no plan we hold serves the VIX index itself.", endpoint: "/v2/stocks/snapshots?symbols=SPY,QQQ,VIXY,XLK,...", example: "S&P 500 (SPY) $542.31 +0.80% · Nasdaq 100 (QQQ) $480.10 +1.10%" },
      { source: "alpaca", title: "The morning chart numbers", description: "SPY's and the sector funds' daily snapshot (TickerIndicators, 6:30 ET): the regime, the S&P since its low, the funds over their 50-day and over 3 months.", endpoint: "TickerIndicators", example: "Market risk-on: SPY $603.00 is 2.2% over its 50-day ($590.00) and 7.7% over its 200-day ($560.00)" },
    ],
    notes: ["No economic calendar: neither vendor we pay for serves one, and the tool's description says so; Fed, jobs and inflation dates come from the web search."],
  },
  get_catalyst_calendar: {
    name: "FDA catalyst calendar",
    kind: "market",
    sources: ["sec"],
    summary: "Dated FDA decisions taken from the companies' own 8-K filings, with the sentence they wrote and a link to the document.",
  },
  get_sec_filings: {
    name: "SEC filings",
    kind: "market",
    sources: ["sec"],
    summary: "Recent filings for one company or several: annual and quarterly reports, material events and insider trades. It can read a filing's text, or find a phrase in each stock's newest filing of a form in one call.",
    resources: [
      { source: "sec", title: "Company lookup", description: "Finds the SEC CIK identifier.", endpoint: "sec.gov/files/company_tickers_exchange.json", example: "NVDA → CIK 0001045810" },
      { source: "sec", title: "Recent filings", description: "The last 8 filings: annuals, quarterlies, material events, insider trades.", endpoint: "data.sec.gov/submissions/CIK{cik}.json", example: "8-K Mar 15 · Form 4, insider sale of 50K shares" },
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
  get_theses: {
    name: "Your theses",
    kind: "book",
    sources: ["hindsight"],
    summary: "The analyst's book: every stock it holds or watches, each with its situations and the guidance for them. Ask for one stock to get its full thesis and history.",
  },
  get_trades: {
    name: "Trades",
    kind: "book",
    sources: ["hindsight"],
    summary: "The trades, a line each: the ones waiting for you (and when each ends) and your answers (the price it was proposed at, the price now, the move since and the S&P since, what your answer made or lost), or one position's buy, adds, trims and sale. Read only: approving is yours.",
  },
  get_positions: {
    name: "Positions",
    kind: "book",
    sources: ["hindsight", "alpaca"],
    summary: "The positions, open or sold, a row each in the same columns: the shares and what we paid, an open one's worth, gain and day in dollars and its share of the account, a sold one's buy, sale and what it made (trims included), R, the S&P over the same days and the give-back from the high. Or the totals by analyst or playbook: the open ones' worth and gain, the sold ones' record.",
  },
  get_writeups: {
    name: "Write-ups",
    kind: "book",
    sources: ["hindsight"],
    summary: "The write-ups the account's agents keep at the end of their runs (the Market Reviewer's digest, the evening summary, the Portfolio Manager's, the look back's): one agent's, newest first, each with the day it was written, from a date or the last few.",
  },
  list_analysts: {
    name: "Analysts",
    kind: "book",
    sources: ["hindsight"],
    summary: "Every analyst, a line each: on or paused, what it is for, its positions against its limit, its sizes and its playbooks.",
  },
  read_analyst_config: {
    name: "Analyst settings",
    kind: "book",
    sources: ["hindsight"],
    summary: "One analyst in full, as its own runs read it: its strategy, its rules and its playbooks.",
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
    summary: "A question with two to five answers to tap.",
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
