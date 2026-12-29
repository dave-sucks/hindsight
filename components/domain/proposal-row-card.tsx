"use client";

/**
 * A waiting trade's card, drawn from the reply's own row: the sheet's banner in shape (`TradeBanner`,
 * components/domain/trade-summary.tsx), with what the sheet says elsewhere put on the card: the stock's logo at the
 * left, its price now at the right of the second row. The title row is the dot and "Proposal · Sell 9 shares" with
 * the dollars it would realize at the right; the second row when it was proposed and at what, the price now at the
 * right; the reason muted, two lines until the card is clicked; Reject and Accept at the foot with the answer's state
 * at the right. The facts are the trade's row as `get_trades` writes it (`proposalsTable`,
 * lib/agent/proposal-line.ts), read by column name, so the card says what every other reader of the trade is told.
 */
import { PROPOSAL_COLUMNS } from "@/lib/agent/proposal-line";
import { useState, type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { StockLogo } from "@/components/StockLogo";
import { SectionLabel } from "@/components/domain/section-label";
import { ProposalNote } from "@/components/domain/proposal-note";
import { TRADE_DOT } from "@/lib/trade-tag";
import { cn } from "@/lib/utils";
import type { TableRow } from "@/lib/agent/tool-result";

type Cell = TableRow["cells"][number];
const text = (c: Cell | undefined) => (c == null ? "" : typeof c === "string" ? c : c.text);
const tone = (c: Cell | undefined) => (c == null || typeof c === "string" ? undefined : c.tone === "pos" ? "text-positive" : c.tone === "neg" ? "text-negative" : undefined);
const dash = (s: string) => s === "—" || s === "";

/** "Sell 9 sh" as the sheet's title says it: "Sell 9 shares"; a move stays as written. */
const titleOf = (trade: string) => trade.replace(/^(\w+) (\d+) sh$/, (_, verb, n) => `${verb} ${n} share${n === "1" ? "" : "s"}`);

export function ProposalRowCard({
  orderId,
  ticker,
  columns,
  row,
  reason,
  actions,
}: {
  orderId: string;
  ticker: string;
  columns: readonly string[];
  row: TableRow;
  reason?: string | null;
  /** What answers it, at the foot: Reject and Accept in the app, a link to it from outside. */
  actions: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const cell = (name: string) => row.cells[columns.indexOf(name)];
  const title = `Proposal · ${titleOf(text(cell("Trade")))}`;
  const answer = text(cell("Answer"));
  const then = text(cell("Price then"));
  const proposed = `Proposed ${text(cell("Proposed"))}${dash(then) ? "" : ` at ${then}`}`;
  const now = text(cell("Price now")).replace(/\s*\(.*\)$/, "");
  const dollars = cell(PROPOSAL_COLUMNS[7]);
  return (
    <Card className="group/banner my-2 max-w-lg cursor-pointer gap-0.5 rounded-lg bg-muted/40 p-3" onClick={() => setExpanded((v) => !v)}>
      <div className="flex gap-3">
        <StockLogo ticker={ticker} size="md" className="mt-0.5" />
        <div className="min-w-0 flex-1">
          {/* The title row: the dot and the trade at the left, the dollars at the right at the title's own size. */}
          <SectionLabel size="sm" action={dash(text(dollars)) ? undefined : <span className={cn("text-sm tabular-nums", tone(dollars))}>{text(dollars)}</span>}>
            <span className="inline-flex items-center gap-2">
              <span className={cn("size-2 shrink-0 rounded-full", TRADE_DOT.open)} />
              <span className="shimmer-text">{title}</span>
            </span>
          </SectionLabel>
          {/* The line: when it was proposed and at what, the price now at its right. */}
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate text-base tabular-nums">
              <span className="text-muted-foreground">{ticker}</span> · {proposed}
            </p>
            {dash(now) ? null : <span className="shrink-0 text-base tabular-nums">{now}</span>}
          </div>
          {reason?.trim() ? (
            <div className="pt-2">
              <ProposalNote orderId={orderId} reason={reason} writing={false} expanded={expanded} muted />
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2 pt-2" onClick={(e) => e.stopPropagation()}>
            {actions}
            {answer ? <span className="min-w-0 truncate text-right text-[10px] text-muted-foreground tabular-nums">{answer}</span> : null}
          </div>
        </div>
      </div>
    </Card>
  );
}
