/**
 * setup-scorecard.ts — keep score the way traders do: per setup, in units
 * of risk (TRADING_PLAYBOOK.md Part A "the four numbers", Part B step 9).
 * DAV-248.
 *
 * Pure. One row per setup × analyst × environment:
 *   trades, win rate, average R (gain ÷ the risk taken at entry), average
 *   hold, average give-back from the peak, and how often that setup's sell
 *   proposals were declined or left to expire.
 *
 * R needs the stop the trade opened with, which is not the stop it closed
 * with (stops rise). Position.initialStop carries it from 2026-09-11 on; older
 * trades read it off the INITIATE decision's text ("… stop $86.00)").
 * A trade with no readable entry stop counts in every column except R.
 */

import { NO_SETUP_FITS, playbookName } from "@/lib/agent/knowledge/setups";
import { soldPct } from "@/lib/trading/sale-result";

export interface ClosedTrade {
  /** The position's id and its analyst's, for the Performance page's rows. */
  id?: string;
  analystId?: string | null;
  /** The ticker, for naming a trade in a list. */
  symbol?: string;
  /** The shares the position held at its close (get_positions' sold row). */
  quantity?: number;
  /** The thesis the buy came from, for opening its sheet. */
  thesisId?: string | null;
  /** Realized dollars: what every sale of the position made, its trims included (lib/trading/sale-result.ts). */
  realizedPnl?: number | null;
  /** What its buys and adds paid (positionCosts). */
  cost?: number | null;
  /** WIN | LOSS | BREAKEVEN, judged at the close on the whole position (positionOutcome, lib/trading/sale-result.ts). */
  outcome?: string | null;
  /** "TARGET" | "STOP" | "TIME" | "MANUAL" | a thesis reason. */
  closeReason?: string | null;
  setupId: string | null;
  analyst: string;
  environment: string;
  direction: string;
  entry: number;
  initialStop: number | null;
  close: number;
  peak: number | null;
  openedAt: Date;
  closedAt: Date;
}

export interface SellProposalCount {
  setupId: string | null;
  analyst: string;
  environment: string;
  proposals: number;
  declined: number;
}

export interface SetupRow {
  setupId: string | null;
  setupName: string;
  analyst: string;
  environment: string;
  trades: number;
  wins: number;
  winRatePct: number;
  /** Average R over the trades with a readable entry stop; null if none. */
  avgR: number | null;
  rTrades: number;
  avgHoldDays: number;
  /** Peak gain minus close gain, percentage points; null if no peaks. */
  avgGiveBackPts: number | null;
  sellProposals: number;
  sellDeclined: number;
  /** Declined or expired ÷ proposed, %; null with no proposals. */
  declineRatePct: number | null;
}

/** The entry stop from an INITIATE decision's text: "… (target $95.00, stop $74.00)". */
export function parseStopFromDecision(reasoning: string | null | undefined): number | null {
  const m = reasoning?.match(/stop \$([0-9][0-9,]*(?:\.[0-9]+)?)/);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const isShort = (d: string) => d === "SHORT";

/** Gain in units of the risk taken. Null when the entry stop isn't on the losing side of entry. */
export function tradeR(t: Pick<ClosedTrade, "direction" | "entry" | "initialStop" | "close">): number | null {
  if (t.initialStop == null) return null;
  const risk = isShort(t.direction) ? t.initialStop - t.entry : t.entry - t.initialStop;
  if (!(risk > 0)) return null;
  const gain = isShort(t.direction) ? t.entry - t.close : t.close - t.entry;
  return gain / risk;
}

/** A closed trade's result, in % of all it bought (soldPct); null when its dollars weren't kept. */
export const gainPct = (t: ClosedTrade) => soldPct({ realizedPnl: t.realizedPnl ?? null, avgCost: t.entry, quantity: t.quantity ?? null }, t.cost);

/** Peak gain minus close gain, in percentage points of entry. */
export function giveBackPts(t: Pick<ClosedTrade, "direction" | "entry" | "peak" | "close">): number | null {
  if (t.peak == null || !(t.entry > 0)) return null;
  const pct = (p: number) => ((isShort(t.direction) ? t.entry - p : p - t.entry) / t.entry) * 100;
  return Math.max(0, pct(t.peak) - pct(t.close));
}

const keyOf = (x: { setupId: string | null; analyst: string; environment: string }) =>
  [x.setupId ?? "", x.analyst, x.environment].join("|");

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** A trade's playbook by its name, "none" for a trade with none (the one writer, `playbookName`). */
export function setupName(setupId: string | null): string {
  return playbookName(setupId);
}

const REASONS: Record<string, string> = { STOP: "Stop", TARGET: "Target", MANUAL: "Manual", TIME: "Time", PROMOTED: "Promoted" };
/** How a trade ended, from its close reason: the one name every reader of a closed trade gives it. */
export const reasonName = (r: string | null | undefined) =>
  !r ? "Unknown" : REASONS[r] ?? r.charAt(0) + r.slice(1).toLowerCase().replace(/_/g, " ");

export function buildScorecard(trades: ClosedTrade[], sells: SellProposalCount[] = []): SetupRow[] {
  const groups = new Map<string, ClosedTrade[]>();
  for (const t of trades) groups.set(keyOf(t), [...(groups.get(keyOf(t)) ?? []), t]);
  const sellBy = new Map<string, { proposals: number; declined: number }>();
  for (const s of sells) {
    const k = keyOf(s);
    const cur = sellBy.get(k) ?? { proposals: 0, declined: 0 };
    sellBy.set(k, { proposals: cur.proposals + s.proposals, declined: cur.declined + s.declined });
  }
  // A setup can have sell proposals (open positions) and no closed trade yet.
  for (const k of sellBy.keys()) if (!groups.has(k)) groups.set(k, []);

  const rows: SetupRow[] = [];
  for (const [k, ts] of groups) {
    const [setupId, analyst, environment] = k.split("|");
    const rs = ts.map(tradeR).filter((r): r is number => r != null);
    const gbs = ts.map(giveBackPts).filter((g): g is number => g != null);
    const wins = ts.filter((t) => t.outcome === "WIN").length;
    const sell = sellBy.get(k) ?? { proposals: 0, declined: 0 };
    rows.push({
      setupId: setupId || null,
      setupName: setupName(setupId || null),
      analyst,
      environment,
      trades: ts.length,
      wins,
      winRatePct: ts.length ? Math.round((wins / ts.length) * 100) : 0,
      avgR: rs.length ? Math.round(mean(rs)! * 100) / 100 : null,
      rTrades: rs.length,
      avgHoldDays: ts.length
        ? Math.round(mean(ts.map((t) => (t.closedAt.getTime() - t.openedAt.getTime()) / 86_400_000))!)
        : 0,
      avgGiveBackPts: gbs.length ? Math.round(mean(gbs)! * 10) / 10 : null,
      sellProposals: sell.proposals,
      sellDeclined: sell.declined,
      declineRatePct: sell.proposals ? Math.round((sell.declined / sell.proposals) * 100) : null,
    });
  }
  return rows.sort((a, b) => b.trades - a.trades || a.setupName.localeCompare(b.setupName));
}

/**
 * The analyst's record on each playbook, a line each, as the playbook it
 * chooses from ends with it (lib/agent/context/playbooks.ts): "Our record: 3
 * closed, none won, on average -0.7 times the risk and 8 days held." Trades
 * with no playbook named, from before playbooks had names, say nothing about
 * any of them and are left out (expert review 2.5-3).
 */
export function recordByPlaybook(trades: ClosedTrade[]): Record<string, string> {
  const bySetup = new Map<string, ClosedTrade[]>();
  for (const t of trades) if (t.setupId && t.setupId !== NO_SETUP_FITS) bySetup.set(t.setupId, [...(bySetup.get(t.setupId) ?? []), t]);
  const out: Record<string, string> = {};
  for (const [id, ts] of bySetup) {
    const row = buildScorecard(ts.map((t) => ({ ...t, analyst: "", environment: "" })))[0];
    out[id] = recordLine(row);
  }
  return out;
}

/** One playbook's record in words. */
export function recordLine(row: Pick<SetupRow, "trades" | "wins" | "avgR" | "avgHoldDays">): string {
  const won = row.wins === 0 ? "none won" : `${row.wins} won`;
  const r = row.avgR != null ? `${row.avgR >= 0 ? "+" : "-"}${Math.abs(row.avgR).toFixed(1)} times the risk and ` : "";
  return `Our record: ${row.trades} closed, ${won}, on average ${r}${row.avgHoldDays} day${row.avgHoldDays === 1 ? "" : "s"} held.`;
}

/** The line a playbook with no closed trade of this analyst's ends with. */
export const NO_RECORD_LINE = "Our record: no closed trades yet.";
