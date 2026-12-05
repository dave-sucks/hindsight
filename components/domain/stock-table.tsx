"use client";

/**
 * StockTable: the stock table as an agent is given it (lib/agent/stock-table.ts),
 * column for column: the same two groups (Held, then Watching), each with its
 * own columns in the same order and the same words in every cell. Drawn as
 * the app's stock rows (logo, ticker, then the stock's tag), with the
 * numbers in columns beside them. A row opens the
 * stock's sheet. Wider than its card on most screens: the rows scroll sideways
 * inside it. The note that tells an agent how to read the columns is not drawn.
 */
import { useState } from "react";
import { StockLogo } from "@/components/StockLogo";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { groupsOf, stockCell, type StockColumn, type StockTable as StockTableData, type StockTableRow } from "@/lib/agent/stock-table";

/** Each column's width; the tag takes what is left. */
const WIDTH: Partial<Record<keyof StockTableRow, string>> = {
  ticker: "7rem",
  analyst: "11rem",
  playbook: "9rem",
  industry: "12rem",
  buy: "10rem",
  floor: "10rem",
  sinceWatchPct: "7rem",
  vsSpy3M: "7.5rem",
  offPeakPct: "8rem",
  situations: "minmax(18rem, 1fr)",
  price: "6rem",
  vsSpy1M: "7.5rem",
  offHighPct: "7rem",
  nextReport: "7.5rem",
  waiting: "7rem",
  outlook: "5.5rem",
  conviction: "6rem",
};
const isNumber = (col: StockColumn) => col.kind !== "text";

function Cell({ row, col }: { row: StockTableRow; col: StockColumn }) {
  const value = row[col.key];
  if (col.key === "ticker")
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <StockLogo ticker={row.ticker} size="sm" />
        <span className="font-brand text-sm font-semibold">{row.ticker}</span>
      </span>
    );
  if (col.key === "situations")
    return (
      <span className="flex min-w-0 items-center gap-3 text-xs">
        {row.situations.map((tag) => (
          <span key={tag} className="flex min-w-0 items-center gap-1.5">
            <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-amber-500" />
            <span className="truncate font-medium text-foreground">{tag}</span>
          </span>
        ))}
        {row.situations.length ? null : <span className="text-muted-foreground">—</span>}
      </span>
    );
  const empty = value == null || (Array.isArray(value) && value.length === 0);
  if (!isNumber(col)) return <span className={`truncate text-xs ${empty ? "text-muted-foreground" : "text-foreground"}`}>{stockCell(row, col)}</span>;
  const tone = empty ? "text-muted-foreground" : col.kind === "pct" && col.key !== "weightPct" && typeof value === "number" ? (value > 0 ? "text-positive" : value < 0 ? "text-negative" : "") : "";
  return <span className={`text-right text-sm tabular-nums ${tone}`}>{stockCell(row, col)}</span>;
}

export function StockTable({ table }: { table: StockTableData }) {
  const [open, setOpen] = useState<StockTableRow | null>(null);
  if (table.rows.length === 0) return <p className="text-sm text-muted-foreground">No stocks held or watched.</p>;
  return (
    <>
      <div className="not-prose flex w-full flex-col gap-4">
        {groupsOf(table).map((group) => {
          const grid = { gridTemplateColumns: group.columns.map((c) => WIDTH[c.key] ?? "5rem").join(" ") };
          return (
            <div key={group.label} className="flex flex-col gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {group.label} <span className="tabular-nums">({group.rows.length})</span>
              </span>
              <div className="w-full overflow-x-auto rounded-xl border bg-card p-1">
                <div className="flex min-w-max flex-col gap-1">
                  <div className="grid items-center gap-3 px-2 pb-1 pt-2" style={grid}>
                    {group.columns.map((c) => (
                      <span key={c.key} className={`text-xs font-medium uppercase tracking-wide text-muted-foreground ${isNumber(c) ? "text-right" : ""}`}>
                        {c.label}
                      </span>
                    ))}
                  </div>
                  {group.rows.map((row) => (
                    <div
                      key={row.id ?? `${row.ticker}:${row.analyst ?? ""}`}
                      role={row.id ? "button" : undefined}
                      tabIndex={row.id ? 0 : undefined}
                      onClick={row.id ? () => setOpen(row) : undefined}
                      onKeyDown={
                        row.id
                          ? (e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setOpen(row);
                              }
                            }
                          : undefined
                      }
                      className={`grid items-center gap-3 rounded-md p-2 transition-colors ${row.id ? "cursor-pointer hover:bg-muted/70" : ""}`}
                      style={grid}
                    >
                      {group.columns.map((c) => (
                        <Cell key={c.key} row={row} col={c} />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {open?.id ? <ThesisSheet open onOpenChange={(o) => !o && setOpen(null)} thesis_id={open.id} ticker={open.ticker} direction={null} /> : null}
    </>
  );
}
