"use client";

/**
 * TradeSummary — the ONE position element, in two looks (the owner's design,
 * 2026-11-05): the active position is the Position row, a rollup of every
 * fill into what is held now (its average cost after every add, its result
 * once sold), and it reads one way on the sheet and one way on a page, in
 * every state — proposal waiting, holding, closed.
 *
 *   • "banner" — the sheet's: a plain muted card under the price, a step
 *     less rounded, a link to the stock's page; the title row (the answer
 *     buttons at its right while a proposal waits), then the sentence with
 *     the gain, a hair below; a waiting proposal's reason under them on a
 *     click, in which case the card is not a link.
 *   • "card"   — a page's sidebar card (the owner's order, 2026-11-05, redone
 *     the same night): the same title row, nothing at its right; the gain
 *     large; the sentence large and light ("Bought 27 shares at $369.25");
 *     a footnote with the value, the days held and the thesis's past trades;
 *     a rule; then the words (a proposal's reason, or the newest analyst
 *     note on the stock, five lines and a click for the rest), then the
 *     buttons at the foot's right: Reject / Accept (Accept primary) while a
 *     proposal waits, else Buy and, while the position is open, Sell, both
 *     outline. No Bought @ / Now @ rows: the entry is in the sentence, the
 *     live price in the header above the card.
 *   The title row is the same element on both, to the pixel (the owner,
 *   2026-11-06): one size up from a section label, regular, its dot and its
 *   shimmer from the same description.
 *
 * A waiting proposal is the agent asking: the same layout and the same card
 * surface, only two things move — the dot, yellow and breathing fast, and
 * the word "Proposal" shimmering (the owner, 2026-12-04: the trade's dot,
 * the same on every surface, lib/trade-tag.ts). Approved and at the broker it
 * is an "Order", its dot yellow and still; a buy that never filled is faded.
 *
 * The individual fills are the Transactions tab. Every surface reads the
 * same position (the dossier's) and the same live P&L (the quote's), so the
 * numbers can't drift. (The old Trade Details card is gone; its facts open
 * from a Transactions row.)
 */

import { getThesisStatusDisplay } from "@/lib/thesis-status";
import { Fragment, useState, type ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { PriceChange } from "@/components/ui/price-change";
import { ProposalNote } from "@/components/domain/proposal-note";
import { SectionLabel } from "@/components/domain/section-label";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { TradeStatementGain } from "@/components/ui/trade-statement";
import { ProposalActions } from "@/components/proposals/ProposalActions";
import { Button } from "@/components/ui/button";
import { TradeButton } from "@/components/trade/TradeButton";
import { CloseTradeDialog } from "@/components/trades/TradeActions";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { tradeLegs, type TradeLegs } from "@/lib/stocks/trade-legs";
import type { FillFacts } from "@/lib/stocks/stock-history";
import { fmtQty, proposedLine, updatedLine } from "@/lib/trade-statement";
import { EXECUTING_LABEL, EXECUTING_TOOLTIP, getTradeStatusDisplay } from "@/lib/trade-status";
import { formatCurrency } from "@/lib/format";
import { TRADE_DOT, TRADE_FADED, tradeSentence } from "@/lib/trade-tag";
import type { ThesisPendingProposal, ThesisStatePosition } from "@/lib/types/thesis-sheet";
import { daysLeftWords } from "@/lib/proposals/card-life";
import { firedLineText } from "@/lib/agent/triggers/distance";

export type TradeSummaryPnl = {
  currentPrice: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number | null;
} | null;

export type TradeSummaryProps = {
  look: "banner" | "card";
  position: ThesisStatePosition;
  pnl: TradeSummaryPnl;
  pendingProposal: ThesisPendingProposal | null;
  direction: "LONG" | "SHORT" | null;
  /** Given (a page), the card's click opens the Transactions tab. The sheet's banner is a link to the stock's page instead. */
  onOpen?: () => void;
  /** The thesis's trades all in; the page card's footnote counts the past ones. */
  trades?: { count: number; realized: number } | null;
  /** The newest analyst note on the stock, for the page card's foot when no proposal waits. */
  note?: string | null;
  /** The stock, for the page card's Buy and Sell. */
  ticker?: string;
  /** The analyst the Buy starts on the side of. */
  analystId?: string | null;
  /** The fills at hand (the thesis's, or the stock's): the trade's own are read out of them for its entry and exit. */
  fills?: FillFacts[];
  /** A row above the banner's own, ruled off under it: the chat's card names the stock there, which the sheet says above. */
  header?: ReactNode;
};

/** Compact "Jun 2" date for the meta line. */
export function fmtTradeDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

/**
 * Close reason from a sale is an enum (TARGET / STOP / MANUAL) or
 * PROMOTED from the promote action — sometimes with " — {notes}" appended.
 * Rendering "STOP" raw read as a broken label; humanize the known codes and
 * pass through anything that's already a sentence.
 */
export function humanizeCloseReason(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const [head, ...rest] = raw.split(" — ");
  const map: Record<string, string> = {
    STOP: "Stopped out",
    TARGET: "Hit target",
    MANUAL: "Closed manually",
    PROMOTED: "Closed on promotion to live",
  };
  const mapped = map[head.trim().toUpperCase()];
  if (mapped) return rest.length ? `${mapped} — ${rest.join(" — ")}` : mapped;
  return raw;
}

export function TradeSummary(props: TradeSummaryProps) {
  return props.look === "card" ? <TradeCard {...props} /> : <TradeBanner {...props} />;
}

// ── What the position says, in every state ──
// One description shared by the two looks, so the sheet and the page can
// never disagree about the same trade (the owner's words, 2026-11-05): the
// title names the state and, on a proposal, the action and its size; the
// line under it is ONE shape in every state (the owner's final, 2026-11-08):
//   verb + shares, the dollars (the avg cost in parentheses), no date (the
//   date is the footnote's "held").
//   • holding          → the foreground dot, breathing · "Position"
//                        "Holding 11 shares, $7,590.00 value (avg cost $911.42)"
//   • closed           → green or red dot by the result · "Closed position"
//                        "Sold 20 shares for $8,078.78 (avg cost $355.28)", every sale of the trade, its trims included
//   • proposed buy     → yellow breathing dot · "Proposal · Buy"
//                        "Buy 14 shares, $749.70 cost"  (at the price it was proposed at, the same
//                        sentence the Activity and the Transactions write, lib/trade-tag.ts)
//   • approved, at the broker → yellow still dot · "Order · Buy"
//   • a buy that never filled → light gray dot, faded · "Proposal · Buy"
//                        "Buy 27 shares, $2,470.63 cost — withdrawn"
//   • proposed sell / trim / add → "Proposal · Sell 11 shares" / "Proposal · Trim 4 shares" / "Proposal · Add 4 shares"
//                        and the holding's own line under it — the title already says the action.
// The card's line is the same without the parentheses: its avg cost is the
// price on its Entry row. Only the gain is green or red, and a closed trade's
// gain is dimmed: it is final, where a holding's moves with the price.
const usd = (n: number) => formatCurrency(n);
const shares = (n: number) => `${fmtQty(n)} ${n === 1 ? "share" : "shares"}`;

function describeTrade({ position, pnl, pendingProposal, direction, look, fills }: TradeSummaryProps) {
  const pp = pendingProposal;
  const legs = tradeLegs(position, fills ?? []);
  const unrealized: TradeStatementGain | null = pnl ? { dollar: pnl.unrealizedPnl, pct: pnl.unrealizedPnlPct } : null;
  // The dollars: what the shares are worth now, what the sale brought once closed, what a proposed buy would cost.
  const value = pnl?.marketValue ?? (position.closed && position.closePrice != null ? position.closePrice * position.quantity : position.avgCost * position.quantity);
  const banner = look === "banner";
  /** "Holding 11 shares, $7,590.00 value (avg cost $911.42)"; the card leaves the parentheses to its footnote. */
  const line = (verb: string, qty: number, dollars: string, cost: string | null) =>
    `${verb} ${shares(qty)}, ${dollars}` + (banner && cost ? ` (${cost})` : "");
  const avgCost = `avg cost ${usd(position.avgCost)}`;

  let sentence: string;
  let gain: TradeStatementGain | null = null;
  let title: string;
  /** The title's second half on a proposal: "Sell 11 shares", "Buy". */
  let action: string | null = null;
  let dotClass: string;

  // The answer buttons while the decision is yours; "Executing" once the order is at Alpaca.
  let reviewSlot: ReactNode = null;
  if (pp?.executing) {
    reviewSlot = (
      <Tooltip>
        <TooltipTrigger render={<span className="text-xs shimmer-text cursor-default" />}>
          {EXECUTING_LABEL}
        </TooltipTrigger>
        <TooltipContent className="text-xs">{EXECUTING_TOOLTIP}</TooltipContent>
      </Tooltip>
    );
  } else if (pp) {
    reviewSlot = <ProposalActions orderId={pp.orderId} expiresAt={pp.expiresAt} />;
  }

  if (pp && pp.intent === "OPEN") {
    // Nothing is held yet: the line is the buy itself, in the sentence every surface writes, at the price it was proposed at.
    const verb = direction === "SHORT" ? "Short" : "Buy";
    sentence = tradeSentence({ action: direction === "SHORT" ? "SHORT" : "BUY", state: "proposed", quantity: pp.quantity, price: pp.proposedPrice ?? (pp.quantity > 0 ? value / pp.quantity : null) });
    title = pp.executing ? "Order" : "Proposal";
    action = verb;
    dotClass = pp.executing ? TRADE_DOT.working : TRADE_DOT.open;
  } else if (pp && pp.intent === "MOVE") {
    // A move to another analyst trades nothing: the title says where it goes, the line stays the holding's own.
    sentence = line("Holding", position.quantity, `${usd(value)} value`, avgCost);
    title = "Proposal";
    action = pp.move ? `Move to ${pp.move.toAnalyst}` : "Move to another analyst";
    dotClass = TRADE_DOT.open;
    gain = unrealized;
  } else if (pp) {
    // The title names the action and its size; the line stays the holding's own.
    const verb = pp.intent === "ADD" ? "Add" : pp.intent === "CLOSE" ? "Sell" : "Trim";
    sentence = line("Holding", position.quantity, `${usd(value)} value`, avgCost);
    title = pp.executing ? "Order" : "Proposal";
    action = `${verb} ${shares(pp.quantity)}`;
    dotClass = pp.executing ? TRADE_DOT.working : TRADE_DOT.open;
    gain = unrealized;
  } else if (position.closed) {
    // Every sale of the trade, its trims with its close: the shares that went and what they brought in.
    const sold = legs.exit?.shares ?? position.quantity;
    const proceeds = legs.exit?.total ?? value;
    sentence = `Sold ${shares(sold)} for ${usd(proceeds)}` + (banner ? ` (${avgCost})` : "");
    const realized = legs.realized ?? position.realizedPnl ?? null;
    if (realized != null) {
      // What the sold shares cost: the proceeds less the gain (plus it, on a short).
      const basis = direction === "SHORT" ? proceeds + realized : proceeds - realized;
      gain = { dollar: realized, pct: legs.exit && basis > 0 ? (realized / basis) * 100 : (position.realizedPnlPct ?? null) };
    }
    title = "Closed position";
    dotClass = getTradeStatusDisplay((realized ?? 0) >= 0 ? "CLOSED_WIN" : "CLOSED_LOSS").dotClass;
  } else if (position.traded === false) {
    // No share of it ever filled (a buy withdrawn, declined or expired): it holds nothing, says how it ended, and is faded.
    const verb = direction === "SHORT" ? "Short" : "Buy";
    sentence = tradeSentence({ action: direction === "SHORT" ? "SHORT" : "BUY", state: "ended", quantity: position.quantity, price: position.avgCost, outcome: position.ended ?? "never filled" });
    title = "Proposal";
    action = verb;
    dotClass = TRADE_DOT.ended;
  } else {
    sentence = line("Holding", position.quantity, `${usd(value)} value`, avgCost);
    title = "Position";
    dotClass = getThesisStatusDisplay("HOLDING").dotClass;
    gain = unrealized;
  }

  // The words: the analyst's newest review since it was proposed, else the reason it was proposed with.
  const reason = pp?.update?.note ?? pp?.rationale ?? null;
  // Very small and muted, beside or under the answer buttons.
  const proposed = pp && !pp.executing && (pp.proposedAt || pp.update) ? <ProposalStamp pp={pp} /> : null;
  return {
    pp,
    sentence,
    gain,
    title,
    action,
    value,
    avgCost,
    dotClass,
    reviewSlot,
    proposal: Boolean(pp && !pp.executing),
    reason,
    proposed,
    legs,
    /** The gain is final (a closed trade's), not moving with the price: the reviews dim it. */
    settled: position.closed === true && !pp,
    /** Nothing is held: a buy proposed, or one that never filled. No entry rows, no days held, no Sell. */
    noShares: pp?.intent === "OPEN" || (!pp && position.traded === false),
    /** A buy that never filled: the title and the sentence are faded (TRADE_FADED). */
    faded: !pp && position.traded === false,
  };
}

/** The position's line and its gain alone, for a surface with no room for the card (the chat's thesis card): the page card's wording. */
export function tradeLine(props: Omit<TradeSummaryProps, "look">) {
  const { sentence, gain, settled } = describeTrade({ ...props, look: "card" });
  return { sentence, gain, settled };
}

/**
 * A waiting proposal's corner: "Proposed at $230.10 on Nov 13, 3:36 PM", or,
 * once the analyst has looked again, "Updated Dec 2 at $150.53" and the move
 * since it was proposed, with both lines on hover (the owner, 2026-12-02).
 */
function ProposalStamp({ pp }: { pp: ThesisPendingProposal }) {
  const proposed = pp.proposedAt ? proposedLine(pp.proposedAt, pp.proposedPrice) : null;
  const u = pp.update;
  // A trade a trigger started keeps that trigger as it fired; every card says how long it waits for you (expert review 1.13-2).
  const line = pp.firedLine ? `Trigger: ${firedLineText(pp.firedLine)}` : null;
  // How many trading days it has left, and the last close against its line, limit and floor (expert review 1.13-4).
  const waits = pp.expiresAt ? `Waits for you: ${daysLeftWords(new Date(), new Date(pp.expiresAt))}` : null;
  const sends = pp.orderWords ? `Order: ${pp.orderWords}` : null;
  const close = pp.closeAgainst ?? null;
  if (!u && !line && !waits && !sends && !close) return proposed;
  const from = pp.proposedPrice;
  const move = u && u.price != null && from ? u.price - from : null;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="cursor-default" />}>
        {u ? (
          <>
            Updated {fmtTradeDate(u.at)}
            {u.price != null ? ` at ${usd(u.price)}` : null}
            {move != null && from ? <> <PriceChange dollarChange={move} percentChange={(move / from) * 100} percentOnly size="inherit" /></> : null}
          </>
        ) : (
          proposed
        )}
      </TooltipTrigger>
      <TooltipContent className="text-xs">
        <div>
          {u && proposed ? <p>{proposed}</p> : null}
          {u ? <p>{updatedLine(u.at, u.price)}</p> : null}
          {line ? <p className="tabular-nums">{line}</p> : null}
          {sends ? <p className="tabular-nums">{sends}</p> : null}
          {close ? <p className="tabular-nums">{close}</p> : null}
          {waits ? <p className="tabular-nums">{waits}</p> : null}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

/** The title row the two looks share, the same on both (the owner, 2026-11-06): one size up from a section label and regular, the dot (the accordion's chevron over it on hover, where the card is one), the word (shimmering on a proposal), the buttons at the right. */
function TradeTitle({
  title,
  dotClass,
  proposal,
  faded,
  accordion,
  expanded,
  action,
}: {
  title: string;
  dotClass: string;
  proposal: boolean;
  /** A buy that never filled: the dot and the word faded (TRADE_FADED). */
  faded: boolean;
  /** The card opens its note on click: the chevron over the dot on hover. */
  accordion: boolean;
  expanded: boolean;
  action: ReactNode;
}) {
  return (
    <SectionLabel className="relative" action={action} size="sm">
      {/* gap-2, not the headings' 1.5: the hover circle overhangs the dot by 6px and must not touch the word. */}
      <span className={cn("inline-flex items-center gap-2", faded && TRADE_FADED)}>
        <span className="relative inline-flex size-2 shrink-0">
          <span className={cn("size-2 rounded-full", dotClass)} />
          {accordion ? (
            <span
              aria-hidden
              className="absolute left-1/2 top-1/2 hidden size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-secondary text-secondary-foreground group-hover/banner:inline-flex"
            >
              {expanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
            </span>
          ) : null}
        </span>
        <span className={proposal ? "shimmer-text" : "text-foreground"}>{title}</span>
      </span>
    </SectionLabel>
  );
}

/** The trade's two sides, a row each: when, the shares at their price, and what they came to. A trade still open shows its trims as the second row. */
function LegRows({ legs, closed }: { legs: TradeLegs; closed: boolean }) {
  const rows = [
    ...(legs.entry ? [{ label: "Entry", leg: legs.entry, many: "buys" }] : []),
    ...(legs.exit ? [{ label: closed ? "Exit" : "Trimmed", leg: legs.exit, many: "sales" }] : []),
  ];
  if (rows.length === 0) return null;
  return (
    <div className="grid grid-cols-[auto_auto_1fr_auto] gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
      {rows.map(({ label, leg, many }) => (
        <Fragment key={label}>
          <span>{label}</span>
          <span>{leg.count > 1 ? `${leg.count} ${many}` : fmtTradeDate(leg.at)}</span>
          <span className="truncate">
            {shares(leg.shares)} at {usd(leg.price)}
          </span>
          <span className="text-right text-foreground">{usd(leg.total)}</span>
        </Fragment>
      ))}
    </div>
  );
}

/** "Held 37 days", and on hover when: the day and time the shares were bought, and sold once they are. */
function HeldFor({ position }: { position: ThesisStatePosition }) {
  const stamp = (iso: string) =>
    new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const when =
    position.closed && position.closedAt
      ? `${stamp(position.openedAt)} to ${stamp(position.closedAt)}`
      : `Since ${stamp(position.openedAt)}`;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="pointer-events-auto cursor-default tabular-nums" />}>
        Held {position.daysHeld} day{position.daysHeld === 1 ? "" : "s"}
      </TooltipTrigger>
      <TooltipContent>{when}</TooltipContent>
    </Tooltip>
  );
}

/** The newest analyst note at the foot of the page card: five lines, a click for the rest. */
function NoteClamp({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (paragraphs.length === 0) return null;
  return (
    <div
      className="space-y-2 text-sm font-light text-foreground leading-relaxed cursor-pointer"
      onClick={(e) => {
        e.stopPropagation();
        setOpen((v) => !v);
      }}
      title={open ? "Collapse" : "Expand"}
    >
      {open ? paragraphs.map((p, i) => <p key={i}>{p}</p>) : <p className="line-clamp-5">{paragraphs.join(" ")}</p>}
    </div>
  );
}

// ── The banner (the sheet) ──
// A plain card, a link to the stock's page (the owner, 2026-11-06: no
// overlaid link, no click handler; the trade's own page opens only from the
// sheet's expand). Two rows a hair apart: the title row, then the sentence
// with the gain at its right, the row setting the size once and the gain
// inheriting it. While a proposal waits the card is not a link: its answer
// buttons are a row of their own at the foot, the reason's first two lines sit
// above them, and a click anywhere else opens or closes the rest of it.
function TradeBanner(props: TradeSummaryProps) {
  const { ticker, position, header } = props;
  const { pp, sentence, gain, title, action, dotClass, reviewSlot, proposal, reason, proposed, legs, settled, noShares, faded } = describeTrade(props);
  const [expanded, setExpanded] = useState(false);
  const proposedBuy = noShares;
  const body = (
    <>
      {header ? <div className="-mx-3 mb-2.5 border-b px-3 pb-3">{header}</div> : null}
      {/* The title row: the state at the left, the gain at the right at the title's own size (the owner, 2026-11-08). */}
      <TradeTitle
        title={action ? `${title} · ${action}` : title}
        dotClass={dotClass}
        proposal={proposal}
        faded={faded}
        accordion={proposal}
        expanded={expanded}
        action={gain ? <span className={cn("text-sm tabular-nums", settled && "opacity-60")}><PriceChange dollarChange={gain.dollar} percentChange={gain.pct} size="inherit" /></span> : null}
      />
      {/* The line; hovering it shows the trade's entry and exit, the rows the page card carries in the open. */}
      {proposedBuy ? (
        <p className={cn("truncate text-base tabular-nums", faded && TRADE_FADED)}>{sentence}</p>
      ) : (
        <HoverCard>
          <HoverCardTrigger render={<p className="truncate text-base tabular-nums" />}>{sentence}</HoverCardTrigger>
          <HoverCardContent side="bottom" align="start" className="w-fit">
            <div className="space-y-1.5">
              <LegRows legs={legs} closed={position.closed === true} />
              <p className="text-xs text-muted-foreground">
                <HeldFor position={position} />
              </p>
            </div>
          </HoverCardContent>
        </HoverCard>
      )}
      {/* The reason, muted: two lines until the card is clicked, then all of it with the days held as its last line (or the "Writing" line while the note is on its way). */}
      {pp && !pp.executing && (reason?.trim() || pp.writing) ? (
        <div className="pt-2">
          <ProposalNote orderId={pp.orderId} reason={reason} writing={pp.writing ?? false} expanded={expanded} muted tail={proposedBuy ? undefined : <HeldFor position={position} />} />
        </div>
      ) : null}
      {/* A proposal's answer, or "Executing" once answered, as a third row at the left. */}
      {reviewSlot ? (
        <div className="flex items-center justify-between gap-2 pt-2" onClick={(e) => e.stopPropagation()}>
          {reviewSlot}
          {proposed ? <span className="text-right text-[10px] text-muted-foreground tabular-nums">{proposed}</span> : null}
        </div>
      ) : null}
    </>
  );
  const card = "group/banner rounded-lg bg-muted/40 p-3 gap-0.5";
  if (proposal) {
    return (
      <Card className={cn(card, "cursor-pointer")} onClick={() => setExpanded((v) => !v)}>
        {body}
      </Card>
    );
  }
  if (!ticker) return <Card className={card}>{body}</Card>;
  return (
    <Link href={`/stocks/${ticker}`} className="block">
      <Card className={cn(card, "transition-colors hover:bg-muted/60")}>{body}</Card>
    </Link>
  );
}

/** The page card's foot: Buy, and Sell while the position is open; two small outline buttons that open the trade dialogs. */
function BuySell({ ticker, analystId, tradeId, canSell }: { ticker: string; analystId: string | null; tradeId: string | null; canSell: boolean }) {
  const [buySignal, setBuySignal] = useState(0);
  const [selling, setSelling] = useState(false);
  return (
    <span className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      <Button variant="outline" size="xs" onClick={() => setBuySignal((n) => n + 1)}>
        Buy
      </Button>
      {canSell && tradeId ? (
        <Button variant="outline" size="xs" onClick={() => setSelling(true)}>
          Sell
        </Button>
      ) : null}
      <TradeButton ticker={ticker} analystId={analystId} openSignal={buySignal} hideTrigger />
      {canSell && tradeId ? <CloseTradeDialog tradeId={tradeId} ticker={ticker} open={selling} onOpenChange={setSelling} /> : null}
    </span>
  );
}

// ── The card (a page's sidebar) ──
// The same position in the sidebar's shape, in every state (the owner's
// order, 2026-11-05): the title row, the state and on a proposal its action
// ("Position", "Proposal · Sell", "Proposal · Add 4 shares"), nothing at its
// right; the gain large, the only green or red on the card; the sentence large at a
// light weight in the text's own color; the trade's Entry and Exit rows (the
// date, the shares at their price, the dollars), small and muted, then the
// days held; a rule the card's full width; then the words — a
// proposal's reason, else the newest analyst note — five lines, a click on
// them for the rest; then the buttons at the foot's right. The click
// elsewhere opens the Transactions tab.
function TradeCard(props: TradeSummaryProps) {
  const { position, onOpen, trades, note, ticker, analystId } = props;
  const { pp, sentence, gain, title, action, dotClass, reviewSlot, proposal, reason, proposed, legs, settled, noShares, faded } = describeTrade(props);
  const click = onOpen;
  const closed = position.closed === true;
  const proposedBuy = noShares;
  const pastTrades = trades ? Math.max(0, trades.count - 1) : 0;
  const footnote: ReactNode[] = [
    ...(!proposedBuy ? [<HeldFor key="held" position={position} />] : []),
    ...(pastTrades > 0 ? [`${pastTrades} past trade${pastTrades === 1 ? "" : "s"}`] : []),
  ];
  return (
    <Card className={cn("group/banner relative bg-muted/40 p-3 gap-3", click && "cursor-pointer")} onClick={click}>
      <TradeTitle title={action ? `${title} · ${action}` : title} dotClass={dotClass} proposal={proposal} faded={faded} accordion={false} expanded={false} action={null} />
      <div className="pointer-events-none">
        {/* Only the gain is green or red; a closed trade's is final, so it is dimmed. */}
        {gain ? (
          <div className={settled ? "opacity-60" : undefined}>
            <PriceChange dollarChange={gain.dollar} percentChange={gain.pct} size="xl" />
          </div>
        ) : null}
        <p className={cn("text-xl font-light tabular-nums text-foreground", faded && TRADE_FADED)}>{sentence}</p>
        {/* The trade's entry and exit: the date, the shares at their price, the dollars. */}
        {!proposedBuy ? (
          <div className="mt-2">
            <LegRows legs={legs} closed={closed} />
          </div>
        ) : null}
        {/* The footnote: how long we have held them (the dates on hover), and how many trades the thesis had before this one. */}
        {footnote.length > 0 ? (
          <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
            {footnote.map((part, i) => (
              <Fragment key={i}>
                {i > 0 ? " · " : null}
                {part}
              </Fragment>
            ))}
          </p>
        ) : null}
      </div>
      {/* A rule the card's full width, splitting the numbers from the words. */}
      <div className="-mx-3">
        <Separator />
      </div>
      {pp && !pp.executing ? (
        <ProposalNote orderId={pp.orderId} reason={reason} writing={pp.writing ?? false} clamp={5} />
      ) : note ? (
        <NoteClamp text={note} />
      ) : null}
      {/* The foot: the proposal's answer (Accept primary) while one waits, "Executing" once answered, else Buy and Sell. */}
      <div className="flex justify-end">
        {pp && !pp.executing ? (
          <span className="flex items-center" onClick={(e) => e.stopPropagation()}>
            <ProposalActions orderId={pp.orderId} expiresAt={pp.expiresAt} accent />
          </span>
        ) : pp?.executing ? (
          <span className="flex items-center" onClick={(e) => e.stopPropagation()}>{reviewSlot}</span>
        ) : ticker ? (
          <BuySell ticker={ticker} analystId={analystId ?? null} tradeId={position.id ?? null} canSell={!closed && !noShares} />
        ) : null}
      </div>
      {proposed ? <p className="-mt-2 text-right text-[10px] text-muted-foreground tabular-nums">{proposed}</p> : null}
    </Card>
  );
}
