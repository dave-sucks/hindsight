/**
 * Keeping score the way traders do, in units of risk: a closed trade's R (gain ÷ the risk taken at entry), its gain
 * and give-back from the peak. Pure.
 *
 * R needs the stop the trade opened with, which is not the stop it closed
 * with (stops rise). Position.initialStop carries it from 2026-09-11 on; older
 * trades read it off the INITIATE decision's text ("… stop $86.00)").
 * A trade with no readable entry stop has no R and counts everywhere else.
 */

import { playbookName } from "@/lib/agent/knowledge/setups";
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


/** A trade's playbook by its name, "none" for a trade with none (the one writer, `playbookName`). */
export function setupName(setupId: string | null): string {
  return playbookName(setupId);
}

const REASONS: Record<string, string> = { STOP: "Stop", TARGET: "Target", MANUAL: "Manual", TIME: "Time", PROMOTED: "Promoted" };
/** How a trade ended, from its close reason: the one name every reader of a closed trade gives it. */
export const reasonName = (r: string | null | undefined) =>
  !r ? "Unknown" : REASONS[r] ?? r.charAt(0) + r.slice(1).toLowerCase().replace(/_/g, " ");
