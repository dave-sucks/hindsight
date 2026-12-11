/**
 * trade-results.ts — what the closed book actually did, as plain rows
 * (DAV-295). Pure: the arithmetic lives here so the chat tool and its tests
 * read the same numbers the /performance page does.
 *
 * Realized trade P&L only. It is NOT the account's return: a deposit raises
 * equity without being a gain, and account-level return is measured against
 * net contributed capital in lib/portfolio/contributions.ts. Quoting the sum
 * of closed trades as "how the account did" is the 2026-06-07 bug in a new
 * costume, so this module never claims to.
 */

import { buildScorecard, giveBackPts, reasonName, setupName, tradeR, type ClosedTrade } from "./setup-scorecard";
import { moveBetween, type DayBar } from "@/lib/discovery/pick-grades";

export interface TradeLine {
  symbol: string;
  analyst: string;
  setup: string;
  direction: string;
  entry: number;
  close: number;
  gainPct: number;
  /** Gain in units of the risk taken at the buy; null when the entry stop is unknown. */
  r: number | null;
  daysHeld: number;
  realizedPnl: number | null;
  closeReason: string | null;
  openedAt: Date;
  closedAt: Date;
  /** The S&P (SPY) over the same days, a fraction: from the last close the buy knew to the last close the sale knew; null without the S&P's closes. */
  spMove: number | null;
}

export interface TradeResults {
  trades: number;
  wins: number;
  winRatePct: number;
  avgR: number | null;
  rTrades: number;
  avgHoldDays: number;
  /** Realized dollars across the window, where Alpaca recorded them. */
  realizedPnl: number | null;
  /** How many trades carried a realized figure — the sum means nothing without it. */
  realizedTrades: number;
  /**
   * Trades that were trimmed before the final close. `Position.realizedPnl`
   * records only the closing leg, so the dollars above understate those by
   * whatever the trims banked. Named rather than silently dropped.
   */
  trimmedTrades: number;
  /** Each group's `spAvg`: the S&P over each trade's own days, averaged (a fraction); null without the S&P's closes. */
  bySetup: Array<{ setup: string; trades: number; winRatePct: number; avgR: number | null; avgHoldDays: number; avgGiveBackPts: number | null; spAvg?: number | null }>;
  byAnalyst: Array<{ analyst: string; trades: number; winRatePct: number; avgR: number | null; avgGiveBackPts?: number | null; spAvg?: number | null }>;
  recent: TradeLine[];
}

const gainPct = (t: ClosedTrade) =>
  t.direction === "SHORT" ? ((t.entry - t.close) / t.entry) * 100 : ((t.close - t.entry) / t.entry) * 100;

// R is computed in exactly one place — lib/performance/setup-scorecard's
// tradeR, the same function the /performance page and the scorecard use. A
// second implementation here meant the headline and the per-setup line could
// disagree inside one answer (QB review, 2026-09-19).
const rOf = (t: ClosedTrade): number | null => {
  const r = tradeR(t);
  return r == null ? null : Math.round(r * 10) / 10;
};

const days = (t: ClosedTrade) =>
  Math.max(0, Math.round((t.closedAt.getTime() - t.openedAt.getTime()) / 86_400_000));

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** A closed trade's line; with SPY's stored closes (`DailyPrice`), the S&P over its days. */
export function toTradeLine(t: ClosedTrade, spy?: readonly DayBar[]): TradeLine {
  return {
    symbol: t.symbol ?? "?",
    analyst: t.analyst,
    setup: setupName(t.setupId),
    direction: t.direction,
    entry: t.entry,
    close: t.close,
    gainPct: Math.round(gainPct(t) * 10) / 10,
    r: rOf(t),
    daysHeld: days(t),
    realizedPnl: t.realizedPnl ?? null,
    closeReason: t.closeReason ?? null,
    openedAt: t.openedAt,
    closedAt: t.closedAt,
    spMove: spy ? moveBetween(spy, t.openedAt, t.closedAt) : null,
  };
}

export function buildTradeResults(trades: ClosedTrade[], recentLimit = 10, spy?: readonly DayBar[]): TradeResults {
  const wins = trades.filter((t) => gainPct(t) > 0).length;
  const rs = trades.map(rOf).filter((r): r is number => r != null);
  const withPnl = trades.filter((t) => t.realizedPnl != null);
  const byAnalyst = new Map<string, ClosedTrade[]>();
  for (const t of trades) byAnalyst.set(t.analyst, [...(byAnalyst.get(t.analyst) ?? []), t]);
  const bySetupName = new Map<string, ClosedTrade[]>();
  for (const t of trades) bySetupName.set(setupName(t.setupId), [...(bySetupName.get(setupName(t.setupId)) ?? []), t]);
  /** The S&P over each trade's own days, averaged; null without the S&P's closes. */
  const spAvgOf = (ts: readonly ClosedTrade[]): number | null => {
    const xs = spy?.length ? ts.map((t) => moveBetween(spy, t.openedAt, t.closedAt)).filter((x): x is number => x != null) : [];
    return xs.length ? (mean(xs) as number) : null;
  };

  return {
    trades: trades.length,
    wins,
    winRatePct: trades.length ? Math.round((wins / trades.length) * 100) : 0,
    avgR: rs.length ? Math.round((mean(rs) as number) * 10) / 10 : null,
    rTrades: rs.length,
    avgHoldDays: trades.length ? Math.round(mean(trades.map(days)) as number) : 0,
    realizedPnl: withPnl.length ? Math.round(withPnl.reduce((a, t) => a + (t.realizedPnl as number), 0) * 100) / 100 : null,
    realizedTrades: withPnl.length,
    trimmedTrades: trades.filter((t) => t.trimmed).length,
    // The same builder the /performance page uses, so the chat and the page
    // can never disagree about a win rate.
    bySetup: buildScorecard(trades.map((t) => ({ ...t, analyst: "", environment: "" })))
      .map((r) => ({ setup: r.setupName, trades: r.trades, winRatePct: r.winRatePct, avgR: r.avgR, avgHoldDays: r.avgHoldDays, avgGiveBackPts: r.avgGiveBackPts, spAvg: spAvgOf(bySetupName.get(r.setupName) ?? []) }))
      .sort((a, b) => b.trades - a.trades),
    byAnalyst: [...byAnalyst.entries()]
      .map(([analyst, ts]) => {
        const w = ts.filter((t) => gainPct(t) > 0).length;
        const r = ts.map(rOf).filter((x): x is number => x != null);
        const gbs = ts.map(giveBackPts).filter((g): g is number => g != null);
        return {
          analyst,
          trades: ts.length,
          winRatePct: Math.round((w / ts.length) * 100),
          avgR: r.length ? Math.round((mean(r) as number) * 10) / 10 : null,
          avgGiveBackPts: gbs.length ? Math.round((mean(gbs) as number) * 10) / 10 : null,
          spAvg: spAvgOf(ts),
        };
      })
      .sort((a, b) => b.trades - a.trades),
    recent: [...trades]
      .sort((a, b) => b.closedAt.getTime() - a.closedAt.getTime())
      .slice(0, recentLimit)
      .map((t) => toTradeLine(t, spy)),
  };
}

/** The headline, in one sentence. `book` is PAPER or LIVE — never left unsaid. */
export function resultsHeadline(r: TradeResults, windowLabel: string, book?: string | null): string {
  const scope = book ? ` on the ${book.toLowerCase()} book` : "";
  if (r.trades === 0) return `No closed trades ${windowLabel}${scope}.`;
  const parts = [
    `${r.trades} closed trade${r.trades === 1 ? "" : "s"} ${windowLabel}${scope}`,
    `${r.winRatePct}% win (${r.wins} of ${r.trades})`,
  ];
  if (r.avgR != null) parts.push(`${r.avgR >= 0 ? "+" : ""}${r.avgR}R average over the ${r.rTrades} with a readable entry stop`);
  parts.push(`${r.avgHoldDays} days held on average`);
  if (r.realizedPnl != null) {
    parts.push(
      `${r.realizedPnl >= 0 ? "+" : "−"}$${Math.abs(r.realizedPnl).toLocaleString(undefined, { maximumFractionDigits: 2 })} realized on the ${r.realizedTrades} the broker priced`,
    );
  }
  const caveat =
    r.trimmedTrades > 0
      ? ` The dollars are the closing leg only: ${r.trimmedTrades} of these ${r.trimmedTrades === 1 ? "was" : "were"} trimmed first, and what those trims banked is not counted.`
      : "";
  return `${parts.join(" · ")}. Realized trade P&L, not the account's return.${caveat}`;
}

const day = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
const pctWords = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}%`;

/** A table cell: its text, and its tone when it is a gain or a loss. */
export type Cell = string | { text: string; tone?: "pos" | "neg" };
const cellText = (c: Cell) => (typeof c === "string" ? c : c.text);
const toned = (n: number | null | undefined, text: string): Cell => (n == null || n === 0 ? text : { text, tone: n > 0 ? "pos" : "neg" });

/** One column of a table the page draws and the model reads as lines: its label, its cell, and how the line says the cell (null leaves it out). */
export interface Column<T> {
  label: string;
  cell: (x: T) => Cell;
  said?: (text: string) => string | null;
}

/** A table's line for one row, joined from its cells: the same words the page draws, in the columns' order. */
export function lineOf<T>(columns: readonly Column<T>[], x: T, lead?: string): string {
  const said = columns.map((c) => {
    const text = cellText(c.cell(x));
    return c.said ? c.said(text) : text;
  });
  return [...(lead ? [lead] : []), ...said.filter((t): t is string => t != null && t !== "")].join(" · ");
}

/** What a closed trade's row is written from. */
export type ClosedTradeFacts = Pick<TradeLine, "symbol" | "direction" | "entry" | "close" | "gainPct" | "r" | "daysHeld" | "setup" | "closeReason" | "realizedPnl" | "closedAt"> & { spMove?: number | null };

const usd = (n: number) => `$${n.toFixed(2)}`;
const signedUsd = (n: number) => `${n >= 0 ? "+" : "−"}$${Math.abs(n).toFixed(2)}`;
const rWords = (r: number | null) => (r == null ? "—" : `${r >= 0 ? "+" : ""}${r}R`);
const dash = (x: string) => (x === "—" ? null : x);

/**
 * A closed trade, the one writer of one (ER-150): the page's row in the run page's one table, and the model's line
 * joined from the same cells. The numbers before the names.
 */
export const CLOSED_TRADE_COLUMNS: readonly Column<ClosedTradeFacts>[] = [
  { label: "Result", cell: (t) => `${t.gainPct >= 0 ? "Win" : "Loss"}${String(t.direction).toUpperCase() === "SHORT" ? " (short)" : ""}` },
  { label: "Gain", cell: (t) => toned(t.gainPct, pctWords(t.gainPct)) },
  { label: "R", cell: (t) => toned(t.r, rWords(t.r)), said: dash },
  { label: "Entry", cell: (t) => usd(t.entry), said: (x) => `entry ${x}` },
  { label: "Exit", cell: (t) => usd(t.close), said: (x) => `exit ${x}` },
  { label: "Days held", cell: (t) => `${t.daysHeld}d`, said: (x) => `held ${x}` },
  { label: "Made or lost", cell: (t) => (t.realizedPnl != null ? toned(t.realizedPnl, signedUsd(t.realizedPnl)) : "—"), said: dash },
  { label: "S&P same days", cell: (t) => (t.spMove != null ? toned(t.spMove, pctWords(t.spMove * 100)) : "not priced"), said: (x) => `S&P ${x} over the same days` },
  { label: "Closed", cell: (t) => `${day(t.closedAt)}${t.closeReason ? ` (${reasonName(t.closeReason).toLowerCase()})` : ""}`, said: (x) => `closed ${x}` },
  { label: "Playbook", cell: (t) => t.setup, said: (x) => `playbook ${x}` },
];

/** One closed trade as the model reads it: its ticker, then its row's cells in words. */
export const closedTradeLine = (t: ClosedTradeFacts): string => lineOf(CLOSED_TRADE_COLUMNS, t, t.symbol);
