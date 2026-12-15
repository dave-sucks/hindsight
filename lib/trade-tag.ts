/**
 * A trade as every surface draws it (the owner, 2026-12-04): one label, one
 * dot, one sentence, the same on the stock's card and the sheet's banner,
 * the homepage Activity, the stock's Activity and its Transactions. The
 * surfaces differ only in how they hold the pieces (a card writes the label
 * beside its dot, a list draws it in a badge, the stock's Activity leads its
 * line with the label's first word), never in the words or the colors.
 *
 *   where it stands        label             dot                         sentence
 *   waiting for your yes   Proposal · Buy    yellow, breathing; the      Buy 162 shares, $6,969.24 cost
 *                                            label shimmers
 *   approved, at the       Order · Buy       yellow, still               Buy 162 shares, $6,969.24 cost
 *   broker, not filled
 *   filled                 Trade · Buy       solid                       Bought 162 shares, $6,969.24 cost
 *   never traded           Proposal · Buy    light gray, the whole line  Expired — Buy 162 shares, $6,969.24 cost
 *   (declined, expired,                      faded
 *   withdrawn, cancelled,
 *   blocked)
 *   fired, and the         Skipped · Buy     light gray, the whole line  the analyst's reason, as written
 *   analyst let it go                        faded
 *   (never a proposal)
 *
 * The color says where it stands and nothing else: not the side, not the
 * result. Nothing says "waiting for you": the breathing yellow does. How
 * one ended leads its sentence, one word ("Withdrawn", "Declined"), so a
 * long line can't hide it; why it was withdrawn is not in it (the owner,
 * 2026-12-04).
 *
 * A move to another analyst (g-who-moves) is not a trade, but it is a
 * proposal you answer: "Proposal · Move", "Move to Tech Leaders".
 */
import { formatCurrency } from "@/lib/format";

export type TradeAction = "BUY" | "ADD" | "TRIM" | "SELL" | "SHORT" | "COVER" | "MOVE";
/** Where an order stands: proposed (waiting for your answer), placed (at the broker), filled, ended (never traded), blocked (a rule refused it, or its run broke). */
export type TradeState = "proposed" | "placed" | "filled" | "ended" | "blocked";
/** What the line is: something asked of you, an order sent, a trade that happened, or a trigger's trade the analyst let go (the owner, 2026-12-08). */
export type TradeKind = "Proposal" | "Order" | "Trade" | "Skipped";
/** The review, by where it stands: the one table every surface draws from. */
export type TradeTone = "open" | "working" | "done" | "ended";

export interface TradeTag {
  action: TradeAction;
  state: TradeState;
  /** Set where the line is not what its state alone says: a proposal's own line whose order has since filled is still the proposal; an approved order cancelled is an order. */
  kind?: TradeKind;
}

export const TRADE_ACTION_WORD: Record<TradeAction, string> = {
  BUY: "Buy",
  ADD: "Add",
  TRIM: "Trim",
  SELL: "Sell",
  SHORT: "Short",
  COVER: "Cover",
  MOVE: "Move",
};

/** What a filled order did, in one word: "Bought", "Trimmed". */
export const TRADE_DONE_WORD: Record<TradeAction, string> = {
  BUY: "Bought",
  ADD: "Added",
  TRIM: "Trimmed",
  SELL: "Sold",
  SHORT: "Shorted",
  COVER: "Covered",
  MOVE: "Moved",
};

/** The buying side states what it costs; the selling side, what it sells for. */
const BUYING: ReadonlySet<TradeAction> = new Set(["BUY", "ADD", "COVER"]);

export function toneOf(tag: Pick<TradeTag, "state">): TradeTone {
  switch (tag.state) {
    case "proposed":
      return "open";
    case "placed":
      return "working";
    case "filled":
      return "done";
    default:
      return "ended";
  }
}

/** The dot, by tone. Yellow is only ever a trade not yet done; the breath only one waiting for you (`proposal-dot`, globals.css). */
export const TRADE_DOT: Record<TradeTone, string> = {
  open: "bg-amber-500 proposal-dot",
  working: "bg-amber-500",
  done: "bg-foreground",
  ended: "bg-muted-foreground/40",
};

/** A trade that never traded is drawn faded, the whole line: its label, its sentence, its words. */
export const TRADE_FADED = "opacity-50";

/** The label's text while a proposal waits: the shimmer the sheet's banner has always had (`shimmer-text`, globals.css). */
export const TRADE_SHIMMER = "shimmer-text";

export function kindOf(tag: TradeTag): TradeKind {
  if (tag.kind) return tag.kind;
  // A move is never a trade: once approved, it is a proposal you said yes to.
  if (tag.action === "MOVE") return "Proposal";
  if (tag.state === "placed") return "Order";
  if (tag.state === "filled") return "Trade";
  return "Proposal";
}

/** "Proposal · Buy", "Order · Sell", "Trade · Trim". */
export function tradeLabel(tag: TradeTag): string {
  return `${kindOf(tag)} · ${TRADE_ACTION_WORD[tag.action]}`;
}

/** Everything the review needs, from the tag alone. */
export function tradeLook(tag: TradeTag): { tone: TradeTone; dot: string; faded: boolean; shimmer: boolean; label: string; kind: TradeKind } {
  const tone = toneOf(tag);
  return { tone, dot: TRADE_DOT[tone], faded: tone === "ended", shimmer: tone === "open", label: tradeLabel(tag), kind: kindOf(tag) };
}

const shares = (n: number) => `${Number.isInteger(n) ? n : Number(n.toFixed(4))} ${n === 1 ? "share" : "shares"}`;

export interface TradeSentenceFacts extends TradeTag {
  quantity: number | null;
  /** The order's price: the fill's once filled, else the price it was proposed at. */
  price: number | null;
  /** A move's analyst. */
  moveTo?: string | null;
  /** How it ended, one word ("expired", "withdrawn", "approved" on a move): it leads the sentence. */
  outcome?: string | null;
  /** Away from the stock (an email, a push): "Buy 7 shares of MA, $4,554.43 cost". */
  ticker?: string | null;
}

/**
 * The trade in one sentence, the same on every surface: "Buy 162 shares,
 * $6,969.24 cost", "Sell 33 shares for $4,580.73", "Bought 35 shares,
 * $3,714.55 cost", "Withdrawn — Buy 27 shares, $2,470.63 cost", "Move to
 * Tech Leaders". A trade that happened is in the past tense; anything else
 * says the trade; how it ended leads (`withOutcome`).
 */
export function tradeSentence(t: TradeSentenceFacts): string {
  return withOutcome(tradeWords(t), t.outcome);
}

function tradeWords(t: TradeSentenceFacts): string {
  if (t.action === "MOVE") return `Move to ${t.moveTo?.trim() || "another analyst"}`;
  const verb = kindOf(t) === "Trade" ? TRADE_DONE_WORD[t.action] : TRADE_ACTION_WORD[t.action];
  if (t.quantity == null) return verb;
  const dollars = t.price != null ? t.quantity * t.price : null;
  const money = dollars == null ? "" : BUYING.has(t.action) ? `, ${formatCurrency(dollars)} cost` : ` for ${formatCurrency(dollars)}`;
  return `${verb} ${shares(t.quantity)}${t.ticker ? ` of ${t.ticker}` : ""}${money}`;
}

/** How it ended, in front: "Withdrawn — Buy 27 shares, $2,470.63 cost". No outcome, the sentence alone. */
export function withOutcome(sentence: string, outcome?: string | null): string {
  const word = outcome?.trim();
  return word ? `${word.charAt(0).toUpperCase()}${word.slice(1)} — ${sentence}` : sentence;
}

/** The action an order is, by its intent and its position's direction; an old order with no intent, by its side. */
export function tradeActionOf(intent: unknown, side: unknown, direction?: string | null): TradeAction | null {
  const short = direction === "SHORT";
  switch (intent) {
    case "OPEN":
      return short ? "SHORT" : "BUY";
    case "ADD":
      return "ADD";
    case "PARTIAL_CLOSE":
      return "TRIM";
    case "CLOSE":
      return short ? "COVER" : "SELL";
    case "MOVE":
      return "MOVE";
  }
  const s = String(side ?? "").toUpperCase();
  if (s === "BUY") return short ? "COVER" : "BUY";
  if (s === "SELL") return short ? "SHORT" : "SELL";
  return null;
}

/** Where an order stands, by its status: anything not waiting, sent or done has ended (an approved move is done: APPROVED). */
export function tradeStateOf(status: unknown): TradeState {
  if (status === "AWAITING_APPROVAL") return "proposed";
  if (status === "PENDING") return "placed";
  if (status === "FILLED" || status === "APPROVED") return "filled";
  return "ended";
}

/** How an order that never traded ended, in one word; null for any other. */
export function endedWord(status: unknown): string | null {
  switch (status) {
    case "REJECTED":
      return "declined";
    case "EXPIRED":
      return "expired";
    case "WITHDRAWN":
      return "withdrawn";
    case "CANCELLED":
      return "cancelled";
    default:
      return null;
  }
}
