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
import { StockLogo } from "@/components/StockLogo";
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
  PlusIcon,
  MinusIcon,
  EyeIcon,
  EyeOffIcon,
  CheckIcon,
  XIcon,
  BanIcon,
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

const ACTION_ICON_CONFIG: Record<
  TickerActionIcon,
  { Icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  buy:           { Icon: PlusIcon,   className: "bg-positive text-white" },
  sell:          { Icon: MinusIcon,  className: "bg-negative text-white" },
  watch:         { Icon: EyeIcon,    className: "bg-muted-foreground text-background" },
  unwatch:       { Icon: EyeOffIcon, className: "bg-muted-foreground text-background" },
  "closed-win":  { Icon: CheckIcon,  className: "bg-positive text-white" },
  "closed-loss": { Icon: XIcon,      className: "bg-negative text-white" },
  failed:        { Icon: BanIcon,    className: "bg-muted text-muted-foreground" },
};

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
        <div className={cn("not-prose w-full my-3", className)} data-open={open || undefined} {...props}>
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
    <ToolProgressTickerItem ticker={row.ticker} actionIcon={row.actionIcon ?? actionIcon} trailing={trailing} {...open}>
      {line}
      {more}
    </ToolProgressTickerItem>
  );
}

export const ToolProgressTable = memo((props: ToolProgressTableProps) => {
  const { columns, align, rows, onRowClick } = props;
  if (rows.length === 1) return <TableLine {...props} />;
  const right = new Set(align ?? []);
  const hasTicker = rows.some((r) => r.ticker);
  return (
    <Table>
      <TableHeader>
        <TableRow>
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
// Every call that is about one stock draws this one row (the owner, Dec 13, 2026): the logo, the ticker, what
// happened to it (a note saved, a thesis written, its status when read by name), and at most one short detail.
// A click opens the stock. The rest of what the call said is the agent's, not the row's.

export type ToolProgressStockRowProps = {
  ticker: string;
  /** What happened, in the call's words: "Note saved", "Written", "Retired". */
  action: string;
  tone?: "pos" | "neg";
  /** One short fact after it, muted and cut to the line (the analyst, a refusal's reason). */
  detail?: string;
  onClick?: () => void;
};

export const ToolProgressStockRow = memo(({ ticker, action, tone, detail, onClick }: ToolProgressStockRowProps) => (
  <div
    className={cn("-mx-2 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted/50", onClick && "cursor-pointer")}
    {...(onClick ? opener(onClick) : {})}
  >
    <StockLogo ticker={ticker} size="xs" />
    <span className="font-medium text-foreground">${ticker}</span>
    <span className={cn("text-foreground", tone === "pos" && "text-positive", tone === "neg" && "text-negative")}>{action}</span>
    {detail ? <span className="min-w-0 truncate font-light text-muted-foreground" title={detail}>{detail}</span> : null}
  </div>
));
ToolProgressStockRow.displayName = "ToolProgressStockRow";

/** Stock rows stacked tight, as one list. */
export function ToolProgressStockRows({ children }: { children: ReactNode }) {
  return <div className="flex flex-col">{children}</div>;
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
function MarkedLogo({ ticker, actionIcon }: { ticker: string; actionIcon?: TickerActionIcon }) {
  const overlay = actionIcon ? ACTION_ICON_CONFIG[actionIcon] : null;
  return (
    <span className="relative size-4 shrink-0 flex items-center justify-center">
      <StockLogo ticker={ticker} size="xs" />
      {overlay && (
        <span
          className={cn(
            "absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-1 ring-background flex items-center justify-center",
            overlay.className,
          )}
          aria-hidden
        >
          <overlay.Icon className="size-1.5" />
        </span>
      )}
    </span>
  );
}

export const ToolProgressTickerItem = memo(
  ({ className, ticker, tag, actionIcon, active, children, trailing, ...props }: ToolProgressTickerItemProps) => {
    return (
      <div
        className={cn("flex items-start gap-2 text-sm text-muted-foreground", className)}
        {...props}
      >
        <div className="size-4 shrink-0 mt-0.5 flex items-center justify-center">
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

