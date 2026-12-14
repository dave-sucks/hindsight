"use client";

/**
 * The fallback, drawn from the reply's own row: the sheet's banner in shape (`TradeBanner`,
 * components/domain/trade-summary.tsx), with what the sheet says elsewhere put on the card: the stock's logo at the
 * left, its price now at the right of the second row. The title row is the dot and "Proposal · Sell 9 shares" with
 * the dollars it would realize at the right; the second row when it was proposed and at what, the price now at the
 * right; the reason muted, two lines until the card is clicked; Reject and Accept at the foot with the answer's state
 * at the right. The facts are the trade's row as `get_trades` writes it (`proposalsTable`,
 * lib/agent/proposal-line.ts), read by column name, so the card says what every other reader of the trade is told.
 */
import { PROPOSAL_COLUMNS } from "@/lib/agent/proposal-line";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { StockLogo } from "@/components/StockLogo";
import { SectionLabel } from "@/components/domain/section-label";
import { ProposalNote } from "@/components/domain/proposal-note";
import { ProposalActions } from "@/components/proposals/ProposalActions";
import { TRADE_DOT } from "@/lib/trade-tag";
import { cn } from "@/lib/utils";
import type { TableRow } from "@/lib/agent/tool-result";
import { Skeleton } from "@/components/ui/skeleton";
import { StockRow } from "@/components/domain/thesis-header";
import { TradeSummary } from "@/components/domain/trade-summary";
import { formatCurrency } from "@/lib/format";
import type { QuoteResponse, ThesisDossier } from "@/lib/types/thesis-sheet";

type Cell = TableRow["cells"][number];
const text = (c: Cell | undefined) => (c == null ? "" : typeof c === "string" ? c : c.text);
const tone = (c: Cell | undefined) => (c == null || typeof c === "string" ? undefined : c.tone === "pos" ? "text-positive" : c.tone === "neg" ? "text-negative" : undefined);
const dash = (s: string) => s === "—" || s === "";

/** "Sell 9 sh" as the sheet's title says it: "Sell 9 shares"; a move stays as written. */
const titleOf = (trade: string) => trade.replace(/^(\w+) (\d+) sh$/, (_, verb, n) => `${verb} ${n} share${n === "1" ? "" : "s"}`);

function RowCard({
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
            <ProposalActions orderId={orderId} expiresAt={expiresAt} accent />
            {answer ? <span className="min-w-0 truncate text-right text-[10px] text-muted-foreground tabular-nums">{answer}</span> : null}
          </div>
        </div>
      </div>
    </Card>
  );
}

type Props = Parameters<typeof RowCard>[0];

/**
 * A trade waiting for the owner, as a card in the chat: the thesis sheet's own proposal banner (`TradeSummary`,
 * look "banner", fed exactly as the sheet feeds it), with one row above it, ruled off, that names the stock: its
 * logo and name, its price now at the right; the sheet says those above its banner (the owner, Dec 13, 2026). The
 * card reads its thesis live, so it says what the sheet says now. A trade that no longer waits, or a thesis that
 * can't be read, draws from the reply's own row instead (`RowCard`), its answer the server's.
 */
export function ProposalCard(props: Props) {
  const { orderId, ticker } = props;
  const [read, setRead] = useState<{ state: ThesisDossier; quote: QuoteResponse | null } | "none" | null>(null);
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const ctx = (await fetch(`/api/proposals/${orderId}`).then((r) => (r.ok ? r.json() : null))) as { thesisId?: string | null } | null;
        const id = ctx?.thesisId;
        if (!id) throw new Error("no thesis");
        const [state, quote] = await Promise.all([
          fetch(`/api/theses/${id}`).then((r) => (r.ok ? (r.json() as Promise<ThesisDossier>) : Promise.reject(new Error(String(r.status))))),
          fetch(`/api/theses/${id}/quote`).then((r) => (r.ok ? (r.json() as Promise<QuoteResponse>) : null)).catch(() => null),
        ]);
        if (!off) setRead({ state, quote });
      } catch {
        if (!off) setRead("none");
      }
    })();
    return () => {
      off = true;
    };
  }, [orderId]);

  if (read === null) return <Skeleton className="my-2 h-40 w-full max-w-lg rounded-lg" />;
  const position = read === "none" ? null : read.state.position;
  const pp = position?.pendingProposal ?? null;
  if (read === "none" || !position || pp?.orderId !== orderId) return <RowCard {...props} />;
  const { state, quote } = read;
  const price = quote?.currentPrice ?? null;
  return (
    <div className="my-2 max-w-lg">
      <TradeSummary
        look="banner"
        position={position}
        pnl={quote?.positionPnl ?? null}
        pendingProposal={pp}
        direction={state.direction === "LONG" || state.direction === "SHORT" ? state.direction : null}
        trades={state.trades ?? null}
        ticker={ticker}
        analystId={state.analystId}
        fills={state.fills ?? []}
        header={
          <StockRow
            ticker={ticker}
            displayName={quote?.companyName ?? ticker}
            href={null}
            trailing={price != null ? <span className="text-lg font-normal tabular-nums">{formatCurrency(price)}</span> : undefined}
          />
        }
      />
    </div>
  );
}
