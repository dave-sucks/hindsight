/**
 * What an agent can be given (docs/plans/AGENT_ENGINE.md), client-safe: the
 * facts that make up its context, and the one line every first message opens
 * with. Each says what it holds and the file
 * its text comes from. The engine (./engine.ts) puts them together.
 */
import type { ContextId } from "./types";

export interface PartDef {
  title: string;
  /** What it holds, in a line. */
  about: string;
  /** The file its text comes from. */
  source: string;
}

/** The facts a record may send with an agent's instructions, where they were measured: the analyst, the playbooks, the stock's situations. */
const PLACED_IN_INSTRUCTIONS: Record<"the_analyst" | "playbooks" | "playbook_index" | "the_playbook" | "situations", PartDef> = {
  the_analyst: {
    title: "The analyst",
    about: "The analyst it works for: its strategy in its own words, its rules (direction, size, slots, and the stocks it may cover where its fence narrows them) and its playbooks, a line each; the same on each of its runs. The chat at the portfolio level and the Portfolio Manager read each analyst's room instead: on or paused, its slots against its limit, its trade size and the most in one stock.",
    source: "lib/agent/analyst-brief.ts",
  },
  playbook_index: {
    title: "The analyst's playbooks, an index",
    about: "Each of the analyst's other playbooks by its name and what it is, the stock's own named; any one in full is read_knowledge_library, which gives the same text the_playbook does.",
    source: "lib/agent/context/playbooks.ts (playbookIndexText; Settings → Playbooks)",
  },
  playbooks: {
    title: "The analyst's playbooks",
    about: "Each of the analyst's playbooks in its one text, the same in every run: what it is and what a buy expects, what qualifies, how to read it, its rules, and its lines for a stock we watch and for a stock we hold; with this analyst's record on each. On a stock, its own is named: it is the stock's playbook block.",
    source: "lib/agent/knowledge/playbooks.ts (playbookText, playbooksBlock; Settings → Playbooks)",
  },
  the_playbook: {
    title: "The stock's playbook",
    about: "The playbook the stock is on, in its one text, its lines for where the stock is each marked on the stock or not. A stock with none is told so in a line.",
    source: "lib/agent/knowledge/playbooks.ts (playbookText, stockPlaybookText; Settings → Playbooks)",
  },
  situations: {
    title: "The stock's situations",
    about: "The situations the stock is in now, and what each asks, from the one table.",
    source: "lib/agent/situations.ts",
  },
};

/** The line every first message opens with. */
export const DATE_LINE: PartDef = {
  title: "The date and account",
  about: "The date and time in New York, and whether the account is paper or live. Every first message opens with it.",
  source: "lib/agent/engine/engine.ts (dateLine)",
};

export interface ContextDef extends PartDef {
  /** Printed under the group's heading, once, before the first of the group's reads an agent gets. */
  group?: "market_and_portfolio";
}

export const GROUP_HEADINGS = { market_and_portfolio: "## Market and portfolio" } as const;

/** Every fact an agent can be given, in its instructions or its first message. */
export const CONTEXT: Record<ContextId, ContextDef> = {
  ...PLACED_IN_INSTRUCTIONS,
  analyst_room: {
    title: "The analyst's room",
    about: "How full the analyst is: its positions and buys waiting against its limit, and the stocks it holds; on a stock it already holds, nothing (an add takes no slot).",
    source: "lib/agent/capacity.ts (capacityLine), lib/agent/context/the-analyst.ts",
  },
  market_numbers: {
    title: "Market numbers",
    about: "The S&P 500 and Nasdaq 100, the regime, the 11 sectors, VIXY and our stocks reporting soon, written by code for the request.",
    source: "lib/market-data/market-numbers.ts",
    group: "market_and_portfolio",
  },
  market_digest: {
    title: "Market digest",
    about: "The 9:00 AM Market Reviewer's write-up of the market's day, if it is from the last 4 days.",
    source: "lib/agent/market-reviewer (the MarketDigest row)",
    group: "market_and_portfolio",
  },
  portfolio: {
    title: "The portfolio",
    about: "Today's snapshot of the account: value, cash, every holding and how it moved, the day's buys and sells, and the proposals waiting for you.",
    source: "lib/portfolio/snapshot.ts",
    group: "market_and_portfolio",
  },
  portfolio_digest: {
    title: "Portfolio digest",
    about: "The latest 8 PM summary of the account written for you, if it is from the last 4 days.",
    source: "lib/agent/digest-writer.ts (the PortfolioDigest row)",
    group: "market_and_portfolio",
  },
  the_book: {
    title: "Our stocks",
    about: "Every stock we hold and watch, one list for whoever the run is about. The account: the stock table, one line each with the same columns (its analyst, its situation, price, the day's move and volume, the 5-day and 1-month moves, where it sits against the S&P, its 50-day average and its 52-week high, the gain since the buy, outlook, conviction and the next report). An analyst, or the chat pinned to one: its own stocks as its get_theses read gives them, a quiet stock one line, a stock in a situation its full row.",
    source: "lib/agent/stock-table.ts; lib/agent/context/the-book.ts (get_theses)",
  },
  the_cases: {
    title: "The book, and what each case rests on",
    about: "Every stock we hold or watch, held then watched, each once: its analyst, the first sentence of its belief and its KPIs. A holding's KPIs are whole; a watch's leave out a closing sentence that says only when it is read.",
    source: "lib/agent/book.ts (loadCases)",
  },
  the_stock: {
    title: "The stock",
    about: "The stock as every run reads it (get_theses): the belief, its triggers with ids, the position, the last notes, the chart and the Street, and what its playbook checks before a buy.",
    source: "lib/agent/row-for-model.ts (stockFromRead)",
  },
  stock_data: {
    title: "The stock's data",
    about: "Price and chart levels, financials, earnings history, the Street's view, insiders, peers, filings, headlines, our history with the stock, and the business's returns over its last five filed fiscal years (return on capital, gross margin, free cash flow against net income).",
    source: "lib/agent/thesis-research/format-data-block.ts; lib/market-data/business-quality.ts",
  },
  this_week: {
    title: "Your stocks this week",
    about: "The analyst's stocks (for the account, every stock we hold and watch) that reported in the last 5 days, with their numbers, and the serious and material filings on them in the last 7 days, with what each is.",
    source: "lib/agent/context/this-week.ts (the earnings calendar; filingsOnBook)",
  },
  headlines: {
    title: "Headlines on our stocks",
    about: "Each stock we hold and watch with its company headlines since the last close, up to 3 each, newest first: the title, the outlet and the time. One line counts the stocks with none, and one names those whose news couldn't be read.",
    source: "lib/agent/context/headlines.ts (Finnhub company news)",
  },
  industries: {
    title: "Sectors and industries against the S&P",
    about: "Each sector's SPDR fund and each industry fund in the GICS table, by its 3-month return against the S&P's, best to worst, with the stocks we hold or watch in each.",
    source: "lib/agent/context/industries.ts (lib/market-data/funds-board.ts: the 06:30 chart snapshot of each fund; each stock's saved GICS place)",
  },
  earnings_calendar: {
    title: "The earnings calendar",
    about: "Who reported in the last 7 days and who reports in the next 14, outside the analyst's book, as get_earnings_calendar reads it.",
    source: "lib/agent/discovery/run.ts (earningsCalendar)",
  },
  account_writeups: {
    title: "The account agents' last write-ups",
    about: "The newest write-up of each account agent that keeps one (the Portfolio Manager, the look back), with the day each was written: the Portfolio Manager's ranking and what it did, the look back's findings on the week.",
    source: "lib/agent/portfolio-manager/run.ts (lastWriteups)",
  },
  manager_writeup_today: {
    title: "What the Portfolio Manager wrote today",
    about: "The Portfolio Manager's write-up, only on the day it wrote one: on any other day nothing is sent.",
    source: "lib/agent/portfolio-manager/run.ts (todaysWriteup)",
  },
  discovery_picks: {
    title: "The hunters' picks",
    about: "Each discovery agent's line over all its picks against the S&P (5, 20 and 60 trading days held), then each pick it made in the last 7 days and each whose grade came due in them: the stock, the analyst it was for, the day, whether it went to research, and each horizon's result or due day.",
    source: "lib/agent/context/discovery-picks.ts (lib/discovery/pick-grades-load.ts: DiscoveryPick and the stored daily prices)",
  },
  the_trade: {
    title: "The trade we're in",
    about: "On a stock we hold: who bought it, when, at what and on which playbook, every move to another analyst since, and its playbook now. A held stock's playbook is how that trade is managed.",
    source: "lib/agent/context/the-trade.ts (theTradeText)",
  },
  other_analysts: {
    title: "The other analysts",
    about: "The other analysts trading the same book (paper or live) that are on, each with what it owns in its own words and each playbook it trades in a line, a paused one named: where a stock belongs when none of its own analyst's playbooks fits and one of another's does.",
    source: "lib/agent/context/other-analysts.ts (otherAnalystsText)",
  },
  reviewer_last: {
    title: "The Market Reviewer's last digest and notes",
    about: "The Market Reviewer's notes of the last 5 days and its last digest.",
    source: "lib/agent/market-reviewer/run.ts (reviewerLastOutput)",
  },
};
