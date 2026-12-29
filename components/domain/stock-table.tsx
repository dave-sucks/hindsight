"use client";

/**
 * StockTable: the stock table as an agent is given it (lib/agent/stock-table.ts),
 * in the run page's one table (ToolProgressTable): one row per thesis, Status a
 * column, holdings first, with the agent's columns, labels and words, the
 * numbers first so they show without scrolling (`tableOf`). A row opens the
 * stock's sheet. The note that tells an agent how to read the columns is not
 * drawn.
 *
 * It draws inside a ToolProgress fold (ThesisCardRenderer), as every other
 * list does; the fold's label carries its count ("Reading the theses · 3"),
 * so nothing is said twice above the rows.
 */
import { useState, type ComponentType } from "react";
import { ToolProgressItem, ToolProgressTable } from "@/components/ai-elements/tool-progress";
import type { ThesisCardData } from "@/components/agent/sheets/ThesisSheet";
import { groupsOf, tableOf, type StockTable as StockTableData, type StockTableRow } from "@/lib/agent/stock-table";

export function StockTable({ table, Sheet }: { table: StockTableData; Sheet: ComponentType<ThesisCardData & { open: boolean; onOpenChange: (open: boolean) => void }> }) {
  const [open, setOpen] = useState<StockTableRow | null>(null);
  if (table.rows.length === 0) return <ToolProgressItem>No stocks held or watched.</ToolProgressItem>;
  return (
    <>
      {groupsOf(table).map((group) => (
        <div key={group.label} className="space-y-3">
          <ToolProgressTable
            {...tableOf(group)}
            onRowClick={group.rows.some((r) => r.id) ? (i) => (group.rows[i]?.id ? setOpen(group.rows[i]) : undefined) : undefined}
          />
        </div>
      ))}
      {open?.id ? <Sheet open onOpenChange={(o) => !o && setOpen(null)} thesis_id={open.id} ticker={open.ticker} direction={null} /> : null}
    </>
  );
}
