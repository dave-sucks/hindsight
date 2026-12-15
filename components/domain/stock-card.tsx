"use client";

/**
 * The app's one card (the owner, Dec 15, 2026): the one row on top as the stock's header (logo, ticker, name, price,
 * day), and under it what this thing says, the part that differs: a thesis's opinion, a filing's events, a report's
 * figures. The body shows two lines; a click on it opens the rest in place.
 */

import type { ReactNode } from "react";
import { StockRow, type StockRowProps } from "@/components/domain/stock-row";
import { ClampText } from "@/components/domain/clamp-text";
import { cn } from "@/lib/utils";

export function StockCard({ body, ...header }: StockRowProps & { body?: ReactNode }) {
  return (
    <div className="rounded-lg border p-1">
      <StockRow strong {...header} />
      {body ? (
        // The padding sits on the wrapper: on the clamped paragraph it would show the cut third line.
        <div className="px-1 pt-1 pb-1.5">
          <ClampText className="text-sm text-muted-foreground" onClick={header.onClick}>
            {body}
          </ClampText>
        </div>
      ) : null}
    </div>
  );
}

/** Cards stacked, a little apart. */
export function StockCards({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-2", className)}>{children}</div>;
}
