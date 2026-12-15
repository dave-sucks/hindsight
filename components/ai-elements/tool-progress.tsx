"use client";

/**
 * ToolProgress — simplified tool execution display.
 * One level of collapse. Flat dot lists. No per-item icons.
 */

import { Fragment, memo, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format";
import { StockLogo } from "@/components/StockLogo";
import { StatusDot } from "@/components/ui/trade-row";
import { TRADE_DOT } from "@/lib/trade-tag";
import { getTradeStatusDisplay } from "@/lib/trade-status";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import {
  ChevronRightIcon,
} from "lucide-react";

// ── Action icon overlay (used by ToolProgressTickerItem for action tools) ──

export type TickerActionIcon =
  | "buy"
  | "sell"
  | "watch"
  | "unwatch"
  | "closed-win"
  | "closed-loss"
  | "failed";


// ── ToolProgress (root) ────────────────────────────────────────────────────

export type ToolProgressProps = ComponentProps<"div"> & {
  defaultOpen?: boolean;
};

export const ToolProgress = memo(
  ({ className, defaultOpen = false, children, ...props }: ToolProgressProps) => {
    const [open, setOpen] = useState(defaultOpen);
    // A row that mounted while its call ran opens when its result turns out
    // to be one you act on (a trade card arriving after the call started).
    useEffect(() => {
      if (defaultOpen) setOpen(true);
    }, [defaultOpen]);

    return (
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className={cn("not-prose w-full my-1", className)} data-open={open || undefined} {...props}>
          {children}
        </div>
      </Collapsible>
    );
  }
);
ToolProgress.displayName = "ToolProgress";

// ── Header (inline — chevron right after text) ─────────────────────────────

export type ToolProgressHeaderProps = ComponentProps<typeof CollapsibleTrigger> & {
  /** Accepted for API compatibility; the header no longer renders its own
   *  spinner — the global breathing dot on the running assistant message is
   *  the single source of progress. */
  loading?: boolean;
  icon?: React.ComponentType<{ className?: string }>;
};

// The trigger takes no classes of its own (CLAUDE.md): the look sits on the
// label inside it, and `className` lands there too.
export const ToolProgressHeader = memo(
  ({ className, loading: _loading, icon: Icon, children, ...props }: ToolProgressHeaderProps) => (
    <CollapsibleTrigger {...props}>
      <span
        className={cn(
          "inline-flex items-center gap-1.5 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground",
          className
        )}
      >
        {Icon && <Icon className="size-3.5 shrink-0" />}
        <span>{children}</span>
        <ChevronRightIcon className="size-3 transition-transform [[data-open]_&]:rotate-90" />
      </span>
    </CollapsibleTrigger>
  )
);
ToolProgressHeader.displayName = "ToolProgressHeader";

// ── Table ──────────────────────────────────────────────────────────────────
// The one table on the run page: every list of stocks or trades (the stocks
// given at the start, the screen, the movers, the earnings, the proposals, the
// closed trades and the record) draws here. Rows that all carry the same
// fields, lined up; the alternative is what this replaced, the same facts
// written as a sentence a row, with nothing in the same place twice.
//
// Many rows draw as the grid. One row draws as one line in the look of a
// proposal's row (logo, ticker, then its cells inline, each after its
// column's label): a grid of one row is a header and a row of empty space.
//
// It knows nothing about what the columns are: the tool's writer declares
// them, with the labels the model reads. The shadcn parts take no classes of
// their own; alignment, figures and colour sit on the text inside each cell.

export type ToolProgressTableCell = string | { text: string; tone?: "pos" | "neg" };

export type ToolProgressTableProps = {
  columns: readonly string[];
  /** Column indexes to right-align, so numbers stack. */
  align?: readonly number[];
  rows: ReadonlyArray<{
    ticker?: string;
    cells: ReadonlyArray<ToolProgressTableCell>;
    /** The mark on the row's logo (a buy's plus, a sale's minus), as the tool's writer sets it. */
    actionIcon?: TickerActionIcon;
  }>;
  /** A row that opens something (a stock's sheet): called with its index. */
  onRowClick?: (index: number) => void;
  /** One row only: what ends its line (a proposal's Approve and Decline). */
  trailing?: ReactNode;
  /** One row only: the mark on its logo, when its row carries none. */
  actionIcon?: TickerActionIcon;
  /** One row only: what the call did, said before the cells ("Note saved"). */
  lead?: string;
  /** One row only: the call's whole reply, at the top of the row's hover. */
  note?: string;
  /** One row only: how many cells the line says before the rest goes to the hover. */
  shown?: number;
};

const cellText = (cell: ToolProgressTableCell) => (typeof cell === "string" ? cell : cell.text);
const cellTone = (cell: ToolProgressTableCell) =>
  typeof cell === "string" ? undefined : cell.tone === "pos" ? "text-positive" : cell.tone === "neg" ? "text-negative" : undefined;

/** A row you can open: a click, or Enter or space on it. */
const opener = (open: () => void) => ({
  role: "button" as const,
  tabIndex: 0,
  onClick: open,
  onKeyDown: (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open();
    }
  },
});

/** One row as one line: each cell after its column's label (a column with no label, its cell alone), every figure in tabular figures as in the grid; an empty cell is left out. */
// One row's line says its first cells; the whole row is a hover away, a label and its value a line each, so the
// stock's row under a trade or a trigger edit is a line, not a paragraph (the owner, Dec 13, 2026).
const LINE_CELLS = 3;

function TableLine({ columns, rows, onRowClick, trailing, actionIcon, lead, note, shown = LINE_CELLS }: ToolProgressTableProps) {
  const row = rows[0];
  const all = row.cells
    .map((cell, i) => ({ text: cellText(cell), tone: cellTone(cell), label: columns[i] ?? "" }))
    .filter((c) => c.text !== "" && c.text !== "—");
  const cells = all.slice(0, shown);
  const rest = all.length - cells.length;
  const more =
    rest > 0 || note ? (
      <HoverCard>
        <HoverCardTrigger render={<span className="cursor-default underline decoration-dotted decoration-muted-foreground/60 underline-offset-4" />}>
          {rest > 0 ? ` · ${rest} more` : " · more"}
        </HoverCardTrigger>
        <HoverCardContent side="bottom" align="start" className="w-96">
          {note ? <p className="mb-2 text-xs text-muted-foreground">{note}</p> : null}
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
            {all.map((c, i) => (
              <Fragment key={i}>
                <dt className="text-muted-foreground">{c.label}</dt>
                <dd className={cn("text-foreground tabular-nums", c.tone)}>{c.text}</dd>
              </Fragment>
            ))}
          </dl>
        </HoverCardContent>
      </HoverCard>
    ) : null;
  const line = [
    lead ? <span key="lead" className="text-foreground">{lead}</span> : null,
    ...cells.map((c, i) => (
    <span key={i}>
      {i > 0 || lead ? " · " : null}
      {c.label ? `${c.label} ` : null}
      <span className={cn("text-foreground tabular-nums", c.tone)}>{c.text}</span>
    </span>
  )),
  ];
  const open = onRowClick ? { ...opener(() => onRowClick(0)), className: "cursor-pointer" } : {};
  if (!row.ticker)
    return (
      <ToolProgressItem trailing={trailing} {...open}>
        {line}
        {more}
      </ToolProgressItem>
    );
  return (
    <ToolProgressStockRows>
      <ToolProgressTickerItem ticker={row.ticker} actionIcon={row.actionIcon ?? actionIcon} trailing={trailing} {...open}>
        {line}
        {more}
      </ToolProgressTickerItem>
    </ToolProgressStockRows>
  );
}

export const ToolProgressTable = memo((props: ToolProgressTableProps) => {
  const { columns, align, rows, onRowClick } = props;
  if (rows.length === 1) return <TableLine {...props} />;
  const right = new Set(align ?? []);
  const hasTicker = rows.some((r) => r.ticker);
  return (
    <Table variant="list">
      <TableHeader>
        <TableRow variant="plain">
          {hasTicker && <TableHead>Stock</TableHead>}
          {columns.map((c, i) => (
            <TableHead key={c + i}>
              <span className={cn("block", right.has(i) && "text-right")}>{c}</span>
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r, ri) => (
          <TableRow variant="plain" key={(r.ticker ?? "") + ri} {...(onRowClick ? opener(() => onRowClick(ri)) : {})}>
            {hasTicker && (
              <TableCell>
                <span className={cn("flex items-center gap-1.5", onRowClick && "cursor-pointer")}>
                  {r.ticker ? <MarkedLogo ticker={r.ticker} actionIcon={r.actionIcon} /> : null}
                  <span className="font-medium text-foreground">{r.ticker ? `$${r.ticker}` : ""}</span>
                </span>
              </TableCell>
            )}
            {r.cells.map((cell, ci) => (
              <TableCell key={ci}>
                <span
                  title={cellText(cell)}
                  className={cn("block max-w-xs truncate tabular-nums", right.has(ci) && "text-right", onRowClick && "cursor-pointer", cellTone(cell))}
                >
                  {cellText(cell)}
                </span>
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
});
ToolProgressTable.displayName = "ToolProgressTable";

// ── Stock row ──────────────────────────────────────────────────────────────
// Every stock that isn't a row of a table draws this one row, a read's and an action's alike (the owner, Dec 14,
// 2026): fixed slots, never a layout per tool or per status. A click opens the stock.

export type ToolProgressStockRowProps = {
  ticker: string;
  /** The thesis status word ("held", "watch", "passed"…), as the stock's line says it; none for a stock with no thesis. */
  status?: string | null;
  /** A trade on it that waits for the owner ("sell 9"): the dot breathes, as on the trades table. */
  waiting?: string | null;
  /** What the row says, muted, after the status: a read's facts, or what a tool did in its own words. Truncates before the price. */
  text?: string | null;
  tone?: "pos" | "neg";
  /** While the call runs: the text shimmers. */
  active?: boolean;
  price?: number | null;
  dayPct?: number | null;
  onClick?: () => void;
};

/** The status as one word, first letter up ("held" → "Held", "watch" → "Watching"). */
export function statusWord(status: string): string {
  const word = status.split(" · ")[0].trim().toLowerCase();
  if (word === "watch") return "Watching";
  return word ? word[0].toUpperCase() + word.slice(1) : "";
}

/** The dot by the ticker, the trades table's: a waiting trade's breathing amber, else the stock's status. */
function rowDot(status: string | null | undefined, waiting: string | null | undefined): { className: string; label: string } {
  if (waiting) return { className: TRADE_DOT.open, label: `Waiting for you: ${waiting}` };
  const word = (status ?? "").split(" · ")[0].trim().toLowerCase();
  if (word === "held" || word === "holding" || word === "promoted") return { className: getTradeStatusDisplay("OPEN").dotClass, label: statusWord(word) };
  if (word === "watch" || word === "watching") return { className: "bg-brand-blue", label: "Watching" };
  return { className: "bg-muted-foreground/40", label: word ? statusWord(word) : "No thesis" };
}

/**
 * One stock as one line, the same for a read and for an action: the logo, the ticker and its dot; the status and
 * the row's text, muted, truncating; the price and the day's move at the right.
 */
export const ToolProgressStockRow = memo(({ ticker, status, waiting, text, tone, active, price, dayPct, onClick }: ToolProgressStockRowProps) => {
  const said = [status ? statusWord(status) : null, text].filter(Boolean).join(" · ");
  return (
    <div
      className={cn("group/row flex h-8 w-full items-center gap-3 rounded-md px-1 text-left hover:bg-muted/70", onClick && "cursor-pointer")}
      {...(onClick ? opener(onClick) : {})}
    >
      <span className="flex w-24 shrink-0 items-center gap-1.5">
        <StockLogo ticker={ticker} size="xs" />
        <span className="truncate text-sm font-medium">${ticker}</span>
        <StatusDot {...rowDot(status, waiting)} />
      </span>
      <span
        className={cn("min-w-0 flex-1 truncate text-sm text-muted-foreground", tone === "pos" && "text-positive", tone === "neg" && "text-negative", active && "shimmer-text")}
        title={said}
      >
        {said}
      </span>
      {/* Shown on hover: the column opens from 0fr, so the text beside it truncates as the price slides in. */}
      {price != null || dayPct != null ? (
        <span className="grid shrink-0 grid-cols-[0fr] opacity-0 transition-[grid-template-columns,opacity] duration-150 ease-out group-hover/row:grid-cols-[1fr] group-hover/row:opacity-100">
        <span className="flex min-w-0 items-center justify-end gap-2 overflow-hidden text-sm tabular-nums">
          {price != null ? <span className="w-20 shrink-0 text-right">{formatCurrency(price)}</span> : null}
          {dayPct != null ? (
            <span className={cn("w-12 shrink-0 text-right", dayPct >= 0 ? "text-positive" : "text-negative")}>{`${dayPct >= 0 ? "+" : ""}${dayPct.toFixed(1)}%`}</span>
          ) : null}
        </span>
        </span>
      ) : null}
    </div>
  );
});
ToolProgressStockRow.displayName = "ToolProgressStockRow";

/** Stock rows stacked tight, as one list in a thin frame, the way a table is (Table variant="list"). */
export function ToolProgressStockRows({ children }: { children: ReactNode }) {
  return <div className="flex flex-col rounded-lg border p-1">{children}</div>;
}

// ── Content ────────────────────────────────────────────────────────────────

export type ToolProgressContentProps = ComponentProps<typeof CollapsibleContent>;

// The panel takes no classes of its own (CLAUDE.md): the spacing sits on a div inside it.
export const ToolProgressContent = memo(
  ({ className, children, ...props }: ToolProgressContentProps) => (
    <CollapsibleContent {...props}>
      <div className={cn("space-y-3 pt-2 pb-1", className)}>{children}</div>
    </CollapsibleContent>
  )
);
ToolProgressContent.displayName = "ToolProgressContent";

// ── Item (plain text, a weight lighter than the label above it) ────────────

export type ToolProgressItemProps = ComponentProps<"div"> & {
  active?: boolean;
  /** Trailing slot to the right of the text, as on the ticker row (a generic row's link). */
  trailing?: ReactNode;
};

export const ToolProgressItem = memo(
  ({ className, active, children, trailing, ...props }: ToolProgressItemProps) => (
    <div
      className={cn(
        "flex items-start gap-2 text-sm",
        active ? "text-foreground" : "text-muted-foreground",
        className
      )}
      {...props}
    >
      <span className={cn("flex-1 min-w-0 font-light", active && "shimmer-text")}>{children}</span>
      {trailing && <div className="shrink-0 ml-2">{trailing}</div>}
    </div>
  )
);
ToolProgressItem.displayName = "ToolProgressItem";

// ── Ticker Item (logo replaces dot, same fixed-width slot) ─────────────────

export type ToolProgressTickerItemProps = ComponentProps<"div"> & {
  ticker: string;
  tag?: string;
  actionIcon?: TickerActionIcon;
  active?: boolean;
  children: ReactNode;
  /**
   * Trailing slot rendered to the right of the description text. Used by
   * the Trade-as-Proposal flow to drop inline [Approve][Reject] buttons
   * onto a ticker row without inventing a new component. See
   * docs/plans/TRADE_AS_PROPOSAL.md §6.1.
   */
  trailing?: ReactNode;
};

/**
 * The app's one ticker avatar with its mark (a buy's plus, a sale's minus):
 * the ticker row's and the one table's. This used to be its own <img> with its
 * own fallback: hide the image and add a `fallback-dot` class — a class that
 * is defined nowhere, so a ticker the logo vendor doesn't have ($NVNI, $BTM
 * and $QTEX all 404) rendered as an empty gap. StockLogo falls back to the
 * ticker's initial on the same muted square every other surface uses.
 */
function MarkedLogo({ ticker }: { ticker: string; actionIcon?: TickerActionIcon }) {
  // The logo alone: the plus or minus a buy or a sale once wore on it is gone; the row's words say the trade.
  return <StockLogo ticker={ticker} size="xs" />;
}

export const ToolProgressTickerItem = memo(
  ({ className, ticker, tag, actionIcon, active, children, trailing, ...props }: ToolProgressTickerItemProps) => {
    return (
      <div
        className={cn("flex h-8 items-center gap-1.5 rounded-md px-1 text-sm text-muted-foreground", className)}
        {...props}
      >
        <div className="size-4 shrink-0 flex items-center justify-center">
          <MarkedLogo ticker={ticker} actionIcon={actionIcon} />
        </div>
        <span className={cn("flex-1 min-w-0", active && "shimmer-text")}>
          <span className="font-medium">${ticker}</span>
          {tag && <span> ({tag})</span>}
          <span> — </span>
          {children}
        </span>
        {trailing && <div className="shrink-0 ml-2">{trailing}</div>}
      </div>
    );
  }
);
ToolProgressTickerItem.displayName = "ToolProgressTickerItem";

