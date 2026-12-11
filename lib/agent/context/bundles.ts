/**
 * What a run is about, and the context that comes with it (client-safe: the
 * Agents page names each agent's subject and what it leaves out).
 *
 * Every run has one subject: the account, an analyst, a thesis, or the
 * owner's chat. The subject brings its bundle: the facts read for it, one
 * loader each (./index.ts). An agent's record names its subject and lists
 * the facts it reads, in its order; it may leave any of the bundle out, and
 * may read nothing outside it.
 */
import type { ContextId } from "@/lib/agent/engine/types";

export type SubjectKind = "thesis" | "analyst" | "account" | "chat";

/** The book a run is in: the account and whether it is paper or live. */
export interface InBook {
  userId: string;
  accountId: string;
  environment: "PAPER" | "LIVE";
}

/** What the run is about. */
export type Subject =
  | (InBook & { kind: "account" })
  | (InBook & { kind: "analyst"; analystId: string })
  /** A stock one analyst covers: its thesis, or none yet when the Writer writes a stock for the first time. */
  | (InBook & { kind: "thesis"; analystId: string; ticker: string; thesisId: string | null })
  /** The owner's chat: pinned to one analyst, or at the portfolio level. */
  | (InBook & { kind: "chat"; analystId: string | null });

export type SubjectOf<K extends SubjectKind> = Extract<Subject, { kind: K }>;

/** Each subject's bundle: every fact read for it, in no order (each record gives its own). */
export const BUNDLES: Record<SubjectKind, readonly ContextId[]> = {
  /**
   * A thesis: the row, the stock's data (its returns a section of it), the
   * analyst, the stock's playbook, its situations, the market numbers and the
   * portfolio (the trigger run's cash and industries before a buy or an add);
   * and the analyst's playbooks, with its record on each, which the Writer
   * and the Holding refresh pick the stock's from, and After the buy files a holding by, each in its one text; and the other analysts in the book,
   * which the Holding refresh names when a stock we hold belongs with one.
   */
  thesis: ["the_stock", "the_stock_row", "stock_data", "the_analyst", "analyst_room", "the_playbook", "playbooks", "situations", "market_numbers", "portfolio", "the_trade", "other_analysts"],
  /** An analyst: the analyst, its playbooks, its stocks (at a row's depth, or a line's), the market and the portfolio, what came out on its stocks this week, and the other analysts in the book, which its morning run names when a stock belongs with one. */
  analyst: ["the_analyst", "analyst_room", "playbooks", "the_book", "the_book_lines", "market_numbers", "market_digest", "portfolio", "portfolio_digest", "this_week", "other_analysts"],
  /** The account: each analyst's room, the market, the portfolio, our stocks, what each case rests on, what came out on them this week and their headlines since the last close, the industries leading the market, what the account agents (the Portfolio Manager, the look back) and the Market Reviewer wrote last (the Portfolio Manager's also on its own, only on the day it was written), and the discovery agents' picks with their grades. */
  account: ["the_analyst", "market_numbers", "market_digest", "portfolio", "portfolio_digest", "the_book", "waiting_trades", "this_week", "headlines", "industries", "account_writeups", "manager_writeup_today", "reviewer_last", "discovery_picks"],
  /** The chat: the market and the portfolio; pinned, the analyst and its stocks; at the portfolio level, the analysts a line each and the account's stock table. */
  chat: ["the_analyst", "market_numbers", "market_digest", "portfolio", "portfolio_digest", "the_book"],
};

export const SUBJECT_NAMES: Record<SubjectKind, string> = {
  thesis: "a thesis",
  analyst: "an analyst",
  account: "the account",
  chat: "the chat",
};
