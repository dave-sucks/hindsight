"use client";

/** The thesis header's parts that draw from their props alone: the status pill, the outlook and conviction chips, the stock's row. */
import type { ReactNode } from "react";
import { outlookLabel, type Outlook } from "@/lib/thesis/outlook";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FlameIcon } from "@/components/ui/flame-icon";
import { StockLogo } from "@/components/StockLogo";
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
