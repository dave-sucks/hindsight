/**
 * A holding's sale history: the first sale proposed on it since its last buy or
 * add filled, and how many since (expert reviews 2.4-5, 2.5-8). A waiting
 * trade's line says it (`historiesOf`, lib/agent/proposal-facts-load.ts;
 * `proposalLine`, lib/agent/proposal-line.ts), the one writer of a trade
 * (ER-150); the words it had here are gone.
 */

type PositionOrder = { side: string; intent: string | null; status: string; createdAt: Date; filledAt: Date | null; proposedAt: Date | null };

/** The statuses only a proposal reaches. */
const PROPOSAL_ENDS = ["AWAITING_APPROVAL", "REJECTED", "EXPIRED", "WITHDRAWN"];

/**
 * The first sale proposed on a holding since its last buy or add filled, and
 * how many were proposed since, from the position's orders, oldest first. A
 * sale proposed is one that waited for the owner (proposedAt, or a status
 * only a proposal reaches). Null when none was.
 */
export function firstSaleOf<O extends PositionOrder>(orders: readonly O[], openedAt: Date): { first: O; count: number } | null {
  const lastBuy = orders.filter((o) => o.status === "FILLED" && (o.intent === "OPEN" || o.intent === "ADD" || (o.intent == null && o.side === "BUY"))).at(-1);
  const since = lastBuy?.filledAt ?? lastBuy?.createdAt ?? openedAt;
  const sales = orders.filter((o) => o.side === "SELL" && o.createdAt >= since && (o.proposedAt != null || PROPOSAL_ENDS.includes(o.status)));
  return sales.length ? { first: sales[0], count: sales.length } : null;
}
