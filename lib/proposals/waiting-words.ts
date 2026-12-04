/**
 * A trade waiting for the owner, in the one set of words every reader gets:
 * the stock's own row (get_theses, lib/agent/row-for-model.ts) and the
 * account snapshot (lib/portfolio/snapshot.ts). What it is, when and at what
 * price it was proposed, the move since and what that move is on these
 * shares; a sale also when and at what price the first sale on the holding
 * was proposed, and the move since then (expert reviews 2.4-5, 2.5-8).
 * Pure: the first sale is found by `firstSaleOf` from the position's orders.
 */

const ET = { timeZone: "America/New_York" } as const;
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(1)}%`;
/** `Nov 13 09:50 ET`. */
const etDayTime = (d: Date) => `${d.toLocaleDateString("en-US", { ...ET, month: "short", day: "numeric" })} ${d.toLocaleTimeString("en-GB", { ...ET, hour: "2-digit", minute: "2-digit", hour12: false })} ET`;
const shortDate = (d: Date) => d.toLocaleDateString("en-US", { ...ET, month: "short", day: "numeric" });

/** The first sale proposed on a holding since its last buy or add filled. */
export interface FirstSale {
  at: Date;
  price: number | null;
  /** Sales proposed on the holding since then, this one and the first included. */
  count: number;
}

export interface WaitingTrade {
  /** "move": a move to another analyst (lib/proposals/move.ts), which has no price. */
  verb: "buy" | "add" | "sell" | "trim" | "move";
  /** On a move: the analyst it goes to. */
  to?: string | null;
  qty: number | null;
  placed: Date | null;
  /** The price it was proposed at. */
  then: number | null;
  /** The price now. */
  now: number | null;
  /** On a sale: the first sale proposed on the holding, when it came before this one. */
  first?: FirstSale | null;
}

/** "-7.8% since, $417 less on these shares". */
export function sinceWords(then: number, now: number, qty: number | null): string {
  const move = `${pct(((now - then) / then) * 100)} since`;
  if (qty == null) return move;
  const dollars = (now - then) * qty;
  return `${move}, ${money0(Math.abs(dollars))} ${dollars < 0 ? "less" : "more"} on these shares`;
}

/** "sell 33 sh, placed Nov 13 09:50 ET at $162.19: -7.8% since, $417 less on these shares; first proposed Sep 14 at $209.64, 30 sales proposed since: -28.7% since, $1,983 less on these shares". */
export function waitingTradeWords(w: WaitingTrade): string {
  if (w.verb === "move") return `move ${w.qty ?? "?"} sh to ${w.to ?? "another analyst"}${w.placed ? `, placed ${etDayTime(w.placed)}` : ""}`;
  let line = `${w.verb} ${w.qty ?? "?"} sh`;
  if (w.placed) line += `, placed ${etDayTime(w.placed)}${w.then != null ? ` at ${money(w.then)}` : ""}`;
  if (w.then != null && w.now != null && w.then > 0) line += `: ${sinceWords(w.then, w.now, w.qty)}`;
  const f = w.first;
  const sale = w.verb === "sell" || w.verb === "trim";
  if (!sale || !f || !w.placed || f.at.getTime() >= w.placed.getTime()) return line;
  const since = f.price != null && w.now != null && f.price > 0 ? `: ${sinceWords(f.price, w.now, w.qty)}` : "";
  return `${line}; first proposed ${shortDate(f.at)}${f.price != null ? ` at ${money(f.price)}` : ""}, ${f.count} sales proposed since${since}`;
}

/** The verb of a waiting order. */
export const waitingVerb = (side: string | null | undefined, intent: string | null | undefined): WaitingTrade["verb"] =>
  intent === "MOVE" ? "move" : side === "SELL" ? (intent === "PARTIAL_CLOSE" ? "trim" : "sell") : intent === "ADD" ? "add" : "buy";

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
