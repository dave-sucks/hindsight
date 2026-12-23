"use client";

/**
 * ThesisHeader — the top of a thesis, the same on the sheet and the trade
 * page (the owner's layout, 2026-11-04). Row one is the nav: on the sheet
 * an expand button to the full page and the status pill, then at the right edge the pin, a ··· menu (Send to agent, Trade,
 * Stop watching on a watch, Close trade with its warning) and, on the sheet, the X. The stock row
 * under it (`StockRow`: logo, ticker, name) is drawn by the body, which
 * makes it stick to the top as you scroll and swaps the name for the price
 * once the price row has gone under it (the owner, 2026-11-05). One
 * component each, so the surfaces cannot drift; the full page has no expand
 * and no X.
 */

import { useState, type ReactNode } from "react";
import { outlookLabel, type Outlook } from "@/lib/thesis/outlook";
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
import { StopWatchingDialog } from "@/components/stocks/StopWatchingDialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FlameIcon } from "@/components/ui/flame-icon";
import { StockLogo } from "@/components/StockLogo";
import { PinButton } from "@/components/stocks/PinButton";
import { useSendToAgent } from "@/components/stocks/SendToAgentButton";
import { TradeButton } from "@/components/trade/TradeButton";
import { agentWatchTooltip } from "@/lib/agent/triggers/agent-watch";
import { getThesisStatusDisplay, type ThesisStatus } from "@/lib/thesis-status";
import { cn } from "@/lib/utils";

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

// The outlook's dot: green, grey or red; the word beside it says how far.
const OUTLOOK_DOT: Record<Outlook, string> = {
  VERY_BULLISH: "bg-positive",
  BULLISH: "bg-positive",
  NEUTRAL: "bg-muted-foreground",
  BEARISH: "bg-negative",
  VERY_BEARISH: "bg-negative",
};

// ── OutlookChip ──
// What we expect of the stock from here, as a fact chip at the right of the
// opinion's label beside the conviction (the owner, 2026-12-04): "Bullish",
// with its dot; the opinion under the label is its reason, so no tooltip.
// Nothing until a review or the Writer has set it.
export function OutlookChip({ outlook }: { outlook: string | null | undefined }) {
  const dot = outlook ? OUTLOOK_DOT[outlook as Outlook] : undefined;
  if (!outlook || !dot) return null;
  return (
    <Badge variant="fact" shape="square">
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", dot)} />
      {outlookLabel(outlook)}
    </Badge>
  );
}

// ── ConvictionChip ──
// The writer's conviction as one chip — "🔥 High conviction" (the owner,
// 2026-11-03: the tier with the flame, nothing else). The flame marks the top
// tier; its reason is the Thesis tab's Conviction section, so no tooltip.
// Nothing on legacy rows and passes. Since 2026-12-04 it sits at the right of
// the opinion's label beside the outlook, drawn by the body, not in the header.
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
  /** The owning analyst; with `thesisId`, the menu offers Send to agent. */
  analystId: string | null;
  thesisId?: string;
  onSent?: () => void;
  /** More buttons at the right edge, after the menu (the stock page's watchlist menu). */
  extraActions?: ReactNode;
  /** The sheet gets the expand button; a page does not. */
  surface?: "sheet" | "page";
  /** Where the sheet's expand button goes: the trade page when there is a trade, else the stock's page. */
  expandHref?: string | null;
  /** An open trade the menu may close, with its warning. */
  closeTrade?: { tradeId: string } | null;
}

/** The ··· menu: Send to agent, Trade, Stop watching on a watch, Close trade on a holding. The dialogs live beside the menu, not inside it, so closing the menu doesn't unmount them. */
function ThesisActionsMenu({
  ticker,
  status,
  analystId,
  thesisId,
  onSent,
  closeTrade,
}: Pick<ThesisHeaderProps, "ticker" | "status" | "analystId" | "thesisId" | "onSent" | "closeTrade">) {
  const [tradeSignal, setTradeSignal] = useState(0);
  const [closing, setClosing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const canStop = status === "WATCHING" && Boolean(thesisId);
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
          {canStop ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setStopping(true)}>
                Stop watching
              </DropdownMenuItem>
            </>
          ) : null}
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
      {canStop && thesisId ? (
        <StopWatchingDialog thesisId={thesisId} ticker={ticker} open={stopping} onOpenChange={setStopping} onStopped={onSent} />
      ) : null}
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
        <div className="ml-auto flex items-center gap-0.5">
          <PinButton ticker={ticker} />
          <ThesisActionsMenu ticker={ticker} status={status} analystId={analystId} thesisId={thesisId} onSent={onSent} closeTrade={closeTrade} />
          {extraActions}
        </div>
      </div>
  );
}

/** The sheet's X: on the stock row stuck to the top, so it is in view at every scroll (it used to sit on the header row and scroll away). */
export function SheetCloseButton() {
  return (
    <SheetClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
      <XIcon className="size-4" />
    </SheetClose>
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
  trailing,
  className,
}: {
  ticker: string;
  displayName: string;
  /** Where the logo and name link; null on the stock's own page. */
  href?: string | null;
  condensed?: boolean;
  /** What stands in for the name when condensed. */
  price?: ReactNode;
  /** At the right edge, whatever the row is stuck to the top of: the sheet's X, so it is in view at every scroll. */
  trailing?: ReactNode;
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
      {/* Condensed on a phone the ticker gives way too: the logo, the price and the X are what fit in the width. */}
      <span className={cn("text-lg font-light text-muted-foreground shrink-0", condensed && price && "max-sm:hidden")}>{ticker}</span>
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
      {trailing ? <div className="ml-auto flex shrink-0 items-center">{trailing}</div> : null}
    </div>
  );
}
