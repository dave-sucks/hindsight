"use client";

/**
 * ThesisHeader — the top of a thesis, the same on the sheet and the trade
 * page (the owner's layout, 2026-11-04). Row one is the nav: on the sheet
 * an expand button to the full page and the status pill, then at the right edge the pin, a ··· menu (Send to agent, Trade,
 * Stop watching on a watch, Close trade with its warning) and, on the sheet, the X. The stock row
 * under it (`StockRow`, thesis-parts.tsx: logo, ticker, name) is drawn by the body, which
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
import { StatusPill } from "@/components/domain/thesis-parts";
import { PinButton } from "@/components/stocks/PinButton";
import { useSendToAgent } from "@/components/stocks/SendToAgentButton";
import { TradeButton } from "@/components/trade/TradeButton";
import type { ThesisStatus } from "@/lib/thesis-status";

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
