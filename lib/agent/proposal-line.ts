/**
 * A proposal (an `Order`) as `get_trades` gives it to the model: one line
 * each (docs/plans/TOOLS.md §2). Pure, so the live tool and the replay of a
 * case (lib/agent/yardstick/frozen-reads.ts) write the same line from the same
 * facts.
 *
 * The line: ticker, side, shares, analyst, playbook; the date and price proposed (the
 * order's `proposedPrice`; on one saved before Nov 14, the last close before
 * it, said in words); the owner's answer and when, or, while it waits, the close it waits until (`answeredAt`,
 * lib/thesis/activity-feed.ts, the time its Activity line carries), and a
 * fill's price; the price now, the move since and the S&P since; what the
 * answer made or lost on its own shares, or what a waiting sale or trim would
 * realize at the price now; its id. `full` adds its reason and how it ended. A
 * move to another analyst has no price: its line says none. The run page's
 * table (`proposalsTable`) is written from the same facts, in the same words.
 *
 * Every move since is from the price then (a fill's, once filled), and the
 * S&P's from the last close before the same moment (`lastCloseAt`,
 * `moveSince`, lib/discovery/pick-grades.ts), to the price now: the live
 * price in the session, the last close after the bell. The dollars are worked
 * out when read, from the same prices.
 */
import { lastCloseAt, moveSince, type DayBar } from "@/lib/discovery/pick-grades";
import { etDateOf, etInstant } from "@/lib/market-data/intraday-window";
import { TRADE_ACTION_WORD, tradeActionOf } from "@/lib/trade-tag";
import type { RowMark, ToolUIItem } from "@/lib/agent/tool-result";
import { isMarketOpen } from "@/lib/market-hours";
import { money, toned } from "@/lib/agent/position-line";

/** Where an order stands: the Order model's own values (prisma/schema.prisma; APPROVED is an approved move). */
/** The proposals table's columns, named once: the page reads a cell by its column. */
export const PROPOSAL_COLUMNS = ["Trade", "Proposed", "Price then", "Answer", "Price now", "Since", "S&P since", "Made, lost or would realize", "Analyst", "Playbook"] as const;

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
  /** When the order was saved (ISO). */
  createdAt: string;
  /** When it was staged as a card (`Order.proposedAt`, since Dec 1); absent on a reply saved before Dec 11. */
  proposedAt?: string | null;
  /** When the owner answered it, or it ran out or was taken back (`answeredAt`, lib/thesis/activity-feed.ts); absent on a reply saved before Dec 11. */
  answeredAt?: string | null;
  /** The live price the run read when it proposed it; null before Nov 14. */
  proposedPrice: number | null;
  /** The last close before it (`lastCloseAt`): its price then when the proposal price wasn't saved. */
  closeBefore: { date: string; close: number } | null;
  now: PriceNow | null;
  /** The S&P (SPY) since it was proposed (filled, once filled), a fraction. */
  spSince: number | null;
  rationale: string | null;
  rejectionMessage: string | null;
  withdrawnReason: string | null;
  filledPrice: number | null;
  filledAt: string | null;
  expiresAt: string | null;
  /** The position's average cost when it was read: what a waiting sale or trim would realize at the price now. */
  avgCost?: number | null;
  /** Its thesis's playbook by name, "none" when it has none (`playbookName`, lib/agent/knowledge/setups.ts, the stock table's word); absent on a reply read without it. */
  playbook?: string | null;
  /**
   * A waiting trade proposed before (`historiesOf`, lib/agent/proposal-facts-load.ts; expert reviews 2.4-5, 2.5-8): how
   * many times, this one included, since the first (ISO), and the first one's price. Absent when it is the first.
   */
  history?: { since: string; times: number; price: number | null } | null;
}

/** When it was proposed: its card's time, else when the order was saved. The line's date, and what since and until read. */
export const proposedOn = <T extends string | Date>(p: { proposedAt?: T | null; createdAt: T }): T => p.proposedAt ?? p.createdAt;

/**
 * A proposal's prices, from the stored daily bars of its stock and of SPY and the prices now: its price then from the
 * last close before it was proposed (`at`), and the S&P from the last close before the move is measured from (`from`:
 * its fill once filled, else when it was proposed).
 */
export function proposalPrices(at: Date, bars: readonly DayBar[], spy: readonly DayBar[], now: PriceNow | null, spyNow: number | null, from: Date = at): Pick<ProposalFacts, "closeBefore" | "now" | "spSince"> {
  const before = lastCloseAt(bars, at);
  return { closeBefore: before ? { date: before.date, close: before.close } : null, now, spSince: moveSince(spy, from, spyNow) };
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

export const signed = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;
/** "Dec 8", a New York date or an instant. */
export const day = (v: string) =>
  (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : new Date(etDateOf(v) + "T12:00:00Z")).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * The trade and its shares, in the words every line of a trade uses: "Sell 33 sh", "Add 6 sh", "Move to Tech Leaders".
 * The one writer: a trade's line, its table row, a fill's line and the stock table's "Waiting for you" cell (ER-150).
 */
export function tradeWords(t: { intent?: string | null; side?: string | null; direction?: string | null; quantity?: number | null; moveTo?: string | null }): string {
  const action = tradeActionOf(t.intent, t.side, t.direction);
  if (action === "MOVE") return `Move to ${t.moveTo ?? "another analyst"}`;
  return `${action ? TRADE_ACTION_WORD[action] : (t.side ?? "Trade")} ${t.quantity ?? "?"} sh`;
}

/** A waiting trade proposed before: how many times and since when, the first one's price and the move since. */
function historyWords(p: ProposalFacts): string | null {
  const h = p.history;
  if (p.status !== "AWAITING_APPROVAL" || !h || h.times < 2) return null;
  const move = h.price != null && h.price > 0 && p.now ? `, ${signed(p.now.price / h.price - 1)} since` : "";
  return `proposed ${h.times} times since ${day(h.since)}${h.price != null ? ` at ${money(h.price)}${move}` : ""}`;
}

/** A fill in words: "filled at $182.00", and its day when given ("on Dec 5"). The one way a fill is said (ER-150). */
export const filledWords = (price: number, at?: string | Date | null): string => `filled at ${money(price)}${at ? ` on ${day(typeof at === "string" ? at : at.toISOString())}` : ""}`;

/**
 * One fill as a line, in the trade line's words (ER-150, final review item 4): the stock when given, the trade and its
 * shares, and the fill. The account snapshot's trades of the day and get_trades' lines say a fill this way.
 */
export function fillLine(f: { symbol?: string; intent: string | null; side: string; direction?: string | null; shares: number; price: number; at?: string | Date | null }): string {
  return [...(f.symbol ? [f.symbol] : []), tradeWords({ ...f, quantity: f.shares }), filledWords(f.price, f.at)].join(" · ");
}

/** The owner's answer and when, in words, with a fill's price; at `full`, how it ended with its dates and words. */
function answerOf(p: ProposalFacts, detail: ProposalDetail): string {
  const full = detail === "full";
  const on = p.answeredAt ? ` ${day(p.answeredAt)}` : "";
  const fill = p.filledPrice != null ? ` ${filledWords(p.filledPrice, full ? p.filledAt : null).slice("filled ".length)}` : "";
  switch (p.status) {
    case "AWAITING_APPROVAL":
      // When it ends, on every line: a card waits to its last day's bell (lib/proposals/card-life.ts).
      return `waiting for the owner${p.expiresAt ? `, until ${day(p.expiresAt)}'s close` : ""}`;
    case "PENDING":
      return p.proposed ? `approved${on}, at the broker` : "at the broker";
    case "FILLED":
      return p.proposed ? `approved${on}, filled${fill}` : `filled without a proposal${fill}`;
    case "APPROVED":
      return `approved${on}`;
    case "REJECTED":
      return `declined${on}${full && p.rejectionMessage?.trim() ? `: "${p.rejectionMessage.trim()}"` : ""}`;
    case "EXPIRED":
      return `expired unanswered${on}`;
    case "WITHDRAWN":
      return `withdrawn${on}${full && p.withdrawnReason?.trim() ? `: ${p.withdrawnReason.trim()}` : ""}`;
    case "CANCELLED":
      return `cancelled${on}`;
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

/** Each answer, in words: the subject of what it made or lost. Waiting, at the broker or a move made has none yet. */
const ANSWER_WORDS: Readonly<Record<string, string>> = {
  FILLED: "approving it",
  REJECTED: "declining it",
  EXPIRED: "letting it run out",
  WITHDRAWN: "taking it back",
  CANCELLED: "its cancel",
};

/**
 * What the answer made or lost on the proposal's own shares, at the price now, in dollars: a filled trade against its
 * fill (shares bought gain as the price rises, shares sold as it falls), one not made against its price then, the
 * other way round. Null while it waits or sits at the broker, or with no price.
 */
export function answerDollars(p: ProposalFacts): number | null {
  const filled = p.status === "FILLED";
  const from = filled ? p.filledPrice : priceThen(p).price;
  // An order that was never a card had no answer: only its fill made or lost anything.
  if (!ANSWER_WORDS[p.status] || from == null || !p.now || (!p.proposed && !filled)) return null;
  const bought = String(p.side).toUpperCase() === "BUY";
  return (bought === filled ? 1 : -1) * p.quantity * (p.now.price - from);
}

/** What the answer made or lost, in words: "declining it lost $108.00". */
function dollarsOf(p: ProposalFacts): string | null {
  const made = answerDollars(p);
  if (made == null) return null;
  return `${p.status === "FILLED" && !p.proposed ? "the trade" : ANSWER_WORDS[p.status]} ${made >= 0 ? "made" : "lost"} ${money(Math.abs(made))}`;
}

/** A waiting sale or trim: what it would realize on its shares at the price now, against the position's cost. */
function wouldRealize(p: ProposalFacts): number | null {
  const selling = String(p.side).toUpperCase() === "SELL" || p.intent === "CLOSE" || p.intent === "PARTIAL_CLOSE";
  if (p.status !== "AWAITING_APPROVAL" || !selling || p.avgCost == null || !p.now) return null;
  return (p.direction === "SHORT" ? -1 : 1) * p.quantity * (p.now.price - p.avgCost);
}

/** What the answer made or lost, or what a waiting sale would realize, in words; null when neither applies. */
function dollarsWords(p: ProposalFacts): { words: string; n: number } | null {
  const realize = wouldRealize(p);
  if (realize != null) return { words: `would realize ${realize >= 0 ? "+" : "−"}${money(Math.abs(realize))}`, n: realize };
  const words = dollarsOf(p);
  return words ? { words, n: words.includes(" lost ") ? -1 : 1 } : null;
}

/** The playbook on a trade's line, when it was read. */
const playbookOf = (p: ProposalFacts): string[] => (p.playbook ? [`playbook ${p.playbook}`] : []);

/** The mark on a trade's row: a buy's plus, a sale's minus; a move trades no shares. */
function markOf(p: ProposalFacts): RowMark | undefined {
  const side = String(p.side).toUpperCase();
  return side === "BUY" ? "buy" : side === "SELL" ? "sell" : undefined;
}

/** One proposal, one line; `full` adds its reason on the next. */
export function proposalLine(p: ProposalFacts, detail: ProposalDetail = "line"): string {
  const action = tradeActionOf(p.intent, p.side, p.direction);
  const proposed = `proposed ${day(proposedOn(p))}`;
  if (action === "MOVE") {
    // A move to another analyst trades no shares: no price, no S&P, no dollars.
    const line = [p.symbol, tradeWords(p), p.analyst ?? "no analyst", ...playbookOf(p), proposed, answerOf(p, detail), `id ${p.id}`].join(" · ");
    return detail === "full" && p.rationale?.trim() ? `${line}\n  Reason: ${p.rationale.trim()}` : line;
  }
  const what = tradeWords(p);
  const then = priceThen(p);
  // Once filled, the move is from the fill.
  const filled = p.status === "FILLED" && p.filledPrice != null;
  const from = filled ? p.filledPrice : then.price;
  const now = p.now
    ? `${p.now.close ? `${money(p.now.price)} at ${day(p.now.close)}'s close` : `now ${money(p.now.price)}`}${from ? `, ${signed(p.now.price / from - 1)} since${filled ? " the fill" : ""}` : ""}`
    : "no price now";
  const sp = `S&P ${p.spSince != null ? signed(p.spSince) : "not priced"}`;
  const dollars = dollarsWords(p)?.words;
  const history = historyWords(p);
  const line = [p.symbol, what, p.analyst ?? "no analyst", ...playbookOf(p), `${proposed} at ${then.words}`, answerOf(p, detail), ...(history ? [history] : []), `${now}; ${sp}`, ...(dollars ? [dollars] : []), `id ${p.id}`].join(" · ");
  return detail === "full" && p.rationale?.trim() ? `${line}\n  Reason: ${p.rationale.trim()}` : line;
}


/**
 * The same proposals as the run page draws them: one row each in the page's one table, from the facts and in the
 * words of `proposalLine` (the trade, the day and price proposed, the answer, the price now, the move since, the S&P
 * since, the dollars), the numbers before the analyst's and the playbook's names. Its logo carries the trade's side.
 * The same row is a trade tool's reply on the page, and a card with Approve and Decline (lib/agent/reply-lines.ts).
 */
export function proposalsTable(proposals: readonly ProposalFacts[]): Omit<Extract<ToolUIItem, { kind: "table" }>, "kind"> {
  return {
    columns: [...PROPOSAL_COLUMNS],
    align: [2, 4, 5, 6, 7],
    rows: proposals.map((p) => {
      const action = tradeActionOf(p.intent, p.side, p.direction);
      const history = historyWords(p);
      const answer = history ? `${answerOf(p, "line")}; ${history}` : answerOf(p, "line");
      if (action === "MOVE") return { ticker: p.symbol, cells: [tradeWords(p), day(proposedOn(p)), "—", answer, "—", "—", "—", "—", p.analyst ?? "no analyst", p.playbook ?? "—"] };
      const then = priceThen(p);
      const filled = p.status === "FILLED" && p.filledPrice != null;
      const from = filled ? p.filledPrice : then.price;
      const since = p.now && from ? p.now.price / from - 1 : null;
      const dollars = dollarsWords(p);
      return {
        ticker: p.symbol,
        actionIcon: markOf(p),
        cells: [
          tradeWords(p),
          day(proposedOn(p)),
          then.price != null ? `${money(then.price)}${p.proposedPrice == null && p.closeBefore ? ` (${day(p.closeBefore.date)}'s close)` : ""}` : "not saved",
          answer,
          p.now ? `${money(p.now.price)}${p.now.close ? ` (${day(p.now.close)}'s close)` : ""}` : "no price now",
          since != null ? toned(since, `${signed(since)}${filled ? " since the fill" : ""}`) : "—",
          p.spSince != null ? toned(p.spSince, signed(p.spSince)) : "not priced",
          dollars ? toned(dollars.n, dollars.words) : "—",
          p.analyst ?? "no analyst",
          p.playbook ?? "—",
        ],
      };
    }),
  };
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

/**
 * The whole reply the model reads: a line each, newest first, then how many more its limit left out. How many there
 * are is the page's label, not a sentence for the model (ER-150, T-48); with none, the reply says so.
 */
export function proposalsText(o: { proposals: readonly ProposalFacts[]; status: string; more: number }, detail: ProposalDetail = "line"): string {
  if (o.proposals.length === 0) return proposalsHeader(0, o.status, 0);
  return [...o.proposals.map((p) => proposalLine(p, detail)), ...(o.more > 0 ? [`${o.more} more: narrow with since, until or ticker.`] : [])].join("\n");
}

/** Facts in this shape: a reply saved before Dec 10 kept other fields, and is read as it was. */
export function isProposalFacts(v: unknown): v is ProposalFacts {
  const p = v as Partial<ProposalFacts> | null;
  return !!p && typeof p.id === "string" && typeof p.symbol === "string" && typeof p.createdAt === "string" && "spSince" in p;
}

/** What a trades read totals by: the trade's analyst, its playbook, or where it stands (the owner's answer). */
export const TRADE_GROUPS = ["analyst", "playbook", "stage"] as const;
export type TradeGroup = (typeof TRADE_GROUPS)[number];

/** A stage as the reply says it: the status filter's words ("expired unanswered"). */
const stageWord = (status: string) => STATUS_WORDS[status] ?? status.toLowerCase();

/** One group's totals: how many trades, how many at each stage, and what the answers made and lost at the price now. */
export interface TradeGroupFacts {
  name: string;
  trades: number;
  /** How many at each stage, by the Order's own status. */
  stages: Record<string, number>;
  /** The dollars the answers made, and lost, on their own shares at the price now (`answerDollars`). */
  made: number;
  lost: number;
}

/** The trades totalled by analyst, playbook or stage, the most trades first. A move or a trade still waiting adds no dollars. */
export function tradeGroups(by: TradeGroup, proposals: readonly ProposalFacts[]): TradeGroupFacts[] {
  const nameOf = (p: ProposalFacts) => (by === "analyst" ? (p.analyst ?? "no analyst") : by === "playbook" ? (p.playbook ?? "none") : stageWord(p.status));
  const groups = new Map<string, TradeGroupFacts>();
  for (const p of proposals) {
    const name = nameOf(p);
    const g = groups.get(name) ?? { name, trades: 0, stages: {}, made: 0, lost: 0 };
    g.trades += 1;
    g.stages[p.status] = (g.stages[p.status] ?? 0) + 1;
    const dollars = tradeActionOf(p.intent, p.side, p.direction) === "MOVE" ? null : answerDollars(p);
    if (dollars != null) {
      if (dollars >= 0) g.made += dollars;
      else g.lost -= dollars;
    }
    groups.set(name, g);
  }
  return [...groups.values()].sort((a, b) => b.trades - a.trades || a.name.localeCompare(b.name));
}

const net = (g: TradeGroupFacts) => g.made - g.lost;
const netWords = (g: TradeGroupFacts) => `${net(g) >= 0 ? "+" : "−"}${money(Math.abs(net(g)))}`;
/** How many at each stage, in the Order's own order: "5 filled, 4 let run out, 1 waiting". */
const stagesWords = (g: TradeGroupFacts) => ORDER_STATUSES.filter((s) => g.stages[s]).map((s) => `${g.stages[s]} ${stageWord(s)}`).join(", ");

/** A group's line: "PEAD Specialist: 12 trades (5 filled, 4 let run out, 3 declined); made $3,210.00 and lost $1,950.00 at the price now, net +$1,260.00". */
export function tradeGroupLine(g: TradeGroupFacts, by: TradeGroup): string {
  const counts = by === "stage" ? "" : ` (${stagesWords(g)})`;
  return `${g.name}: ${g.trades} trade${g.trades === 1 ? "" : "s"}${counts}; made ${money(g.made)} and lost ${money(g.lost)} at the price now, net ${netWords(g)}`;
}

/** The totals as the run page draws them: one row a group, the group's name last, as get_positions' totals are. */
export function tradeGroupsTable(groups: readonly TradeGroupFacts[], by: TradeGroup): Omit<Extract<ToolUIItem, { kind: "table" }>, "kind"> {
  return {
    columns: ["Trades", ...(by === "stage" ? [] : ["Stages"]), "Made", "Lost", "Net", by === "analyst" ? "Analyst" : by === "playbook" ? "Playbook" : "Stage"],
    align: by === "stage" ? [0, 1, 2, 3] : [0, 2, 3, 4],
    rows: groups.map((g) => ({
      cells: [String(g.trades), ...(by === "stage" ? [] : [stagesWords(g)]), money(g.made), money(g.lost), toned(net(g), netWords(g)), g.name],
    })),
  };
}

/** The totals' first line: what they total, and how many trades the read counted. */
export function tradeGroupsHeader(o: { by: TradeGroup; status: string; counted: number; more: number }): string {
  if (o.counted === 0) return proposalsHeader(0, o.status, 0);
  const which = STATUS_WORDS[o.status] ?? o.status.toLowerCase();
  return `Totals by ${o.by} of ${o.counted} trade${o.counted === 1 ? "" : "s"} ${which}.${o.more > 0 ? ` The newest ${o.counted} are counted, ${o.more} more are not: narrow with since or until.` : ""}`;
}

/** The totals as the model reads them: the header, then a line a group. */
export function tradeGroupsText(o: { by: TradeGroup; status: string; counted: number; more: number; groups: readonly TradeGroupFacts[] }): string {
  return [tradeGroupsHeader(o), ...o.groups.map((g) => tradeGroupLine(g, o.by))].join("\n");
}
