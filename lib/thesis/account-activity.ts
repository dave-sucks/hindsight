/**
 * account-activity.ts — the homepage Activity: the account's stocks' Activity
 * lists (activity-feed.ts), merged, and cut by one filter to the trades and
 * the changes of watch status, beside the attempts that never became a
 * proposal (lib/portfolio/attempt-outcomes.ts). A line is kept, and named, by
 * its stored fields alone (its type, its status change, its order's intent
 * and status), never by its words. A proposal is every step the stock's tab
 * shows (Proposed, then how it ended), each with the note the feed gives it:
 * the proposing run's on Proposed, the withdrawing run's on Withdrawn (ER-157:
 * FEIM's Proposed line vanished once withdrawn, and its Withdrawn line read
 * the buy's reason). The reviews that ended with no trade and no watch change
 * are a list of their own, under the Reviews filter. The loader is account-activity.server.ts.
 */
import { lookTrigger, titleSegments } from "@/components/agent/sheets/thesis-timeline-utils";
import { asTimelineUpdate } from "@/lib/agent/stock-context";
import { statusSaidByTrade, type FeedItem } from "@/lib/thesis/activity-feed";
import { shapeOf, whenText, type When } from "@/lib/agent/triggers/condition";
import { DECISION_WORDS } from "@/lib/performance/decision-terms";
import { TRADE_OF_ACTION, type AttemptLine } from "@/lib/portfolio/attempt-outcomes";
import { TRADE_ACTION_WORD, type TradeAction, type TradeTag } from "@/lib/trade-tag";
import { inActivityFilter, type ActivityFilter } from "@/lib/thesis/activity-filter";

export { ACTIVITY_FILTERS, inActivityFilter, newestPerOrder, type ActivityFilter, type ActivityView } from "@/lib/thesis/activity-filter";

/** How many lines the homepage gets; the first 40 show until "Show more". */
export const ACCOUNT_ITEMS = 150;
/** How many of each source's newest rows a page of the Runs page's Activity tab reads (account-activity.server.ts). */
export const ACTIVITY_PAGE = 50;

export type AccountActivityKind =
  // A trade: a proposal's steps, and every fill.
  | "proposed" | "approved" | "bought" | "added" | "sold" | "trimmed" | "declined" | "expired" | "withdrawn"
  // A change of watch status.
  | "watching" | "stopped-watching" | "holding" | "closed" | "passed"
  // An attempt that never became a proposal: the analyst held, a rule blocked it, or the run broke.
  | "held" | "blocked" | "failed"
  // A review that ended with no trade and no change of watch status.
  | "reviewed";

export interface AccountActivityLine {
  id: string;
  kind: AccountActivityKind;
  ticker: string;
  timestamp: string;
  /** A trade as the stock's Activity tab titles it; a change of status in the words written on it. */
  text: string;
  /** The paragraph on the line, for the hover: the proposal's reason, your comment on a decline, why a watch ended. */
  detail: string | null;
  /** A sale's gain on the cost it sold from. */
  gain: { dollar: number; pct: number } | null;
  /** A proposal still waiting for you. */
  waiting: boolean;
  /** The trade the line belongs to. */
  positionId: string | null;
  /** The order the line is a step of (proposed, answered, filled); null on any other line. */
  orderId: string | null;
  /** The stock's thesis: the row opens its sheet. */
  thesisId: string | null;
  /** The run an attempt was made in; the row opens it. */
  runId: string | null;
  /** An attempt or an old proposal names itself: "Sale blocked", "Trade withdrawn". */
  label: string | null;
  /** A trade's badge: its label and where it stands (lib/trade-tag.ts); null on any other line. `text` is then its sentence. */
  trade: TradeTag | null;
}

/** A page of Activity, newest first; `next` is the cursor for the page before it, null at the start of the book. */
export interface ActivityPage {
  items: AccountActivityLine[];
  next: string | null;
}

/** What one source read at or before the cursor, and the time it read everything back to (null: all of it). */
export interface ActivitySource {
  lines: AccountActivityLine[];
  floor: Date | null;
}

/**
 * A page: every line the filter shows at or before `before` and newer than
 * the most recent floor, newest first. Below that floor a source may have
 * lines it did not read, so the next page starts there, that instant
 * included: no line is skipped or shown twice.
 */
export function activityPage(sources: ActivitySource[], before: Date | null, filter: ActivityFilter): ActivityPage {
  const floors = sources.flatMap((s) => (s.floor ? [s.floor.getTime()] : []));
  const floor = floors.length > 0 ? new Date(Math.max(...floors)).toISOString() : null;
  const upTo = before?.toISOString() ?? null;
  const items = sources
    .flatMap((s) => s.lines)
    .filter((l) => inActivityFilter(l.kind, filter) && (upTo == null || l.timestamp <= upTo) && (floor == null || l.timestamp > floor))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp) || b.id.localeCompare(a.id));
  return { items, next: floor };
}

/** A proposal's line, answered or not: its title is its label ("Sell withdrawn"), the rest its text. */
const PROPOSAL_KINDS: ReadonlySet<AccountActivityKind> = new Set(["proposed", "approved", "declined", "expired", "withdrawn"]);

const ATTEMPT: Record<AttemptLine["kind"], AccountActivityKind> = { PASSED: "held", BLOCKED: "blocked", FAILED: "failed" };

/** "Reviewed possible Buy: up 20% in 5 days", "Reviewed: up 8% from yesterday's close — Hold": the trade the trigger asked for, the trigger, what was decided; each left out when there is none. */
function reviewedText(trade: TradeAction | null, when: When | null, decided: string | null): string {
  const lead = trade ? `Reviewed possible ${TRADE_ACTION_WORD[trade]}` : "Reviewed";
  const rest = [when ? whenText(when) : null, decided].filter(Boolean).join(" — ");
  return rest ? `${lead}: ${rest}` : lead;
}

/** A review's line: the trigger it answered (its own, else its run's fire) and its saved decision, the note on the hover. */
export function reviewActivityLine(review: FeedItem, fires: FeedItem[], ticker: string, thesisId: string): AccountActivityLine {
  const t = lookTrigger({ ...asTimelineUpdate(review), folded: fires.map(asTimelineUpdate) });
  const decided = review.decision ? (DECISION_WORDS as Record<string, string>)[review.decision] ?? null : null;
  return {
    id: review.id, kind: "reviewed", ticker, timestamp: review.timestamp.toISOString(), text: reviewedText(t ? TRADE_OF_ACTION[t.action] ?? null : null, t?.when ?? null, decided),
    detail: review.rationale?.trim() || null, gain: null, waiting: false, positionId: null, orderId: null, thesisId, runId: null, label: null, trade: null,
  };
}

/** An attempt as the homepage shows it: its own label, and its reason (the analyst's note, the refusal, or the failure) as written. One the analyst let go says the trigger that fired, its reason on the hover. */
export function attemptActivityLine(a: Pick<AttemptLine, "id" | "kind" | "ticker" | "label" | "reason" | "at"> & { runId: string | null; action?: AttemptLine["action"]; triggerCondition?: unknown; thesisId?: string | null }): AccountActivityLine {
  // Every attempt draws its trade's badge: it never traded. A blocked or failed one is its trade's Proposal tag; one the analyst let go is "Skipped · Buy" (the owner, 2026-12-08).
  const trade: TradeTag | null = a.action ? (a.kind === "PASSED" ? { action: a.action, state: "ended", kind: "Skipped" } : { action: a.action, state: "blocked" }) : null;
  const when = a.kind === "PASSED" && a.action && a.triggerCondition != null ? shapeOf(a.triggerCondition) : null;
  return { id: a.id, kind: ATTEMPT[a.kind], ticker: a.ticker, timestamp: a.at.toISOString(), text: when ? reviewedText(a.action!, when, null) : a.reason, detail: a.reason, gain: null, waiting: false, positionId: null, orderId: null, thesisId: a.thesisId ?? null, runId: a.runId, label: trade ? null : a.label, trade };
}

const STEP: Record<string, AccountActivityKind> = {
  PROPOSAL_PROPOSED: "proposed",
  PROPOSAL_REJECTED: "declined",
  PROPOSAL_EXPIRED: "expired",
  PROPOSAL_WITHDRAWN: "withdrawn",
};
const FILL: Record<string, AccountActivityKind> = { OPEN: "bought", ADD: "added", CLOSE: "sold", PARTIAL_CLOSE: "trimmed" };

type Fields = {
  proposal?: { to?: { orderId?: unknown; status?: unknown; intent?: unknown; side?: unknown; userMessage?: unknown } };
  status?: { from?: unknown; to?: unknown };
};

/** The one filter: what a line is on the homepage, or null when it is not a trade or a change of watch status. */
export function accountActivityKind(item: Pick<FeedItem, "type" | "fieldChanges">): AccountActivityKind | null {
  const fc = (item.fieldChanges ?? {}) as Fields;
  if (STEP[item.type]) return STEP[item.type];
  if (item.type === "PROPOSAL_APPROVED" || item.type === "ORDER_FILLED") {
    const to = fc.proposal?.to;
    return to?.status === "FILLED" ? FILL[String(to.intent)] ?? null : "approved";
  }
  const { from, to } = fc.status ?? {};
  if (to === "HOLDING") return "holding";
  if (from === "HOLDING" && to === "RETIRED") return "closed";
  if (to === "WATCHING") return "watching";
  if (to === "PASSED") return "passed";
  if (to === "RETIRED" && (from === "WATCHING" || from === "PROMOTED")) return "stopped-watching";
  return null;
}

/**
 * The homepage leaves off a change of status a trade made: the trade's own
 * line says it (`statusSaidByTrade`, lib/thesis/activity-feed.ts), so a buy
 * is one line and a sale is one line. A sale that kept the stock on watch
 * (lines before 2026-11-21) keeps that half, as the watch change it was,
 * with no paragraph: the sale's reason is on the sale.
 */
export function withoutTradeStatus(feed: FeedItem[]): FeedItem[] {
  const said = statusSaidByTrade(feed);
  return feed.flatMap((i) => {
    if (!said.has(i.id)) return [i];
    const status = (i.fieldChanges as Fields | null)?.status;
    return status?.to === "WATCHING" ? [{ ...i, type: "STATUS_CHANGED", rationale: null, fieldChanges: { status } }] : [];
  });
}

/**
 * An expired proposal says nothing of its own: nobody answered it. Its line carries the reason it was proposed (its
 * Proposed line's paragraph), so the one line the homepage keeps per order still opens on it. A withdrawal or a
 * decline keeps its own words or none (ER-157: a withdrawal read as the buy's reason). Pure.
 */
export function withProposalReason(lines: AccountActivityLine[]): AccountActivityLine[] {
  const reason = new Map(lines.flatMap((l) => (l.kind === "proposed" && l.orderId && l.detail ? [[l.orderId, l.detail] as const] : [])));
  return lines.map((l) => (l.kind === "expired" && !l.detail && l.orderId && reason.has(l.orderId) ? { ...l, detail: reason.get(l.orderId)! } : l));
}

/** A sale's gain: its fill against the position's cost, in dollars and percent. */
export function saleGain(item: Pick<FeedItem, "priceAtTime" | "positionAtTime" | "fieldChanges">): AccountActivityLine["gain"] {
  const cost = item.positionAtTime as { qty?: number; avgCost?: number } | null;
  if (item.priceAtTime == null || !cost?.qty || !cost.avgCost) return null;
  // Selling closes a long; buying back closes a short.
  const sign = (item.fieldChanges as Fields | null)?.proposal?.to?.side === "BUY" ? -1 : 1;
  const per = (item.priceAtTime - cost.avgCost) * sign;
  return { dollar: per * cost.qty, pct: (per / cost.avgCost) * 100 };
}

/** One line of a stock's Activity as the homepage shows it, or null when the filter leaves it out. */
export function accountActivityLine(item: FeedItem, ticker: string, thesisId: string | null = null): AccountActivityLine | null {
  const kind = accountActivityKind(item);
  if (!kind) return null;
  const fc = (item.fieldChanges ?? {}) as Fields;
  const t = titleSegments(asTimelineUpdate(item));
  const title = [t.primary, t.secondary].filter(Boolean).join(" ");
  const comment = typeof fc.proposal?.to?.userMessage === "string" ? fc.proposal.to.userMessage.trim() : "";
  const written = comment || item.rationale?.trim() || null;
  const trade = item.type.startsWith("PROPOSAL_") || item.type === "ORDER_FILLED";
  const proposal = PROPOSAL_KINDS.has(kind);
  const waiting = kind === "proposed" && fc.proposal?.to?.status === "AWAITING_APPROVAL";
  // A trade's line: its badge, then its sentence, the one every surface writes (titleSegments, lib/trade-tag.ts).
  const tradeText = t.trade ? t.secondary : null;
  return {
    id: item.id,
    kind,
    ticker,
    timestamp: item.timestamp.toISOString(),
    text: tradeText ?? (proposal ? t.secondary ?? t.primary : trade ? title : written ?? title),
    detail: written,
    gain: kind === "sold" || kind === "trimmed" ? saleGain(item) : null,
    waiting,
    positionId: trade ? item.tradeId : null,
    orderId: typeof fc.proposal?.to?.orderId === "string" ? fc.proposal.to.orderId : null,
    thesisId,
    runId: null,
    label: proposal && !t.trade ? t.primary : null,
    trade: t.trade ?? null,
  };
}
