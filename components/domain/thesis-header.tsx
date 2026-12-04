"use client";

/**
 * ThesisHeader — the top of a thesis, the same on the sheet and the trade
 * page (the owner's layout, 2026-11-04). Row one is the nav: on the sheet
 * an expand button to the full page and the status pill, then at the right edge the pin, a ··· menu (Send to agent, Trade,
 * Close trade with its warning) and, on the sheet, the X. The stock row
 * under it (`StockRow`: logo, ticker, name) is drawn by the body, which
 * makes it stick to the top as you scroll and swaps the name for the price
 * once the price row has gone under it (the owner, 2026-11-05). One
 * component each, so the surfaces cannot drift; the full page has no expand
 * and no X.
 */

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { XIcon, MoreHorizontal } from "lucide-react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowExpand01Icon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SheetClose } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { CloseTradeDialog } from "@/components/trades/TradeActions";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FlameIcon } from "@/components/ui/flame-icon";
import { StockLogo } from "@/components/StockLogo";
import { PinButton } from "@/components/stocks/PinButton";
import { useSendToAgent } from "@/components/stocks/SendToAgentButton";
import { TradeButton } from "@/components/trade/TradeButton";
import { agentWatchTooltip } from "@/lib/agent/triggers/agent-watch";
import { getThesisStatusDisplay, type ThesisStatus } from "@/lib/thesis-status";
import { cn } from "@/lib/utils";
import { firstParagraph } from "@/lib/thesis/clean-text";

export type Conviction = "HIGH" | "MEDIUM" | "LOW";

// ── StatusPill ──
// Single Badge with status dot + label. A watched name the agent revisits on
// its own schedule reads as "Agent Watch", with a slow breathing dot and a
// shimmer on the word. A plain watch stays "Watching" with a still gray dot.
export function StatusPill({
  status,
  agentWatchDays: days = null,
  retiredReason = null,
}: {
  status: ThesisStatus | string;
  /** Days between the agent's reviews; null = it isn't reviewing this. */
  agentWatchDays?: number | null;
  /** How a retired thesis ended, for its label (Sold, Dropped). */
  retiredReason?: string | null;
}) {
  const display = getThesisStatusDisplay(status, retiredReason);
  const agentWatched = status === "WATCHING" && days != null;

  if (!agentWatched) {
    return (
      <Badge variant="status">
        <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", display.dotClass)} />
        {display.label}
      </Badge>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge variant="status">
            <span className="agent-watch-dot h-1.5 w-1.5 rounded-full shrink-0 bg-foreground" />
            <span className="shimmer-text">Agent Watch</span>
          </Badge>
        }
      />
      <TooltipContent side="bottom">{agentWatchTooltip(days)}</TooltipContent>
    </Tooltip>
  );
}

// ── OutlookPill ──
// What we expect of the stock from here, beside the status pill: Bullish,
// Neutral or Bearish, with the opinion's summary on hover; "Not rated" until a look or
// the Writer has judged it. The same status badge as the pill beside it.
const OUTLOOK_DOT: Record<string, string> = { BULLISH: "bg-positive", NEUTRAL: "bg-muted-foreground", BEARISH: "bg-negative" };

export function OutlookPill({ outlook, reason = null }: { outlook: string | null | undefined; reason?: string | null }) {
  const rated = outlook && OUTLOOK_DOT[outlook] ? outlook : null;
  const pill = (
    <Badge variant="status">
      {rated ? <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", OUTLOOK_DOT[rated])} /> : null}
      {rated ? `${rated.charAt(0)}${rated.slice(1).toLowerCase()}` : "Not rated"}
    </Badge>
  );
  // The opinion's summary: its first paragraph (the whole opinion is on the stock's Overview).
  const why = rated ? firstParagraph(reason) : "No look at this stock has set its outlook yet.";
  if (!why) return pill;
  return (
    <Tooltip>
      <TooltipTrigger render={pill} />
      <TooltipContent side="bottom">{why}</TooltipContent>
    </Tooltip>
  );
}

// ── OutlookChip ──
// The outlook as a fact chip, in the row under the opinion beside the
// conviction (the owner, 2026-12-04): the opinion's two scores side by side.
// Nothing until a look or the Writer has set it.
export function OutlookChip({ outlook }: { outlook: string | null | undefined }) {
  if (!outlook || !OUTLOOK_DOT[outlook]) return null;
  return (
    <Badge variant="fact" shape="square">
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", OUTLOOK_DOT[outlook])} />
      {`${outlook.charAt(0)}${outlook.slice(1).toLowerCase()} outlook`}
    </Badge>
  );
}

// ── ConvictionChip ──
// The writer's conviction as one chip — "🔥 High conviction" (the owner,
// 2026-11-03: the tier with the flame, nothing else). The flame marks the top
// tier; the reason is inside the opinion's Show more. Nothing on legacy rows
// and passes. Since 2026-12-04 it sits in the row under the opinion, beside
// the outlook, drawn by the body, not a pill in the header.
export function ConvictionChip({ conviction }: { conviction: Conviction | null }) {
  if (!conviction) return null;
  const label = `${conviction.charAt(0)}${conviction.slice(1).toLowerCase()} conviction`;
  const hot = conviction === "HIGH";
  return (
    <Badge variant="fact" shape="square">
      {hot ? <FlameIcon className="size-3" /> : null}
      {label}
    </Badge>
  );
}

export interface ThesisHeaderProps {
  ticker: string;
  status: ThesisStatus | string;
  agentWatchDays: number | null;
  /** How a retired thesis ended, for the pill (Sold, Dropped). */
  retiredReason?: string | null;
  /** What we expect of the stock from here, and why. */
  outlook?: string | null;
  outlookReason?: string | null;
  /** The owning analyst; with `thesisId`, the menu offers Send to agent. */
  analystId: string | null;
  thesisId?: string;
  onSent?: () => void;
  /** More buttons at the right edge, after the menu (the stock page's watchlist menu). */
  extraActions?: ReactNode;
  /** The sheet gets the expand button and the X; a page gets neither. */
  surface?: "sheet" | "page";
  /** Where the sheet's expand button goes: the trade page when there is a trade, else the stock's page. */
  expandHref?: string | null;
  /** An open trade the menu may close, with its warning. */
  closeTrade?: { tradeId: string } | null;
}

/** The ··· menu: Send to agent, Trade, Close trade. The dialogs live beside the menu, not inside it, so closing the menu doesn't unmount them. */
function ThesisActionsMenu({
  ticker,
  analystId,
  thesisId,
  onSent,
  closeTrade,
}: Pick<ThesisHeaderProps, "ticker" | "analystId" | "thesisId" | "onSent" | "closeTrade">) {
  const [tradeSignal, setTradeSignal] = useState(0);
  const [closing, setClosing] = useState(false);
  const canSend = Boolean(analystId && thesisId);
  const { pending, send } = useSendToAgent(analystId ?? "", ticker, thesisId ?? "", onSent);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${ticker}`} />}>
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {canSend ? (
            <DropdownMenuItem disabled={pending} onClick={() => send()}>
              Send to agent
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onClick={() => setTradeSignal((n) => n + 1)}>Trade</DropdownMenuItem>
          {closeTrade ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setClosing(true)}>
                Close trade
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <TradeButton ticker={ticker} analystId={analystId} openSignal={tradeSignal} hideTrigger />
      {closeTrade ? (
        <CloseTradeDialog tradeId={closeTrade.tradeId} ticker={ticker} open={closing} onOpenChange={setClosing} />
      ) : null}
    </>
  );
}

export function ThesisHeader({
  ticker,
  status,
  agentWatchDays,
  retiredReason,
  outlook,
  outlookReason,
  analystId,
  thesisId,
  onSent,
  extraActions,
  surface = "page",
  expandHref,
  closeTrade,
}: ThesisHeaderProps) {
  const sheet = surface === "sheet";
  return (
      <div className="-mx-1 flex items-center gap-1.5">
        {sheet && expandHref ? (
          <Button
            variant="ghost"
            size="icon-sm"
            nativeButton={false}
            render={<Link href={expandHref} />}
            aria-label={`Open ${ticker}'s page`}
          >
            <HugeiconsIcon icon={ArrowExpand01Icon} className="size-4" />
          </Button>
        ) : null}
        <StatusPill status={status} agentWatchDays={agentWatchDays} retiredReason={retiredReason} />
        {status === "HOLDING" || status === "WATCHING" ? <OutlookPill outlook={outlook} reason={outlookReason} /> : null}
        <div className="ml-auto flex items-center gap-0.5">
          <PinButton ticker={ticker} />
          <ThesisActionsMenu ticker={ticker} analystId={analystId} thesisId={thesisId} onSent={onSent} closeTrade={closeTrade} />
          {extraActions}
          {sheet ? (
            <SheetClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
              <XIcon className="size-4" />
            </SheetClose>
          ) : null}
        </div>
      </div>
  );
}

// ── StockRow ──
// The stock in one line: its logo, the ticker a weight lighter and muted,
// then the name. Condensed (stuck to the top of a scrolled page), the name
// gives way to the price.
export function StockRow({
  ticker,
  displayName,
  href,
  condensed = false,
  price,
  className,
}: {
  ticker: string;
  displayName: string;
  /** Where the logo and name link; null on the stock's own page. */
  href?: string | null;
  condensed?: boolean;
  /** What stands in for the name when condensed. */
  price?: ReactNode;
  className?: string;
}) {
  const link = href === undefined ? `/stocks/${ticker}` : href;
  const logo = <StockLogo ticker={ticker} size="md" />;
  return (
    <div className={cn("flex items-center gap-2.5 min-w-0", className)}>
      {link ? (
        <Link href={link} className="shrink-0">
          {logo}
        </Link>
      ) : (
        logo
      )}
      <span className="text-lg font-light text-muted-foreground shrink-0">{ticker}</span>
      {condensed && price ? (
        <div className="min-w-0">{price}</div>
      ) : (
        <p className="text-lg font-normal text-foreground truncate min-w-0">
          {link ? (
            <Link href={link} className="hover:underline underline-offset-4">
              {displayName}
            </Link>
          ) : (
            displayName
          )}
        </p>
      )}
    </div>
  );
}
