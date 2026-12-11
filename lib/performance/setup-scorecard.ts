/**
 * Keeping score the way traders do, in units of risk: a closed trade's R (gain ÷ the risk taken at entry), its gain
 * and give-back from the peak, and each playbook's record line. Pure.
 *
 * R needs the stop the trade opened with, which is not the stop it closed
 * with (stops rise). Position.initialStop carries it from 2026-09-11 on; older
 * trades read it off the INITIATE decision's text ("… stop $86.00)").
 * A trade with no readable entry stop has no R and counts everywhere else.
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

/** One playbook's record over its closed trades. */
interface PlaybookRecord {
  trades: number;
  wins: number;
  /** Average R over the trades with a readable entry stop; null if none. */
  avgR: number | null;
  avgHoldDays: number;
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

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** A trade's playbook by its name, "none" for a trade with none (the one writer, `playbookName`). */
export function setupName(setupId: string | null): string {
  return playbookName(setupId);
}

const REASONS: Record<string, string> = { STOP: "Stop", TARGET: "Target", MANUAL: "Manual", TIME: "Time", PROMOTED: "Promoted" };
/** How a trade ended, from its close reason: the one name every reader of a closed trade gives it. */
export const reasonName = (r: string | null | undefined) =>
  !r ? "Unknown" : REASONS[r] ?? r.charAt(0) + r.slice(1).toLowerCase().replace(/_/g, " ");

function recordOf(ts: ClosedTrade[]): PlaybookRecord {
  const rs = ts.map(tradeR).filter((r): r is number => r != null);
  return {
    trades: ts.length,
    wins: ts.filter((t) => t.outcome === "WIN").length,
    avgR: rs.length ? Math.round(mean(rs)! * 100) / 100 : null,
    avgHoldDays: Math.round(mean(ts.map((t) => (t.closedAt.getTime() - t.openedAt.getTime()) / 86_400_000)) ?? 0),
  };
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
  for (const [id, ts] of bySetup) out[id] = recordLine(recordOf(ts));
  return out;
}

/** One playbook's record in words. */
export function recordLine(row: PlaybookRecord): string {
  const won = row.wins === 0 ? "none won" : `${row.wins} won`;
  const r = row.avgR != null ? `${row.avgR >= 0 ? "+" : "-"}${Math.abs(row.avgR).toFixed(1)} times the risk and ` : "";
  return `Our record: ${row.trades} closed, ${won}, on average ${r}${row.avgHoldDays} day${row.avgHoldDays === 1 ? "" : "s"} held.`;
}

/** The line a playbook with no closed trade of this analyst's ends with. */
export const NO_RECORD_LINE = "Our record: no closed trades yet.";
