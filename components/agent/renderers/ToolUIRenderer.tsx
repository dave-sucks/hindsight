"use client";

/**
 * ToolUIRenderer — ui: "tool-ui"
 *
 * The ONE generic renderer. Every list-shaped tool (morning brief, signals,
 * stock data, earnings, options flow, SEC filings, market context, artifact
 * reads, web search, trades, watchlist edits, knowledge library, inbox stats,
 * run completion, etc.) routes here.
 *
 * Contract: tool returns `data.items: ToolUIItem[]`. This renderer wraps
 * them in a collapsible ToolProgress, mapping each item to either
 * ToolProgressTickerItem or ToolProgressItem based on its kind. Tool
 * sources (favicon chips) render below.
 *
 * Legacy-compat: for tool results that predate this consolidation, falls
 * back to deriving items from `data.tickers[]` (old ticker-row shape) or
 * rendering `data.content` as a single generic item. Do NOT lean on this
 * fallback for new tools — set `data.items` explicitly.
 */

import { StockRow, StockRows } from "@/components/domain/stock-row";
import { actedOn, itemCount, type ToolResult, type ToolUIItem } from "@/lib/agent/tool-result";
import { getTradeStatusDisplay } from "@/lib/trade-status";
import {
  ToolProgress,
  ToolProgressHeader,
  ToolProgressContent,
  ToolProgressItem,
  ToolProgressTickerItem,
  ToolProgressTable,
} from "@/components/ai-elements/tool-progress";
import { ReadLineIcon, toolIcon, writes } from "@/components/agent/tool-icon";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { useState } from "react";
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
export function headerIcon(toolName: string) {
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

type TableItem = Extract<ToolUIItem, { kind: "table" }>;

/**
 * A reply that is a sentence or two and one stock's row: the row, led by the sentence's first clause with the stock's
 * own name taken out ("Note saved on GEV." → "Note saved"); the whole reply goes in the row's hover when it says more.
 */
export function actedOnOneStock(items: readonly ToolUIItem[]): { ticker: string; lead: string; detail?: string; status?: string; price?: number; dayPct?: number } | null {
  const tables = items.filter((it): it is TableItem => it.kind === "table");
  const texts = items.filter((it) => it.kind === "generic" && !it.link && it.text);
  if (tables.length !== 1 || texts.length === 0 || tables.length + texts.length !== items.length) return null;
  const table = tables[0];
  const ticker = table.rows.length === 1 ? table.rows[0].ticker : undefined;
  if (!ticker) return null;
  const whole = texts.map((t) => (t.kind === "generic" ? t.text : "")).join(" ").trim();
  const first = whole.split(/(?<=\.)\s/)[0].replace(/\.$/, "");
  const lead = first.replace(new RegExp(`\\s+(?:on|for|to)\\s+\\$?${ticker}\\b`, "i"), "").trim();
  const rest = whole.slice(first.length).replace(/^\.\s*/, "").trim();
  const cellOf = (...names: string[]) => {
    const at = table.columns.findIndex((c) => names.includes(c));
    const cell = at >= 0 ? table.rows[0].cells[at] : undefined;
    return (typeof cell === "string" ? cell : cell?.text) || undefined;
  };
  const num = (text?: string) => {
    const n = text ? Number.parseFloat(text.replace(/[$,%+]/g, "")) : Number.NaN;
    return Number.isFinite(n) ? n : undefined;
  };
  return { ticker, lead, detail: rest || undefined, status: cellOf("Status", "Ours"), price: num(cellOf("Price")), dayPct: num(cellOf("Day")) };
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
import { ProposalActions } from "@/components/proposals/ProposalActions";
import { ProposalCard } from "@/components/domain/proposal-card";

interface Props {
  toolName: string;
  args?: Record<string, unknown>;
  result: Extract<ToolResult, { ok: true }>;
  loading: boolean;
  /** When true, render flat rows only — the group supplies the ToolProgress wrapper */
  inGroup?: boolean;
}

type LegacyTicker = { ticker: string; tag?: string; summary?: string; text?: string };

export function deriveItems(
  data: Record<string, unknown> | null,
  args: Record<string, unknown> | undefined,
  summary: string,
): ToolUIItem[] {
  if (!data) return [];

  // Preferred path: tool already returns the canonical items array
  if (Array.isArray(data.items)) return data.items as ToolUIItem[];

  // Legacy replay path: { tickers: [{ticker, tag, summary}] }
  if (Array.isArray(data.tickers)) {
    const tickers = data.tickers as LegacyTicker[];
    return tickers.map((t) => ({
      kind: "ticker" as const,
      ticker: t.ticker,
      tag: t.tag,
      text: t.text ?? t.summary ?? "",
    }));
  }

  // Legacy replay path: { content: "..." } (old GenericRenderer)
  if (typeof data.content === "string" && data.content.trim()) {
    return [{ kind: "generic", text: data.content }];
  }

  // Legacy single-ticker callsites (old TickerRenderer fallback)
  if (typeof args?.ticker === "string" && summary) {
    return [
      {
        kind: "ticker" as const,
        ticker: args.ticker as string,
        text: summary,
      },
    ];
  }

  return [];
}

export function ToolUIRenderer({ toolName, args, result, loading, inGroup }: Props) {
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
  const stockLine = loading ? null : actedOnOneStock(items);
  if (stockLine) {
    const did = stockLine.detail ? `${stockLine.lead}: ${stockLine.detail}` : stockLine.lead;
    const line = (
      <StockRow
        ticker={stockLine.ticker}
        status={stockLine.status}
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

  const rows =
    items.length > 0
      ? items.map((it, i) => {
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
            return <ProposalCard key={i} orderId={it.orderId} ticker={it.ticker} columns={it.columns ?? []} row={it.rows[0]} reason={it.rationale} expiresAt={null} />;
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
                trailing={<ProposalActions orderId={it.orderId} />}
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
