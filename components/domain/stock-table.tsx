"use client";

/**
 * StockTable: the stock table as an agent is given it (lib/agent/stock-table.ts),
 * in the run page's one table (ToolProgressTable): the same two groups (Held,
 * then Watching), each with the agent's columns, labels and words, the numbers
 * first so they show without scrolling (`tableOf`). A group of one stock is
 * one line. A row opens the stock's sheet. The note that tells an agent how
 * to read the columns is not drawn.
 */
import { useState } from "react";
import { ToolProgressTable } from "@/components/ai-elements/tool-progress";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { groupsOf, tableOf, type StockTable as StockTableData, type StockTableRow } from "@/lib/agent/stock-table";

export function StockTable({ table }: { table: StockTableData }) {
  const [open, setOpen] = useState<StockTableRow | null>(null);
  if (table.rows.length === 0) return <p className="text-sm text-muted-foreground">No stocks held or watched.</p>;
  return (
    <>
      <div className="not-prose flex w-full flex-col gap-4">
        {groupsOf(table).map((group) => (
          <div key={group.label} className="flex flex-col gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {group.label} <span className="tabular-nums">({group.rows.length})</span>
            </span>
            <ToolProgressTable
              {...tableOf(group)}
              onRowClick={group.rows.some((r) => r.id) ? (i) => (group.rows[i]?.id ? setOpen(group.rows[i]) : undefined) : undefined}
            />
          </div>
        ))}
      </div>
      {open?.id ? <ThesisSheet open onOpenChange={(o) => !o && setOpen(null)} thesis_id={open.id} ticker={open.ticker} direction={null} /> : null}
    </>
  );
}
