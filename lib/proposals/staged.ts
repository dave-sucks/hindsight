/**
 * How a proposal is staged, and how a read finds one. Pure: imported by the
 * reads that build a stock's Activity and the agents' inputs.
 *
 * A proposal has no deadline (2026-12-01): it waits until the owner answers
 * it, its analyst withdraws or replaces it (./one-card.ts), it can no longer
 * be done, or, for one a trigger's fire made, a close finds that trigger
 * false (./trigger-proposals.ts). A trigger's carries the triggers it
 * answers. Before, a proposal nothing fired lapsed after 24 hours.
 */

/** A manual order is staged and sent in one click; if the send never finishes, its staged row lapses after this. */
export const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000;

/** An order that went through the approval seam: staged as a proposal (`proposedAt`), or, before 2026-12-01, a deadline or the triggers it stayed open for. */
export const PROPOSED = { OR: [{ proposedAt: { not: null } }, { expiresAt: { not: null } }, { triggerIds: { isEmpty: false } }] };

/** The same, on a row already read. */
export const wasProposed = (o: { proposedAt?: Date | null; expiresAt?: Date | null; triggerIds?: readonly string[] | null }): boolean =>
  o.proposedAt != null || o.expiresAt != null || (o.triggerIds?.length ?? 0) > 0;

/** The trade a trigger run woke for, on its stock: a sale (EXIT, TRIM) or a buy (ENTER, ADD), and the triggers it answers. */
export interface FiredTrigger {
  ticker: string;
  side: "SELL" | "BUY";
  triggerIds: string[];
}

const SIDE: Readonly<Record<string, FiredTrigger["side"]>> = { EXIT: "SELL", TRIM: "SELL", ENTER: "BUY", ADD: "BUY" };

/** What a trigger run's trade answers: the fired trigger and its co-fires on the same side; none on a review. */
export function firedTrigger(ticker: string, fired: { id: string; action: string }, coFired: ReadonlyArray<{ triggerId: string; action?: string }> = []): FiredTrigger | undefined {
  const side = SIDE[fired.action];
  // A review or a buy folded into a sale's run is not what the sale answers (co-fire.ts).
  const same = coFired.filter((c) => c.action == null || SIDE[c.action] === side);
  return side ? { ticker, side, triggerIds: [fired.id, ...same.map((c) => c.triggerId)] } : undefined;
}

/** The triggers a proposal on this stock and side answers, when the run was woken for that trade. */
export function answers(fired: FiredTrigger | undefined, ticker: string, side: FiredTrigger["side"]): string[] | undefined {
  return fired && fired.ticker === ticker && fired.side === side ? fired.triggerIds : undefined;
}

/** How a proposal is staged: no deadline, and a trigger's carries the triggers it answers. */
export function staged(triggerIds: readonly string[] | undefined, placedAt: Date): { expiresAt: null; proposedAt: Date; triggerIds?: string[] } {
  return { expiresAt: null, proposedAt: placedAt, ...(triggerIds?.length ? { triggerIds: [...triggerIds] } : {}) };
}
