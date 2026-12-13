"use client";

/**
 * A trade waiting for the owner, as a card in the chat: the dashboard's trade row (the verb light, the ticker
 * medium, the breathing dot; the price now over the dollars it would make or lose) in the Activity list's card, the
 * reason under the row in the row's own small type, and Reject and Accept at the foot. The row's facts are the
 * trade's row as `get_trades` writes it (`proposalsTable`, lib/agent/proposal-line.ts), read by column name, so the
 * card says what every other reader of the trade is told. It used to draw as that row written out as one line with
 * the two buttons at its end (the owner, Dec 13, 2026).
 */
import { Card } from "@/components/ui/card";
import { StockLogo } from "@/components/StockLogo";
import { StatusDot, TradeRowShell } from "@/components/ui/trade-row";
import { ProposalActions } from "@/components/proposals/ProposalActions";
import { TRADE_DOT } from "@/lib/trade-tag";
import { cn } from "@/lib/utils";
import type { TableRow } from "@/lib/agent/tool-result";

type Cell = TableRow["cells"][number];
const text = (c: Cell | undefined) => (c == null ? "" : typeof c === "string" ? c : c.text);
const tone = (c: Cell | undefined) => (c == null || typeof c === "string" ? undefined : c.tone === "pos" ? "text-positive" : c.tone === "neg" ? "text-negative" : undefined);

export function ProposalCard({
  orderId,
  ticker,
  columns,
  row,
  reason,
  expiresAt,
}: {
  orderId: string;
  ticker: string;
  columns: readonly string[];
  row: TableRow;
  reason?: string | null;
  /** Null on a saved result: the server, not the clock here, says whether the card still waits. */
  expiresAt: string | null;
}) {
  const cell = (name: string) => row.cells[columns.indexOf(name)];
  // "Sell 9 sh": the verb, then the shares, as the dashboard's row says a waiting trade.
  const [verb, ...rest] = text(cell("Trade")).split(" ");
  const shares = rest.join(" ");
  const answer = text(cell("Answer"));
  const proposed = `Proposed ${text(cell("Proposed"))} at ${text(cell("Price then"))}`;
  const now = text(cell("Price now")).replace(/\s*\(.*\)$/, "");
  const dollars = cell("Made, lost or would realize");
  const dash = (s: string) => s === "—" || s === "";
  return (
    <Card className="my-2 max-w-lg gap-0 p-1">
      <TradeRowShell
        leading={<StockLogo ticker={ticker} size="md" />}
        primary={
          <>
            <span className="text-sm font-light text-foreground">{verb}</span>
            <span className="text-sm font-medium">{ticker}</span>
            <StatusDot className={TRADE_DOT.open} label={answer || "Waiting for you"} />
          </>
        }
        secondary={[shares, proposed].filter(Boolean).join(" · ")}
        trailingTop={dash(now) ? undefined : <span className="inline-flex items-center gap-1 text-sm tabular-nums font-light">{now}</span>}
        trailingBottom={dash(text(dollars)) ? undefined : <span className={cn("text-xs font-light tabular-nums", tone(dollars))}>{text(dollars)}</span>}
      />
      {reason?.trim() ? <p className="px-2.5 pt-1 pb-2 text-xs font-light text-muted-foreground">{reason.trim()}</p> : null}
      <div className="flex items-center justify-between gap-2 px-2.5 pb-1.5 pt-1">
        <span className="min-w-0 truncate text-xs text-muted-foreground">{answer}</span>
        <ProposalActions orderId={orderId} expiresAt={expiresAt} accent />
      </div>
    </Card>
  );
}
