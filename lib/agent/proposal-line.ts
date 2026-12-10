/**
 * A proposal (an `Order`) as `list_proposals` gives it to the model: one line
 * each (docs/plans/TOOLS.md §2). Pure, so the live tool and the replay of a
 * case (lib/agent/yardstick/frozen-reads.ts) write the same line from the same
 * facts.
 *
 * The line: ticker, side, shares, analyst; the date and price proposed (the
 * order's `proposedPrice`; on one saved before Nov 14, the last close before
 * it, said in words); the owner's answer; the price now, the move since and
 * the S&P since; its id. `full` adds its reason and how it ended.
 *
 * Every move since is from the price then, and the S&P's from the last close
 * the proposal could have known (`lastCloseAt`, `moveSince`,
 * lib/discovery/pick-grades.ts), to the price now: the live price in the
 * session, the last close after the bell.
 */
import { lastCloseAt, moveSince, type DayBar } from "@/lib/discovery/pick-grades";
import { etDateOf, etInstant } from "@/lib/market-data/intraday-window";
import { TRADE_ACTION_WORD, tradeActionOf } from "@/lib/trade-tag";
import { isMarketOpen } from "@/lib/market-hours";

/** Where an order stands: the Order model's own values (prisma/schema.prisma; APPROVED is an approved move). */
export const ORDER_STATUSES = ["AWAITING_APPROVAL", "PENDING", "FILLED", "APPROVED", "REJECTED", "EXPIRED", "WITHDRAWN", "CANCELLED"] as const;
/** What an order does: the Order model's own values (a MOVE moves the stock to another analyst). */
export const ORDER_INTENTS = ["OPEN", "ADD", "PARTIAL_CLOSE", "CLOSE", "MOVE"] as const;

export type ProposalDetail = "line" | "full";

/** A price now: the live price, or a session's close (its New York date). */
export interface PriceNow {
  price: number;
  /** The session whose close it is; null when it is the live price. */
  close: string | null;
}

/** What a proposal's line is written from: the order, its analyst, and its prices. */
export interface ProposalFacts {
  id: string;
  symbol: string;
  intent: string | null;
  side: string;
  direction: string | null;
  quantity: number;
  analyst: string | null;
  analystId: string | null;
  /** A move's analyst, the one the stock goes to. */
  moveTo: string | null;
  status: string;
  /** It went through the approval seam (`wasProposed`, lib/proposals/staged.ts): a card the owner answers. */
  proposed: boolean;
  /** When it was proposed (ISO). */
  createdAt: string;
  /** The live price the run read when it proposed it; null before Nov 14. */
  proposedPrice: number | null;
  /** The last close before it (`lastCloseAt`): its price then when the proposal price wasn't saved. */
  closeBefore: { date: string; close: number } | null;
  now: PriceNow | null;
  /** The S&P (SPY) since it was proposed, a fraction. */
  spSince: number | null;
  rationale: string | null;
  rejectionMessage: string | null;
  withdrawnReason: string | null;
  filledPrice: number | null;
  filledAt: string | null;
  expiresAt: string | null;
}

/** A proposal's prices, from the stored daily bars of its stock and of SPY and the prices now. */
export function proposalPrices(at: Date, bars: readonly DayBar[], spy: readonly DayBar[], now: PriceNow | null, spyNow: number | null): Pick<ProposalFacts, "closeBefore" | "now" | "spSince"> {
  const before = lastCloseAt(bars, at);
  return { closeBefore: before ? { date: before.date, close: before.close } : null, now, spSince: moveSince(spy, at, spyNow) };
}

/**
 * The price now: a quote (live in the session, else its session's close), or
 * the last stored close before `at`. One rule for every line that says the
 * move since a day (a proposal's, a passed stock's).
 */
export function priceNowOf(quote: { c: number; t: number } | null | undefined, bars: readonly DayBar[], at: Date): PriceNow | null {
  if (quote && quote.t > 0 && quote.c > 0) {
    const when = new Date(quote.t * 1000);
    return { price: quote.c, close: isMarketOpen(when) ? null : etDateOf(when) };
  }
  const last = lastCloseAt(bars, at);
  return last ? { price: last.close, close: last.date } : null;
}

/** A `since` or `until` bound: a New York date, from the start of the day or to its end. */
export function dayBound(ymd: string | undefined, end: boolean): Date | null {
  return ymd && /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? etInstant(ymd, end ? 24 * 60 - 1 : 0) : null;
}

const money = (n: number) => `$${n.toFixed(2)}`;
const signed = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;
/** "Dec 8", a New York date or an instant. */
const day = (v: string) =>
  (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : new Date(etDateOf(v) + "T12:00:00Z")).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** The owner's answer, in words; at `full`, how it ended with its dates and words. */
function answerOf(p: ProposalFacts, detail: ProposalDetail): string {
  const full = detail === "full";
  switch (p.status) {
    case "AWAITING_APPROVAL":
      return `waiting for the owner${full && p.expiresAt ? `, until ${day(p.expiresAt)}'s close` : ""}`;
    case "PENDING":
      return p.proposed ? "approved, at the broker" : "at the broker";
    case "FILLED":
      return `${p.proposed ? "approved, filled" : "filled with no card"}${full && p.filledPrice != null ? ` at ${money(p.filledPrice)}${p.filledAt ? ` on ${day(p.filledAt)}` : ""}` : ""}`;
    case "APPROVED":
      return "approved";
    case "REJECTED":
      return `declined${full && p.rejectionMessage?.trim() ? `: "${p.rejectionMessage.trim()}"` : ""}`;
    case "EXPIRED":
      return `expired unanswered${full && p.expiresAt ? ` on ${day(p.expiresAt)}` : ""}`;
    case "WITHDRAWN":
      return `withdrawn${full && p.withdrawnReason?.trim() ? `: ${p.withdrawnReason.trim()}` : ""}`;
    case "CANCELLED":
      return "cancelled";
    default:
      return p.status.toLowerCase();
  }
}

/** The price then: the proposal's own, else the last close before it, said so. */
function priceThen(p: ProposalFacts): { price: number | null; words: string } {
  if (p.proposedPrice != null) return { price: p.proposedPrice, words: money(p.proposedPrice) };
  if (p.closeBefore) return { price: p.closeBefore.close, words: `${money(p.closeBefore.close)}, ${day(p.closeBefore.date)}'s close; the proposal price wasn't saved` };
  return { price: null, words: "a price not saved" };
}

/** One proposal, one line; `full` adds its reason on the next. */
export function proposalLine(p: ProposalFacts, detail: ProposalDetail = "line"): string {
  const action = tradeActionOf(p.intent, p.side, p.direction);
  const what = action === "MOVE" ? `Move to ${p.moveTo ?? "another analyst"}` : `${action ? TRADE_ACTION_WORD[action] : p.side} ${p.quantity} sh`;
  const then = priceThen(p);
  const now = p.now
    ? `${p.now.close ? `${money(p.now.price)} at ${day(p.now.close)}'s close` : `now ${money(p.now.price)}`}${then.price ? `, ${signed(p.now.price / then.price - 1)} since` : ""}`
    : "no price now";
  const sp = `S&P ${p.spSince != null ? signed(p.spSince) : "not priced"}`;
  const line = [p.symbol, what, p.analyst ?? "no analyst", `proposed ${day(p.createdAt)} at ${then.words}`, answerOf(p, detail), `${now}; ${sp}`, `id ${p.id}`].join(" · ");
  return detail === "full" && p.rationale?.trim() ? `${line}\n  Reason: ${p.rationale.trim()}` : line;
}

/** A status filter in words. */
const STATUS_WORDS: Readonly<Record<string, string>> = {
  all: "of every status",
  AWAITING_APPROVAL: "waiting for the owner",
  PENDING: "approved and at the broker",
  FILLED: "filled",
  APPROVED: "approved",
  REJECTED: "declined",
  EXPIRED: "expired unanswered",
  WITHDRAWN: "withdrawn",
  CANCELLED: "cancelled",
};

/** The reply's first line: how many, which, newest first, and how many more the limit left out. */
export function proposalsHeader(shown: number, status: string, more: number): string {
  const which = STATUS_WORDS[status] ?? status.toLowerCase();
  if (shown === 0) return status === "AWAITING_APPROVAL" ? "Nothing waits for the owner." : "No proposals match those filters.";
  return `${shown} proposal${shown === 1 ? "" : "s"} ${which}, newest first.${more > 0 ? ` ${more} more: narrow with since, until or ticker.` : ""}`;
}

/** The whole reply the model reads. */
export function proposalsText(o: { proposals: readonly ProposalFacts[]; status: string; more: number }, detail: ProposalDetail = "line"): string {
  return [proposalsHeader(o.proposals.length, o.status, o.more), ...o.proposals.map((p) => proposalLine(p, detail))].join("\n");
}

/** Facts in this shape: a reply saved before Dec 10 kept other fields, and is read as it was. */
export function isProposalFacts(v: unknown): v is ProposalFacts {
  const p = v as Partial<ProposalFacts> | null;
  return !!p && typeof p.id === "string" && typeof p.symbol === "string" && typeof p.createdAt === "string" && "spSince" in p;
}
