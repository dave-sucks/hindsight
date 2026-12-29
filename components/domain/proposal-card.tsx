"use client";

import { useEffect, useState } from "react";
import { ProposalRowCard } from "@/components/domain/proposal-row-card";
import { ProposalActions } from "@/components/proposals/ProposalActions";
import { Skeleton } from "@/components/ui/skeleton";
import { StockRow } from "@/components/domain/thesis-parts";
import { TradeSummary } from "@/components/domain/trade-summary";
import { formatCurrency } from "@/lib/format";
import type { QuoteResponse, ThesisDossier } from "@/lib/types/thesis-sheet";

type Props = Omit<Parameters<typeof ProposalRowCard>[0], "actions"> & {
  /** Null on a saved result: the server, not the clock here, says whether the card still waits. */
  expiresAt: string | null;
};

/**
 * A trade waiting for the owner, as a card in the chat: the thesis sheet's own proposal banner (`TradeSummary`,
 * look "banner", fed exactly as the sheet feeds it), with one row above it, ruled off, that names the stock: its
 * logo and name, its price now at the right; the sheet says those above its banner (the owner, Dec 13, 2026). The
 * card reads its thesis live, so it says what the sheet says now. A trade that no longer waits, or a thesis that
 * can't be read, draws from the reply's own row instead (`ProposalRowCard`), its answer the server's.
 */
export function ProposalCard(props: Props) {
  const { expiresAt, ...card } = props;
  const { orderId, ticker } = card;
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
  if (read === "none" || !position || pp?.orderId !== orderId) return <ProposalRowCard {...card} actions={<ProposalActions orderId={orderId} expiresAt={expiresAt} accent />} />;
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
