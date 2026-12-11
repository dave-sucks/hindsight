/**
 * capacity.ts — "this analyst is full", as an input (DAV-292, DAV-286).
 *
 * The position limit is enforced where it always was, in place_trade. What
 * was missing is anyone being TOLD. 2026-09-18: the Secular Compounder held
 * 4 of 4. ETN's buy fired at 09:45, the tactical run confirmed it by its
 * setup, called place_trade and was blocked — a whole run to learn one
 * number. ISRG's buy had fired into the same wall on 09-16 and 09-17, and
 * the only trace was a sentence inside an update's rationale. The same
 * analyst carried six more priced buy plans it could not buy.
 *
 * Pure: no DB, no clock of its own. Nothing here refuses anything.
 */

export interface AnalystCapacity {
  /**
   * Open positions PLUS buys awaiting approval — the same rows place_trade
   * counts (`status: { in: ["OPEN", "PENDING_APPROVAL"] }`). A queued buy has
   * committed its slot: counting only the open ones told the run there was
   * room for a name the tool would then refuse.
   */
  open: number;
  /** The analyst's position limit; null = none set. */
  max: number | null;
  /** The stocks it holds, for "which one would it replace". */
  held: string[];
  /** How many of `open` are buys still awaiting approval rather than held. */
  awaitingApproval?: number;
}

export function isFull(c: AnalystCapacity | null | undefined): boolean {
  return !!c && c.max != null && c.open >= c.max;
}

/** The slots against the limit, and what a full analyst means for a buy. */
function slotsWords(c: AnalystCapacity, max: number): string {
  return c.open >= max
    ? `${c.open} of ${max} — this analyst is FULL. place_trade will refuse any new buy until one closes.`
    : `${c.open} of ${max} — ${Math.max(0, max - c.open)} free.`;
}

/** A queued buy has taken its slot even though nothing is held yet: said, or the room reads as though a slot is free that place_trade will refuse. */
function waitingWords(c: AnalystCapacity): string {
  const queued = c.awaitingApproval ?? 0;
  return queued > 0 ? ` ${queued} buy${queued === 1 ? "" : "s"} waiting for the owner's approval ${queued === 1 ? "counts" : "count"} in that.` : "";
}

/** One line for the book section and the tactical kickoff. Null when no limit is set. */
export function capacityLine(c: AnalystCapacity | null | undefined): string | null {
  if (!c || c.max == null) return null;
  const held = c.held.length ? ` It holds ${c.held.map((t) => `$${t}`).join(", ")}.` : "";
  return `Positions: ${slotsWords(c, c.max)}${held}${waitingWords(c)}`;
}

/**
 * The room as the analyst's line says it (its Positions cell, lib/agent/analyst-brief.ts): the same words as
 * `capacityLine`, without the stocks, which the book lists (ER-150). Blank when it wasn't read.
 */
export function roomCell(c: AnalystCapacity | null | undefined): string {
  if (!c) return "";
  return c.max == null ? "No position limit." : `${slotsWords(c, c.max)}${waitingWords(c)}`;
}

export interface BuyBlockedByFull {
  /** Plain words for the row: the limit, when the buy fired, and the question. */
  text: string;
  firedAt: string | null;
}

/** How long a fired buy stays "wants in" on a full analyst. */
export const FIRED_BUY_WANTS_IN_DAYS = 7;

/**
 * A watched stock whose buy fired recently (or is live now) while its
 * analyst is full. That is a portfolio decision — is this better than what
 * we hold? — and it belongs on the row, not buried in a rationale.
 */
/** The newest fire of any of a stock's own buy triggers, ISO. A watch can carry more than one buy (a playbook writes two). */
export function lastBuyFire(triggers: ReadonlyArray<{ action?: string; lastFiredAt?: string | null }>): string | null {
  return triggers.reduce<string | null>((newest, t) => (t.action === "ENTER" && t.lastFiredAt && (!newest || t.lastFiredAt > newest) ? t.lastFiredAt : newest), null);
}

export function buyBlockedByFull(
  row: {
    ticker: string;
    status: string | null;
    /** The newest fire of any of the stock's own buy triggers, ISO (`lastBuyFire`). */
    enterLastFiredAt?: string | null;
    /** True when the buy condition is true on the live price right now. */
    enterLiveNow?: boolean;
  },
  capacity: AnalystCapacity | null | undefined,
  now: Date,
): BuyBlockedByFull | null {
  if (row.status !== "WATCHING" || !isFull(capacity)) return null;
  const fired = row.enterLastFiredAt ? new Date(row.enterLastFiredAt) : null;
  const recent = fired != null && (now.getTime() - fired.getTime()) / 86_400_000 <= FIRED_BUY_WANTS_IN_DAYS;
  if (!recent && !row.enterLiveNow) return null;
  const c = capacity!;
  const when = recent ? `fired ${fired!.toISOString().slice(0, 10)}` : "is live now";
  return {
    firedAt: recent ? fired!.toISOString() : null,
    text: `$${row.ticker}'s buy ${when} and this analyst is full (${c.open} of ${c.max}${c.held.length ? `: ${c.held.map((t) => `$${t}`).join(", ")}` : ""}).`,
  };
}
