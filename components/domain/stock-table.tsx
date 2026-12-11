"use client";

/**
 * StockTable: the stock table as an agent is given it (lib/agent/stock-table.ts),
 * in the run page's one table (ToolProgressTable): the same two groups (Held,
 * then Watching), each with the agent's columns, labels and words, the numbers
 * first so they show without scrolling (`tableOf`). A group of one stock is
 * one line. A row opens the stock's sheet. The note that tells an agent how
 * to read the columns is not drawn.
 *
 * It draws inside a ToolProgress fold (ThesisCardRenderer), as every other
 * list does: each group is a plain row with its name and count ("Held · 3"),
 * then its table, the way a screen's first line sits above its rows.
 */
import { useState } from "react";
import { ToolProgressItem, ToolProgressTable } from "@/components/ai-elements/tool-progress";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { groupsOf, tableOf, type StockTable as StockTableData, type StockTableRow } from "@/lib/agent/stock-table";

export function StockTable({ table }: { table: StockTableData }) {
  const [open, setOpen] = useState<StockTableRow | null>(null);
  if (table.rows.length === 0) return <ToolProgressItem>No stocks held or watched.</ToolProgressItem>;
  return (
    <>
      {groupsOf(table).map((group) => (
        <div key={group.label} className="space-y-3">
          <ToolProgressItem>{`${group.label} · ${group.rows.length}`}</ToolProgressItem>
          <ToolProgressTable
            {...tableOf(group)}
            onRowClick={group.rows.some((r) => r.id) ? (i) => (group.rows[i]?.id ? setOpen(group.rows[i]) : undefined) : undefined}
          />
        </div>
      ))}
      {open?.id ? <ThesisSheet open onOpenChange={(o) => !o && setOpen(null)} thesis_id={open.id} ticker={open.ticker} direction={null} /> : null}
    </>
  );
}
