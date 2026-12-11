"use client";

/**
 * ReadThesesTable — render get_theses results as rows, laid out like the
 * book's Activity (components/domain/account-activity.tsx): ticker, one
 * badge, one line of text.
 *
 * The badge is the stock's status (Holding / Watching / …), or, while a
 * trade waits for the owner's answer on it, that trade ("Proposal · Buy",
 * lib/trade-tag.ts). The proposals are read live, so a finished run shows
 * what is waiting now. The line is the stock's situations, then its summary.
 * The hover card promotes the same data into a wider preview.
 */

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { cn } from "@/lib/utils";
import { StockLogo } from "@/components/StockLogo";
import type { ThesisCardData } from "@/components/agent/sheets/ThesisSheet";
import { getThesisStatusDisplay } from "@/lib/thesis-status";
import { needsActionFlag } from "@/lib/agent/needs-action-line";
import { ACTIVITY_ROW } from "@/components/domain/account-activity";
import { TradeBadge } from "@/components/domain/trade-badge";
import type { TradeTag } from "@/lib/trade-tag";
import { getOpenProposalTags } from "@/lib/actions/open-proposals.actions";

// ─── Row ─────────────────────────────────────────────────────────────────────

function ThesisReadRow({
  thesis,
  proposal,
  onClick,
}: {
  thesis: ThesisCardData;
  proposal: TradeTag | null;
  onClick: () => void;
}) {
  const status = getThesisStatusDisplay(thesis.status, thesis.retired_reason);
  const summary = thesis.reasoning_summary?.trim() || "—";
  const needsAction = thesis.needs_action ?? null;
  const flag = needsAction ? needsActionFlag(needsAction) : null;
  // The situations in their one wording; a run saved before they rode on the card falls back to the flag.
  const said = thesis.situations ?? [];
  const situation = said.length > 0 ? said.join(" · ") : flag ? `${flag.name}${flag.detail ? `: ${flag.detail}` : ""}` : null;
  // A waiting trade says what the situation would have ("Possible buy"), so its badge stands alone.
  const line = situation && !proposal ? `${situation}. ${summary}` : summary;
  const badge = proposal ? (
    <TradeBadge tag={proposal} />
  ) : (
    <Badge variant="status">
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", status.dotClass)} />
      {status.label}
    </Badge>
  );

  return (
    <HoverCard>
      <HoverCardTrigger
        render={<button type="button" onClick={onClick} className={ACTIVITY_ROW} />}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <StockLogo ticker={thesis.ticker} size="sm" />
          <span className="text-sm font-semibold font-brand truncate">{thesis.ticker}</span>
        </span>
        <span className="min-w-0 overflow-hidden">{badge}</span>
        <span className="min-w-0 text-xs text-muted-foreground tabular-nums truncate">{line}</span>
      </HoverCardTrigger>
      <HoverCardContent side="top" align="start" className="w-72">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <StockLogo ticker={thesis.ticker} size="md" />
            <div className="text-base font-semibold font-brand">{thesis.ticker}</div>
          </div>
          <div className="flex items-center gap-2">
            {badge}
            {thesis.direction ? (
              <span className="text-xs text-muted-foreground">{thesis.direction}</span>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground line-clamp-6">{line}</p>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}

/** The trade waiting on each thesis, read once per table; none while it loads or if the read fails. */
function useOpenProposals(theses: ThesisCardData[]): Record<string, TradeTag> {
  const [tags, setTags] = useState<Record<string, TradeTag>>({});
  const key = theses.map((t) => t.thesis_id ?? "").join(",");
  useEffect(() => {
    const ids = key.split(",").filter(Boolean);
    if (ids.length === 0) return;
    let live = true;
    getOpenProposalTags(ids)
      .then((r) => { if (live) setTags(r); })
      .catch(() => {});
    return () => { live = false; };
  }, [key]);
  return tags;
}

// ─── ReadThesesTable ─────────────────────────────────────────────────────────

export type ReadThesesTableProps = {
  theses: ThesisCardData[];
  onRowClick: (thesis: ThesisCardData) => void;
};

export function ReadThesesTable({ theses, onRowClick }: ReadThesesTableProps) {
  const proposals = useOpenProposals(theses);
  // The Card as it comes, at its small size: the rows' spacing sits on the div inside it.
  return (
    <Card size="sm">
      <CardContent>
        <div className="flex flex-col gap-1">
          {theses.map((t) => (
            <ThesisReadRow
              key={t.thesis_id ?? `${t.ticker}-${t.direction}`}
              thesis={t}
              proposal={t.thesis_id ? proposals[t.thesis_id] ?? null : null}
              onClick={() => onRowClick(t)}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
