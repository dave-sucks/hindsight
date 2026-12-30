"use client";

/**
 * ToolRows: what ToolUIRenderer draws, from a tool's result alone. The one thing in it that needs the app is a waiting
 * trade's answer, so whoever draws it hands that in: the run page (ToolUIRenderer) its Reject and Accept, the view in
 * ChatGPT and Claude (mcp-views/) a link to them.
 */

import { StockRow, StockRows } from "@/components/domain/stock-row";
import { actedOn, itemCount, type TableRow, type ToolResult } from "@/lib/agent/tool-result";
import { actedOnOneStock, deriveItems } from "@/lib/agent/tool-call-blocks";
import { getTradeStatusDisplay } from "@/lib/trade-status";
import {
  ToolProgress,
  ToolProgressHeader,
  ToolProgressContent,
  ToolProgressItem,
  ToolProgressTickerItem,
  ToolProgressTable,
} from "@/components/ai-elements/tool-progress";
import { ReadLineIcon, toolIcon } from "@/components/agent/tool-icon";
import { writes } from "@/lib/agent/tool-writes";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { useState, type ComponentType } from "react";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

/**
 * The header icon, and there is only one of them.
 *
 * It marks a CATEGORY, not a tool: `web_search` is the only call that leaves
 * the system. Everything else reads our own data, and an icon per tool would
 * be a thing to maintain for every tool added, saying nothing.
 */
function headerIcon(toolName: string) {
  return toolIcon(toolName);
}

/**
 * Something with a page of its own that a call read (a playbook, a past write-up): one line that does not open, its
 * first lines on hover and a click to its page. Its whole text is the model's, not the chat's.
 */
function ReferenceLine({ icon: Icon, label, text, link }: { icon: typeof ReadLineIcon; label: string; text: string; link: { href: string; label: string } }) {
  return (
    <div className="not-prose my-1">
      <HoverCard>
        <HoverCardTrigger render={<Link href={link.href} className="inline-flex items-center gap-1.5 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground" />}>
          <Icon className="size-3.5 shrink-0" />
          <span>{label}</span>
        </HoverCardTrigger>
        <HoverCardContent side="bottom" align="start" className="w-96">
          <div className="space-y-2">
            <p className="line-clamp-6 text-sm text-muted-foreground">{text}</p>
            <Link href={link.href} className="text-sm text-foreground underline-offset-4 hover:underline">
              {link.label}
            </Link>
          </div>
        </HoverCardContent>
      </HoverCard>
    </div>
  );
}

/** A row's text past four lines: the four, and a click for the rest. */
function Clamped({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className={cn("block cursor-pointer", !open && "line-clamp-4")} onClick={() => setOpen((v) => !v)} title={open ? "Show less" : "Show all"}>
      {text}
    </span>
  );
}
import {
  extractToolSources,
  SourceChips,
} from "@/components/assistant-ui/tool-uis/tool-ui-shared";

/** A waiting trade, as the place it is drawn in answers it. */
export interface ProposalShell {
  /** The trade's card. */
  Card: ComponentType<{ orderId: string; ticker: string; columns: readonly string[]; row: TableRow; reason?: string | null; expiresAt: string | null }>;
  /** What answers it at the end of an older card's line. */
  Answer: ComponentType<{ orderId: string; ticker: string }>;
}

export interface ToolRowsProps {
  toolName: string;
  args?: Record<string, unknown>;
  result: Extract<ToolResult, { ok: true }>;
  loading: boolean;
  /** When true, render flat rows only — the group supplies the ToolProgress wrapper */
  inGroup?: boolean;
}

export function ToolRows({ toolName, args, result, loading, inGroup, proposal }: ToolRowsProps & { proposal: ProposalShell }) {
  const router = useRouter();
  const data = result.data as Record<string, unknown> | null;
  const items = deriveItems(data, args, result.summary);

  // A row you act on (a trade card, a suggested chat) starts open; a read
  // folds, with how many stocks or trades it lists in its label. The tool's
  // own name stands in while a call runs, never a cut summary.
  const open = actedOn(items);
  const count = itemCount(items);
  const name = result.progressLabel || TOOL_LABELS[toolName] || humanizeToolName(toolName);
  const label = !open && !loading && count > 1 ? `${name} · ${count}` : name;
  // A table, a trade card or a stock's row is shown, never behind the fold (the owner, Dec 13, 2026); reads of text fold.
  const shown = open || items.some((it) => it.kind === "table" || it.kind === "proposal");
  const only = items.length === 1 ? items[0] : null;
  if (!loading && !inGroup && !writes(toolName) && only?.kind === "generic" && only.link && only.text) {
    return <ReferenceLine icon={ReadLineIcon} label={name} text={only.text} link={only.link} />;
  }
  // A call that did one thing to one stock (a note saved, a conviction set, a trigger edit refused) is that stock's
  // line, led by what it did: one line, not a fold with a sentence and the stock under it (the owner, Dec 13, 2026).
  // Its status is left to the reads: what an action did, a change of status included, is its sentence (the owner, Dec 18, 2026).
  const stockLine = loading ? null : actedOnOneStock(items);
  if (stockLine) {
    const did = stockLine.detail ? `${stockLine.lead}: ${stockLine.detail}` : stockLine.lead;
    const line = (
      <StockRow
        ticker={stockLine.ticker}
        dot={null}
        text={did}
        note={stockLine.detail ?? null}
        price={stockLine.price}
        hoverPrice
        dayPct={stockLine.dayPct}
        onClick={() => router.push(`/stocks/${stockLine.ticker}`)}
      />
    );
    if (inGroup) return line;
    // Alone, it has the parent a run of them has: its label and the count, the row shown (the owner, Dec 14, 2026).
    return (
      <ToolProgress defaultOpen>
        <ToolProgressHeader loading={false}>{`${name} · 1`}</ToolProgressHeader>
        <ToolProgressContent>
          <StockRows>{line}</StockRows>
        </ToolProgressContent>
      </ToolProgress>
    );
  }

  const rawResult = { ...(data ?? {}), _sources: result.sources };
  const sources = loading
    ? []
    : extractToolSources(rawResult as Record<string, unknown>);

  // A line the header already says (a single web search's words) isn't drawn again above its pages.
  const drawn = inGroup || !sources.length ? items : items.filter((it) => !(it.kind === "generic" && !it.link && it.text && label.includes(it.text)));

  const rows =
    items.length > 0
      ? drawn.map((it, i) => {
          if (it.kind === "ticker") {
            return (
              <ToolProgressTickerItem
                key={i}
                ticker={it.ticker}
                tag={it.tag}
                actionIcon={it.actionIcon}
              >
                {it.text}
              </ToolProgressTickerItem>
            );
          }
          if (it.kind === "proposal" && it.rows?.length) {
            // The trade's row as get_trades writes it (proposalsTable), drawn as
            // the dashboard's trade card with Reject and Accept at its foot. Its
            // answer is the one the reply read; the click is the server's truth
            // now. No expiresAt on purpose: this renders PERSISTED tool results,
            // so a proposal approved after this run would mislabel as lapsed.
            return <proposal.Card key={i} orderId={it.orderId} ticker={it.ticker} columns={it.columns ?? []} row={it.rows[0]} reason={it.rationale} expiresAt={null} />;
          }
          if (it.kind === "proposal") {
            // A card stored before the trade's row was put on it: a run saved
            // before ER-150, whose card may still wait for an answer, so it keeps
            // its Approve and Reject. No trade is made in a dry run, so none
            // draws here. See docs/plans/TRADE_AS_PROPOSAL.md §6.1.
            const verb =
              it.action === "BUY"
                ? "Buy"
                : it.action === "SELL"
                  ? "Sell"
                  : it.action === "CLOSE"
                    ? "Close"
                    : "Trim";
            const sizeStr =
              it.shares != null && it.estimatedPrice != null
                ? `${verb} ${it.shares} @ $${it.estimatedPrice.toFixed(2)}`
                : it.estimatedCost != null
                  ? `${verb} $${Math.round(it.estimatedCost).toLocaleString()}`
                  : verb;
            return (
              <ToolProgressTable
                key={i}
                // Unlabelled: the line reads "Buy 10 @ $100.00 · Pending".
                columns={["", ""]}
                rows={[{ ticker: it.ticker, cells: [sizeStr, getTradeStatusDisplay("PENDING").label] }]}
                actionIcon={it.action === "BUY" ? "buy" : "sell"}
                // No expiresAt on purpose: this renders PERSISTED tool
                // results, so a proposal approved after this run would
                // mislabel as "Expired". Click-time server truth (toast)
                // stays accurate on this surface.
                trailing={<proposal.Answer orderId={it.orderId} ticker={it.ticker} />}
              />
            );
          }
          if (it.kind === "table") {
            return (
              <ToolProgressTable
                key={i}
                columns={it.columns}
                align={it.align}
                rows={it.rows}
              />
            );
          }
          if (!it.text) return null;
          // A row with a link is something you act on (a suggested chat): a card, its text and its button at the foot,
          // as the trade card is.
          if (it.link) {
            return (
              <Card key={i} size="sm">
                <CardContent>
                  <Clamped text={it.text} />
                </CardContent>
                <CardFooter>
                  <Button variant="outline" size="sm" nativeButton={false} render={<Link href={it.link.href} />}>
                    {it.link.label}
                  </Button>
                </CardFooter>
              </Card>
            );
          }
          return (
            <ToolProgressItem key={i}>
              <Clamped text={it.text} />
            </ToolProgressItem>
          );
        })
      : // A running call has no result yet, so there is nothing to summarise.
        // Rendering the empty summary anyway drew a bullet with no text beside
        // it for the whole call — the stray dots under a tool row.
        result.summary
        ? [<ToolProgressItem key="fallback">{result.summary}</ToolProgressItem>]
        : [];

  // Inside a group the chips are the GROUP's: seven sibling calls to the same
  // vendor printed seven identical "finnhub.io +1" rows, one under each line.
  // ToolCallGroup renders the union once at the end.
  if (inGroup) {
    return <>{rows}</>;
  }

  return (
    <ToolProgress defaultOpen={shown}>
      <ToolProgressHeader loading={loading} icon={headerIcon(toolName)}>
        {label}
      </ToolProgressHeader>
      <ToolProgressContent>
        {rows}
        <SourceChips sources={sources} />
      </ToolProgressContent>
    </ToolProgress>
  );
}

/**
 * Tool-specific header labels — shown when a tool doesn't supply its own
 * progressLabel. Keep these short; the per-tool progressLabel is preferred.
 */
/** "get_analysts" → "Get analysts" — the last-resort header. */
function humanizeToolName(toolName: string): string {
  const words = toolName.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Working";
}

const TOOL_LABELS: Record<string, string> = {
  web_search: "Searching the web",
};
