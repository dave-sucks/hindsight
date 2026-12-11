/**
 * What the sold positions did, and its headline (get_positions). Pure. Realized trade P&L only, never the
 * account's return: that is net of deposits (lib/portfolio/contributions.ts).
 */

import { tradeR, type ClosedTrade } from "./setup-scorecard";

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
}

// R comes from setup-scorecard's tradeR, as on the /performance page, so the two never disagree.
const rOf = (t: ClosedTrade): number | null => {
  const r = tradeR(t);
  return r == null ? null : Math.round(r * 10) / 10;
};

const days = (t: ClosedTrade) =>
  Math.max(0, Math.round((t.closedAt.getTime() - t.openedAt.getTime()) / 86_400_000));

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function buildTradeResults(trades: ClosedTrade[]): TradeResults {
  const wins = trades.filter((t) => t.outcome === "WIN").length;
  const rs = trades.map(rOf).filter((r): r is number => r != null);
  const withPnl = trades.filter((t) => t.realizedPnl != null);
  return {
    trades: trades.length,
    wins,
    winRatePct: trades.length ? Math.round((wins / trades.length) * 100) : 0,
    avgR: rs.length ? Math.round((mean(rs) as number) * 10) / 10 : null,
    rTrades: rs.length,
    avgHoldDays: trades.length ? Math.round(mean(trades.map(days)) as number) : 0,
    realizedPnl: withPnl.length ? Math.round(withPnl.reduce((a, t) => a + (t.realizedPnl as number), 0) * 100) / 100 : null,
    realizedTrades: withPnl.length,
  };
}

/** The sold positions' headline, in one sentence (get_positions). `book` is PAPER or LIVE — never left unsaid. */
export function resultsHeadline(r: TradeResults, windowLabel: string, book?: string | null): string {
  const scope = book ? ` on the ${book.toLowerCase()} book` : "";
  if (r.trades === 0) return `No positions sold ${windowLabel}${scope}.`;
  const parts = [
    `${r.trades} position${r.trades === 1 ? "" : "s"} sold ${windowLabel}${scope}`,
    `${r.winRatePct}% win (${r.wins} of ${r.trades})`,
  ];
  if (r.avgR != null) parts.push(`${r.avgR >= 0 ? "+" : ""}${r.avgR}R average over the ${r.rTrades} with a readable entry stop`);
  parts.push(`${r.avgHoldDays} days held on average`);
  if (r.realizedPnl != null) {
    parts.push(
      `${r.realizedPnl >= 0 ? "+" : "−"}$${Math.abs(r.realizedPnl).toLocaleString(undefined, { maximumFractionDigits: 2 })} realized on the ${r.realizedTrades} the broker priced`,
    );
  }
  return `${parts.join(" · ")}. What the positions made, not the account's return.`;
}

/** A table cell: its text, and its tone when it is a gain or a loss. */
export type Cell = string | { text: string; tone?: "pos" | "neg" };
const cellText = (c: Cell) => (typeof c === "string" ? c : c.text);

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
