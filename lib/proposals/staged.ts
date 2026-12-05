/**
 * How a proposal is staged, and how a read finds one. Pure: imported by the
 * reads that build a stock's Activity and the agents' inputs.
 *
 * A proposal waits the owner's number of trading days (./card-life.ts) unless
 * the owner answers it, its analyst withdraws or replaces it (./one-card.ts),
 * or it can no longer be done. A trigger's carries the triggers it answers and
 * the fired line, priced when it fired (expert review 1.13). Before Dec 5 a
 * trigger's came down on a close that found its trigger false.
 */
import { cardEndsAt } from "./card-life";

/** A manual order is staged and sent in one click; if the send never finishes, its staged row lapses after this. Not a card's wait. */
export const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000;

/** An order that went through the approval seam: staged as a proposal (`proposedAt`), or, before 2026-12-01, a deadline or the triggers it stayed open for. */
export const PROPOSED = { OR: [{ proposedAt: { not: null } }, { expiresAt: { not: null } }, { triggerIds: { isEmpty: false } }] };

/** The same, on a row already read. */
export const wasProposed = (o: { proposedAt?: Date | null; expiresAt?: Date | null; triggerIds?: readonly string[] | null }): boolean =>
  o.proposedAt != null || o.expiresAt != null || (o.triggerIds?.length ?? 0) > 0;

/** A fired trigger's line, priced from the chart when it fired: "above the 20-day high", $256.73, at $267.83. */
export type FiredLine = {
  /** The condition in words, without numbers. */
  sentence: string;
  /** The price it fired at. */
  price: number | null;
  /** Each priced condition: one price (high = low), a band, or open above (high null). */
  lines: Array<{ low: number; high: number | null; fires: "below" | "above" | "within" }>;
};

/** The trade a trigger run woke for, on its stock: a sale (EXIT, TRIM) or a buy (ENTER, ADD), the triggers it answers, and its line. */
export interface FiredTrigger {
  ticker: string;
  side: "SELL" | "BUY";
  triggerIds: string[];
  line?: FiredLine | null;
}

const SIDE: Readonly<Record<string, FiredTrigger["side"]>> = { EXIT: "SELL", TRIM: "SELL", ENTER: "BUY", ADD: "BUY" };

/** What a trigger run's trade answers: the fired trigger and its co-fires on the same side; none on a review. */
export function firedTrigger(ticker: string, fired: { id: string; action: string }, coFired: ReadonlyArray<{ triggerId: string; action?: string }> = [], line?: FiredLine | null): FiredTrigger | undefined {
  const side = SIDE[fired.action];
  // A review or a buy folded into a sale's run is not what the sale answers (co-fire.ts).
  const same = coFired.filter((c) => c.action == null || SIDE[c.action] === side);
  return side ? { ticker, side, triggerIds: [fired.id, ...same.map((c) => c.triggerId)], ...(line ? { line } : {}) } : undefined;
}

/** The triggers a proposal on this stock and side answers, when the run was woken for that trade. */
export function answers(fired: FiredTrigger | undefined, ticker: string, side: FiredTrigger["side"]): string[] | undefined {
  return fired && fired.ticker === ticker && fired.side === side ? fired.triggerIds : undefined;
}

/** The fired line a proposal on this stock and side keeps, when the run was woken for that trade. */
export function answeredLine(fired: FiredTrigger | undefined, ticker: string, side: FiredTrigger["side"]): FiredLine | undefined {
  return answers(fired, ticker, side) ? (fired?.line ?? undefined) : undefined;
}

/** How a proposal is staged: it waits `waitDays` trading days (the owner's setting); a trigger's carries its triggers and fired line. */
export function staged(
  triggerIds: readonly string[] | undefined,
  placedAt: Date,
  opts: { waitDays: number; line?: FiredLine | null },
): { expiresAt: Date; proposedAt: Date; triggerIds?: string[]; firedLine?: FiredLine } {
  return {
    expiresAt: cardEndsAt(placedAt, opts.waitDays),
    proposedAt: placedAt,
    ...(triggerIds?.length ? { triggerIds: [...triggerIds] } : {}),
    ...(triggerIds?.length && opts.line ? { firedLine: opts.line } : {}),
  };
}

/** A stored fired line, read back from the Order's JSON; null when it isn't one. */
export function asFiredLine(v: unknown): FiredLine | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.sentence !== "string" || !Array.isArray(o.lines)) return null;
  const lines = o.lines.filter(
    (l): l is FiredLine["lines"][number] =>
      !!l && typeof l === "object" && typeof (l as { low?: unknown }).low === "number" && ["below", "above", "within"].includes(String((l as { fires?: unknown }).fires)),
  );
  return { sentence: o.sentence, price: typeof o.price === "number" ? o.price : null, lines };
}
