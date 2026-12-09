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
const PLACED_IN_INSTRUCTIONS: Record<"the_analyst" | "playbooks" | "holding_playbooks" | "the_playbook" | "situations", PartDef> = {
  the_analyst: {
    title: "The analyst",
    about: "The analyst it works for: its strategy in its own words, its rules (direction, hold style, size, slots, and the stocks it may cover where its fence narrows them) and its playbooks, a line each. The chat at the portfolio level and the Portfolio Manager read each analyst's room instead: on or paused, its slots against its limit, its trade size and the most in one stock.",
    source: "lib/agent/analyst-brief.ts",
  },
  playbooks: {
    title: "The analyst's playbooks",
    about: "Each of the analyst's playbooks in full: when it applies, what confirms a buy, its watch triggers, and this analyst's record on it. The Writer picks a stock's playbook from them.",
    source: "lib/agent/knowledge/playbooks.ts (playbooksBlock; Settings → Playbooks)",
  },
  holding_playbooks: {
    title: "The analyst's playbooks, for a stock we hold",
    about: "Each of the analyst's playbooks as a stock we hold reads them: what it is, its own rules, what failure looks like, its lines for a holding, and this analyst's record on it. The Holding refresh names the one that manages the trade we're in from them; what a buy needs and its watch triggers are left out, since a stock that is down fails every buy's checklist.",
    source: "lib/agent/knowledge/playbooks.ts (holdingPlaybooksBlock; Settings → Playbooks)",
  },
  the_playbook: {
    title: "The stock's playbook",
    about: "The playbook the stock is on: what it is, what it needs and its own rules, then its lines for a holding or a watch, whichever the stock is, each marked on the stock or not. A stock with none is told so in a line.",
    source: "lib/agent/knowledge/playbooks.ts (stockPlaybookText; Settings → Playbooks)",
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
  playbook_rules: {
    title: "The playbooks' rules",
    about: "Each of the analyst's playbooks' needs and its own rules: how it adds (on strength, on weakness, or not at all), a report, the floor as the stock works, a market flush, and after a sale.",
    source: "lib/agent/context/playbooks.ts (playbookRulesText)",
  },
  playbook_buys: {
    title: "What a buy on each playbook looks like",
    about: "Each of the analyst's playbooks' buy trigger and what confirms a buy, a line each. After the buy says which playbook the buy actually was from them; FDA dates reads the run-up's buying window off it.",
    source: "lib/agent/knowledge/playbooks.ts (playbookBuysBlock; Settings → Playbooks)",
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
  manager_writeup: {
    title: "The Portfolio Manager's last write-up",
    about: "What the Portfolio Manager wrote on its last run, with the day it wrote it: where the money is, its ranking, what it did.",
    source: "lib/agent/portfolio-manager/run.ts (lastWriteup)",
  },
  manager_writeup_today: {
    title: "What the Portfolio Manager wrote today",
    about: "The Portfolio Manager's write-up, only on the day it wrote one: on any other day nothing is sent.",
    source: "lib/agent/portfolio-manager/run.ts (todaysWriteup)",
  },
  the_trade: {
    title: "The trade we're in",
    about: "On a stock we hold: who bought it, when, at what and on which playbook, every move to another analyst since, and its playbook now. A held stock's playbook is how that trade is managed.",
    source: "lib/agent/context/the-trade.ts (theTradeText)",
  },
  other_analysts: {
    title: "The other analysts",
    about: "The other analysts trading the same book (paper or live) that are on, each with what it owns in its own words and each playbook it trades in a line, a paused one named: where a stock we hold belongs when none of its own analyst's playbooks fits.",
    source: "lib/agent/context/other-analysts.ts (otherAnalystsText)",
  },
  reviewer_last: {
    title: "The Market Reviewer's last digest and notes",
    about: "The Market Reviewer's notes of the last 5 days and its last digest.",
    source: "lib/agent/market-reviewer/run.ts (reviewerLastOutput)",
  },
};
