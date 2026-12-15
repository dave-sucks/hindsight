"use client";

/**
 * The app's one row (the owner, Dec 14–15, 2026): the chat's reads and actions, the Activity feed, filings, earnings,
 * the funds against the S&P. Fixed slots, never a layout per page or per kind of line:
 *
 *   [logo $TICKER ●  or a lead (a date)]  [muted text, truncating]  [end]  [price  day %]  [action on hover]
 *
 * The rows stack in `StockRows`, a thin frame, as a table's do (Table variant="list").
 */

import { memo, type ReactNode } from "react";
import Link from "next/link";
import { StockLogo } from "@/components/StockLogo";
import { StatusDot } from "@/components/ui/trade-row";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format";
import { TRADE_DOT, TRADE_FADED } from "@/lib/trade-tag";
import { getTradeStatusDisplay } from "@/lib/trade-status";

export type StockRowDot = { className: string; label: string };

export type StockRowProps = {
  /** The stock. Absent on a row inside the stock's own page (a filing): `lead` takes its place. */
  ticker?: string;
  /** A date, in the ticker's own font and column: after the ticker when both are given, alone on the stock's own page. */
  lead?: ReactNode;
  /** The company's name, first in the muted text. */
  name?: string | null;
  /** The thesis status word ("held", "watch", "passed"…); the dot and the first word of the text. */
  status?: string | null;
  /** A trade on it that waits for the owner ("sell 9"): the dot breathes, as on the trades table. */
  waiting?: string | null;
  /** The dot's own colour and hover line, where the line is not a status (an Activity line's kind). */
  dot?: StockRowDot | null;
  /** What the row says, muted, after the status. Truncates before the price; the whole of it is the row's hover title. */
  text?: string | null;
  /** The text in the foreground colour: a card's header, where it names the thing (a filing's event, a report's quarter). */
  strong?: boolean;
  tone?: "pos" | "neg";
  /** While the work runs: the text shimmers. */
  active?: boolean;
  /** A line about something that never happened (a trade withdrawn or expired): the whole row is faded. */
  faded?: boolean;
  /** Always shown, after the text: a gain, a verdict, how much a filing matters. */
  end?: ReactNode;
  price?: number | null;
  dayPct?: number | null;
  /** The price slides in on hover (the chat, where the text matters more); elsewhere it always shows. */
  hoverPrice?: boolean;
  /** A control that shows on hover, at the very end (send to an analyst). Its clicks don't open the row. */
  action?: ReactNode;
  onClick?: () => void;
  /** A link instead of a click; `external` opens it in a new tab. */
  href?: string;
  external?: boolean;
};

/** The status as one word, first letter up ("held" → "Held", "watch" → "Watching"). */
export function statusWord(status: string): string {
  const word = status.split(" · ")[0].trim().toLowerCase();
  if (word === "watch") return "Watching";
  return word ? word[0].toUpperCase() + word.slice(1) : "";
}

/** The trades table's dot: a waiting trade's breathing amber, else the stock's status. */
function statusDot(status: string | null | undefined, waiting: string | null | undefined): StockRowDot {
  if (waiting) return { className: TRADE_DOT.open, label: `Waiting for you: ${waiting}` };
  const word = (status ?? "").split(" · ")[0].trim().toLowerCase();
  if (word === "held" || word === "holding" || word === "promoted") return { className: getTradeStatusDisplay("OPEN").dotClass, label: statusWord(word) };
  if (word === "watch" || word === "watching") return { className: "bg-brand-blue", label: "Watching" };
  return { className: "bg-muted-foreground/40", label: word ? statusWord(word) : "No thesis" };
}

const signed = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;

export const StockRow = memo(function StockRow({
  ticker,
  lead,
  name,
  status,
  waiting,
  dot,
  text,
  strong,
  tone,
  active,
  faded,
  end,
  price,
  dayPct,
  hoverPrice,
  action,
  onClick,
  href,
  external,
}: StockRowProps) {
  const said = [name, status ? statusWord(status) : null, text].filter(Boolean).join(" · ");
  const prices =
    price != null || dayPct != null ? (
      <span className="flex min-w-0 items-center justify-end gap-2 overflow-hidden text-sm tabular-nums">
        {price != null ? <span className="w-20 shrink-0 text-right">{formatCurrency(price)}</span> : null}
        {dayPct != null ? <span className={cn("w-12 shrink-0 text-right", dayPct >= 0 ? "text-positive" : "text-negative")}>{signed(dayPct)}</span> : null}
      </span>
    ) : null;

  const body = (
    <>
      <span className={cn("flex min-w-24 shrink-0 items-center gap-1.5", faded && TRADE_FADED)}>
        {ticker ? (
          <>
            <StockLogo ticker={ticker} size="xs" />
            <span className="truncate text-sm font-medium">${ticker}</span>
            {dot !== null ? <StatusDot {...(dot ?? statusDot(status, waiting))} /> : null}
          </>
        ) : null}
        {lead != null ? <span className="shrink-0 text-sm font-medium tabular-nums">{lead}</span> : null}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-sm",
          strong ? "text-foreground" : "text-muted-foreground",
          tone === "pos" && "text-positive",
          tone === "neg" && "text-negative",
          active && "shimmer-text",
          faded && TRADE_FADED,
        )}
        title={said}
      >
        {said}
      </span>
      {end != null ? <span className="flex shrink-0 items-center text-sm tabular-nums">{end}</span> : null}
      {prices ? (
        hoverPrice ? (
          // The column opens from 0fr on hover, so the text beside it truncates as the price slides in, as one block.
          <span className="grid shrink-0 grid-cols-[0fr] opacity-0 transition-[grid-template-columns,opacity] duration-150 ease-out group-hover/row:grid-cols-[1fr] group-hover/row:opacity-100">
            {prices}
          </span>
        ) : (
          <span className="shrink-0">{prices}</span>
        )
      ) : null}
      {action ? (
        <span
          className="flex shrink-0 items-center opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          {action}
        </span>
      ) : null}
    </>
  );

  const className = cn(
    "group/row flex h-8 w-full items-center gap-3 rounded-md px-1 text-left transition-colors hover:bg-muted/70",
    (onClick || href) && "cursor-pointer",
  );
  if (href) {
    return external ? (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {body}
      </a>
    ) : (
      <Link prefetch={false} href={href} className={className}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <div
        role="button"
        tabIndex={0}
        className={className}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onClick();
          }
        }}
      >
        {body}
      </div>
    );
  }
  return <div className={className}>{body}</div>;
});

/** Rows stacked tight, as one list in a thin frame. */
export function StockRows({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-col rounded-lg border p-1", className)}>{children}</div>;
}
