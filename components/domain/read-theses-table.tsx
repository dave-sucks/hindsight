"use client";

/**
 * ReadThesesTable — the theses a call read by name, one stock line each (the line a note or a trigger edit draws):
 * the logo, the ticker, its status (or the trade waiting on it), its situations, the summary in the hover. A click
 * opens the stock. It drew as a card of Activity rows, a second look beside every other line (the owner, Dec 13, 2026).
 */

import { useEffect, useState } from "react";
import type { ThesisCardData } from "@/components/agent/sheets/ThesisSheet";
import { getThesisStatusDisplay } from "@/lib/thesis-status";
import { needsActionFlag } from "@/lib/agent/needs-action-line";
import { tradeLook, type TradeTag } from "@/lib/trade-tag";
import { getOpenProposalTags } from "@/lib/actions/open-proposals.actions";
import { ToolProgressTable } from "@/components/ai-elements/tool-progress";

function situationOf(thesis: ThesisCardData): string {
  const said = thesis.situations ?? [];
  if (said.length > 0) return said.join(" · ");
  const flag = thesis.needs_action ? needsActionFlag(thesis.needs_action) : null;
  return flag ? `${flag.name}${flag.detail ? `: ${flag.detail}` : ""}` : "";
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
  return (
    <div className="space-y-1.5">
      {theses.map((t) => {
        const proposal = t.thesis_id ? proposals[t.thesis_id] ?? null : null;
        const status = proposal ? tradeLook(proposal).label : getThesisStatusDisplay(t.status, t.retired_reason).label;
        return (
          <ToolProgressTable
            key={t.thesis_id ?? `${t.ticker}-${t.direction}`}
            columns={["Status", "Situation"]}
            rows={[{ ticker: t.ticker, cells: [status, situationOf(t)] }]}
            note={t.reasoning_summary?.trim() || undefined}
            onRowClick={() => onRowClick(t)}
          />
        );
      })}
    </div>
  );
}
