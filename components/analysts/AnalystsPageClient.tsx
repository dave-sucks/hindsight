"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Plus,
  MoreHorizontal,
  Loader2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { PnlBadge } from "@/components/ui/pnl-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { TradeRow, TradeRowShell } from "@/components/ui/trade-row";
import { retireAnalyst } from "@/lib/actions/analyst.actions";
import type { AnalystListItem } from "@/lib/actions/analyst.actions";
import { useAnalystPause } from "@/components/analysts/use-analyst-pause";
import { BuilderShowcaseTrigger, BuilderShowcaseButton } from "@/components/domain/run-showcase-trigger";
import { ChatEntryComposer } from "@/components/assistant-ui/chat-entry-composer";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
} from "@/components/ui/carousel";

// ── AnalystCard ───────────────────────────────────────────────────────────────

function stripMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+.+$/gm, '')    // Remove entire heading lines
    .replace(/\*\*[\s\S]+?\*\*/g, (m) => m.slice(2, -2))
    .replace(/\*[\s\S]+?\*/g, (m) => m.slice(1, -1))
    .replace(/`(.+?)`/g, '$1')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/\n{2,}/g, ' ')
    .trim();
}

/** Placeholder rows shown when an analyst holds nothing yet. Matches the
 *  populated-card row count so every card in the grid is the same height. */
const EMPTY_ROW_COUNT = 3;

/**
 * A trade row with the content swapped for skeletons. Composes the SAME
 * TradeRowShell as the real row, so the slot geometry (logo, ticker, price,
 * cost basis, P&L badge) can never drift from the live layout.
 */
function PlaceholderTradeRow() {
  return (
    <TradeRowShell
      className="pointer-events-none"
      leading={<Skeleton className="size-8 shrink-0 rounded-md" />}
      primary={<Skeleton className="h-3.5 w-12" />}
      trailingTop={<Skeleton className="h-3.5 w-14" />}
      secondary={<Skeleton className="inline-block h-3 w-28 align-middle" />}
      trailingBottom={<Skeleton className="h-4 w-12 rounded-md" />}
    />
  );
}

function AnalystCard({ analyst, onRetire }: { analyst: AnalystListItem; onRetire: (id: string) => void }) {
  const router = useRouter();
  const pause = useAnalystPause(analyst);
  const rawPrompt = analyst.description ?? analyst.analystPrompt ?? null;
  const promptText = rawPrompt ? stripMarkdown(rawPrompt) : null;

  const openCount = analyst.openPositionCount;
  const winRatePct = analyst.winRate != null ? Math.round(analyst.winRate * 100) : null;

  return (
    <Card className="relative gap-0 h-full overflow-hidden shadow-none py-0 min-w-0">
      {/* The header is a link; the kebab is a sibling control beside it,
          never a button inside the link. */}
      <Link
        href={`/analysts/${analyst.id}`}
        className="block hover:bg-muted/20 transition-colors"
      >
        {/* ── Header, name, description ── */}
        <div className="p-3 flex flex-col gap-2 min-w-0">
          {/* Row 1: badges (the right edge is left for the kebab) */}
          <div className="flex items-center gap-1.5 flex-wrap min-w-0 min-h-6 pr-8">
            {/* Always present — an analyst with nothing open still reads as
                "no positions" rather than leaving the badge row empty. A
                paused analyst reads "Paused" here instead. */}
            <span className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium tabular-nums bg-muted text-muted-foreground">
              {!analyst.enabled
                ? "Paused"
                : openCount === 0
                  ? "No Positions"
                  : `${openCount} ${openCount === 1 ? "Position" : "Positions"}`}
            </span>
            {winRatePct != null && (
              <span className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium tabular-nums bg-muted text-muted-foreground">
                {winRatePct}% win
              </span>
            )}
            {analyst.totalPnl !== 0 && (
              <PnlBadge value={analyst.totalPnl} format="currency" />
            )}
          </div>

          {/* Row 2: name — unified header style */}
          <h2 className="text-sm font-medium text-foreground leading-tight truncate">
            {analyst.name}
          </h2>

          {/* Row 3: description */}
          <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2">
            {promptText ?? (
              <span className="text-muted-foreground/60 not-italic">No prompt set</span>
            )}
          </p>
        </div>
      </Link>

      <div className="absolute right-3 top-3">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-xs" aria-label={`${analyst.name} actions`} />}
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem onClick={() => router.push(`/analysts/${analyst.id}`)}>
              View details
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => router.push(`/analysts/${analyst.id}/edit`)}>
              Edit config
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant={pause.pause ? "destructive" : "default"}
              disabled={pause.pending}
              onClick={pause.toggle}
            >
              {pause.label}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => onRetire(analyst.id)}>
              Retire analyst
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* ── Active trades ── */}
      {analyst.openTrades.length === 0 ? (
        // inert + aria-hidden: decorative only — keeps the empty rows out of
        // the tab order and the a11y tree.
        <div className="border-t" aria-hidden inert>
          {Array.from({ length: EMPTY_ROW_COUNT }).map((_, i) => (
            <PlaceholderTradeRow key={i} />
          ))}
        </div>
      ) : (
        <div className="border-t">
          {analyst.openTrades.map((trade) => (
            <TradeRow
              key={trade.id}
              id={trade.id}
              ticker={trade.ticker}
              currentPrice={trade.currentPrice}
              entryPrice={trade.entryPrice}
              shares={trade.shares}
              pnl={trade.pnl}
              pnlPct={trade.pnlPct}
              status={trade.status}
              openedAt={trade.openedAt}
              priceSource={trade.priceSource}
              priceUpdatedAt={trade.priceUpdatedAt}
            />
          ))}
        </div>
      )}
    </Card>
  );
}

// ── New Analyst card ──────────────────────────────────────────────────────────

function NewAnalystCard() {
  return (
    <Link href="/analysts/new" className="block h-full">
      <Card className="h-full border-dashed hover:bg-muted/20 transition-colors cursor-pointer shadow-none py-0">
        {/* Mirrors the analyst card's own vertical rhythm: a marker where the
            badge row sits, then name + description pinned to the bottom. */}
        <div className="flex h-full flex-col justify-between p-3 text-muted-foreground">
          <div className="h-8 w-8 rounded-full border-2 border-dashed border-current flex items-center justify-center">
            <Plus className="h-4 w-4" />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-foreground leading-tight">New Analyst</p>
            <p className="text-sm leading-relaxed">Describe what you want to find</p>
          </div>
        </div>
      </Card>
    </Link>
  );
}

// ── Template suggestions ─────────────────────────────────────────────────────

const TEMPLATES = [
  {
    title: "Momentum Trader",
    description: "Watches for intraday breakouts on high-volume tech stocks. Uses RSI, volume spikes, and moving average crossovers to time entries.",
    prompt:
      "Build me a momentum trader that catches breakouts on high-volume stocks using RSI, volume spikes, and moving average crossovers.",
  },
  {
    title: "Earnings Analyst",
    description: "Trades the run-up before earnings announcements and rides post-earnings drift. Tracks EPS surprises and guidance changes.",
    prompt:
      "I want an analyst that trades around earnings — catches the run-up before announcements and rides post-earnings momentum.",
  },
  {
    title: "Value Swing Trader",
    description: "Buys oversold dips on quality large-cap stocks when technicals hit extremes. Targets a bounce back to the moving average.",
    prompt:
      "Create a swing trader that uses mean reversion — buys oversold dips on quality large-cap stocks when RSI drops below 30.",
  },
];

// ── Template card that sends prompt into the thread ──────────────────────────

function TemplateCard({ title, description, prompt }: typeof TEMPLATES[number]) {
  const router = useRouter();
  return (
    <button
      onClick={() => {
        router.push(`/analysts/new?prompt=${encodeURIComponent(prompt)}`);
      }}
      className="text-left"
    >
      <Card className="p-4 h-full hover:bg-muted/50 transition-colors cursor-pointer shadow-none ring-0 border">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
          {description}
        </p>
      </Card>
    </button>
  );
}

// ── Empty state — template cards + standalone composer ───────────────────────

function AnalystsEmptyState() {
  return (
    <div className="flex flex-col h-[calc(100dvh-12rem)]">
      {/* Spacer pushes cards toward bottom */}
      <div className="flex-1" />

      {/* Template cards — carousel on mobile, grid on desktop */}
      <div className="mb-4">
        <Carousel opts={{ align: "start" }}>
          <CarouselContent className="-ml-3 sm:grid sm:grid-cols-3">
            {TEMPLATES.map((t) => (
              <CarouselItem key={t.title} className="pl-3 basis-[80%] sm:basis-auto">
                <TemplateCard {...t} />
              </CarouselItem>
            ))}
          </CarouselContent>
        </Carousel>
      </div>

      {/* Standalone entry composer — navigates to /analysts/new on send */}
      <ChatEntryComposer
        targetUrl="/analysts/new"
        features={{
          placeholder: "Describe any strategy, sector, or style…",
        }}
      />
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function AnalystsPageClient({
  analysts,
}: {
  analysts: AnalystListItem[];
}) {
  const router = useRouter();
  const [retireTarget, setRetireTarget] = useState<string | null>(null);
  const [retireLoading, setRetireLoading] = useState(false);

  const targetAnalyst = analysts.find((a) => a.id === retireTarget);

  async function handleRetire() {
    if (!retireTarget) return;
    setRetireLoading(true);
    try {
      const res = await retireAnalyst(retireTarget);
      if (res?.refused) throw new Error(res.refused);
      toast.success("Analyst retired");
      setRetireTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to retire analyst");
    } finally {
      setRetireLoading(false);
      router.refresh();
    }
  }

  if (analysts.length === 0) {
    return (
      <div className="px-4 sm:px-6 py-6 max-w-5xl mx-auto space-y-6">
        <BuilderShowcaseTrigger />
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold">Analysts</h1>
            <BuilderShowcaseButton />
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Describe any industry, sector, or strategy and we&apos;ll build an autonomous trading analyst for you.
          </p>
        </div>
        <AnalystsEmptyState />
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-6 py-6 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Analysts</h1>
        <p className="text-sm text-muted-foreground mt-1">
          AI trading personas that research stocks and place paper trades autonomously
        </p>
      </div>

      {/* grid-auto-rows:1fr — every row takes the height of the tallest card,
          so the New Analyst card (alone on the last row) matches the others
          instead of collapsing to its own content. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [grid-auto-rows:1fr]">
        {analysts.map((analyst) => (
          <AnalystCard key={analyst.id} analyst={analyst} onRetire={setRetireTarget} />
        ))}
        <NewAnalystCard />
      </div>

      <Dialog
        open={!!retireTarget}
        onOpenChange={(open) => { if (!open) setRetireTarget(null); }}
      >
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Retire {targetAnalyst?.name ?? "Analyst"}</DialogTitle>
            <DialogDescription>
              It stops running and is left out of every other run. Its
              watches end and its Paper shares are sold. Its runs, theses,
              trades and Activity are kept. An analyst holding Live shares
              can't be retired until they are sold.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRetireTarget(null)}
              disabled={retireLoading}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleRetire}
              disabled={retireLoading}
              className="gap-2"
            >
              {retireLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {retireLoading ? "Retiring…" : "Retire Analyst"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
