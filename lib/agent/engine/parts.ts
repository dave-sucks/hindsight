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
const PLACED_IN_INSTRUCTIONS: Record<"the_analyst" | "playbooks" | "the_playbook" | "situations", PartDef> = {
  the_analyst: {
    title: "The analyst",
    about: "The analyst it works for: its strategy in its own words, its rules (direction, size, slots, and the stocks it may cover where its fence narrows them) and its playbooks by name; the same on each of its runs. The chat at the portfolio level, the Portfolio Manager and the look back read the analysts instead, a line each: on or paused, what it is for, its slots against its limit, its trade size, the most in one stock and its playbooks.",
    source: "lib/agent/analyst-brief.ts",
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
    about: "The S&P 500 and Nasdaq 100, the regime, how the S&P has traded since its low, the 11 sectors on the day, against their 50-day and over 3 months, and VIXY, written by code for the request. A stock's next report is on its own line, not here.",
    source: "lib/market-data/market-numbers.ts",
    group: "market_and_portfolio",
  },
  market_digest: {
    title: "Market digest",
    about: "The 9:00 AM Market Reviewer's newest write-up of the market's day, stamped with when it was written, links taken out. The Market Reviewer reads its own whole, links included (`reviewer_writeup`).",
    source: "lib/agent/writeups.ts (the Market Reviewer's write-up)",
    group: "market_and_portfolio",
  },
  portfolio: {
    title: "The portfolio",
    about: "Today's snapshot of the account: its value and cash, what it has made, how hard it swings with the S&P, how much of it each sector and industry holds, and the day's buys and sells. Each holding and each trade waiting is said once elsewhere: in the stock's row, and in the trades waiting.",
    source: "lib/portfolio/snapshot.ts",
    group: "market_and_portfolio",
  },
  portfolio_digest: {
    title: "Portfolio digest",
    about: "The newest 8 PM summary of the account written for you, stamped with when it was written.",
    source: "lib/agent/writeups.ts (the 8 PM digest's write-up)",
    group: "market_and_portfolio",
  },
  the_book: {
    title: "Our stocks",
    about: "Every stock we hold and watch, one list for whoever the run is about. The account: the stock table, one line each with the same columns (its analyst, its situation, price, the day's move and volume, while the market is shut the move since the close, the 5-day and 1-month moves, where it sits against the S&P, its 50-day average and its 52-week high, the gain since the buy, outlook, conviction and the next report). An analyst, or the chat pinned to one: two of its get_theses reads, every stock a line of the table, then its stocks in a situation at a row's depth, a block each.",
    source: "lib/agent/stock-table.ts; lib/agent/context/the-book.ts (get_theses)",
  },
  the_book_lines: {
    title: "Our stocks",
    about: "The analyst's stocks, held and watched, as its get_theses read gives them at a line's depth: one line each of the stock table, and no rows, no rules every stock inherits and no situations. For an agent that needs to know which stocks the analyst covers, not to work them.",
    source: "lib/agent/stock-table.ts; lib/agent/context/the-book.ts (get_theses, detail line)",
  },
  waiting_trades: {
    title: "Waiting for the owner",
    about: "Every trade waiting for the owner on the account, a line each with its reason, in the words get_trades gives: the trade, who proposed it, when and at what price, until when it waits, the move since against the S&P's, what a sale would realize. For the account agents that work the queue without get_trades.",
    source: "lib/agent/context/waiting-trades.ts; lib/agent/proposal-line.ts",
  },
  the_stock: {
    title: "The stock",
    about: "The stock as every run reads it, get_theses' text in full, by its thesis's id at any status: one block: the stock as get_stocks gives it in full (its line, its chart line, its chart's levels, its reports, Wall Street, the valuation, five years of financials and insider trades), then our thesis: its own cells a line each (the move since we bought or began watching, the position) and its row whole: the company, the belief, its triggers with ids and reasons, the bull and bear cases, 45 days of Activity. A stock with no thesis yet is its row and chart line as get_stocks writes them.",
    source: "lib/agent/theses-text.ts (thesesText); lib/agent/stock-table.ts (stockBlocks); lib/agent/row-for-model.ts (rowLines)",
  },
  the_stock_row: {
    title: "The stock",
    about: "The stock as every run reads it, get_theses' text at a row's depth, by its thesis's id at any status: one block: the stock as get_stocks gives it to decide (its line, its chart line, its chart's levels, its last report and the next, Wall Street with its month's change, the valuation), then our thesis: its own cells a line each (the move since we bought or began watching, the position) and its row: the floor, its triggers with ids and reasons, a trade waiting as get_trades says it with its reason, the belief, the opinion, the KPIs and the conviction's reason whole, its Activity since the last look and the owner's last answer. The company, the bull and bear cases and 45 days of Activity are get_theses in full.",
    source: "lib/agent/theses-text.ts (thesesText); lib/agent/stock-table.ts (stockBlocks); lib/agent/row-for-model.ts (rowLines, depth row)",
  },
  stock_data: {
    title: "The stock's data",
    about: "When the run pulls it: its dated levels (swings, the base, gaps, the report day), financials, earnings history, the Street's view, insiders, peers, filings, headlines, our history with the stock, and the business's returns over its last five filed fiscal years (return on capital, gross margin, free cash flow against net income).",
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
    title: "Industries against the S&P",
    about: "Each industry fund in the GICS table, by its 3-month return against the S&P's, best to worst, under the market's heading after the market numbers. The sector funds are the market numbers' line; a stock's industry is on its own line.",
    source: "lib/agent/context/industries.ts (lib/market-data/funds-board.ts: the 06:30 chart snapshot of each fund)",
    group: "market_and_portfolio",
  },
  manager_writeup: {
    title: "The Portfolio Manager's last write-up",
    about: "The Portfolio Manager's newest write-up, with the day it was written: its ranking, what it did and its open questions. Older ones are get_writeups'.",
    source: "lib/agent/context/writeups.ts (newestWriteup, writeupForAgent; lib/agent/writeups.ts)",
  },
  look_back_writeup: {
    title: "The look back's last write-up",
    about: "The look back's newest write-up, with the day it was written: what to change, the week's findings and the stocks to act on. Older ones are get_writeups'.",
    source: "lib/agent/context/writeups.ts (newestWriteup, writeupForAgent; lib/agent/writeups.ts)",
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
    about: "The other analysts trading the same book (paper or live), a line each (what it is for, on or paused, its room, its sizes, its playbooks by name), which of them holds the stock, and the line of each playbook the ones that are on trade and this analyst doesn't: where a stock belongs when none of its own analyst's playbooks fits and one of another's does.",
    source: "lib/agent/context/other-analysts.ts (otherAnalystsText)",
  },
  reviewer_notes: {
    title: "The Market Reviewer's notes",
    about: "The Market Reviewer's notes of the last 5 days, a line each: the day, the stocks, the impact and effect, and the note's first sentence.",
    source: "lib/agent/market-reviewer/run.ts (reviewerNotes)",
  },
  reviewer_writeup: {
    title: "The Market Reviewer's last write-up",
    about: "The Market Reviewer's newest digest, whole, links included, with the day it was written: what it carries over and what it says changed since. Older ones are get_writeups'.",
    source: "lib/agent/context/writeups.ts (newestWriteup, writeupForAgent; lib/agent/writeups.ts)",
  },
};
