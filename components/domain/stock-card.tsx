"use client";

/**
 * The app's one card (the owner, Dec 15, 2026): the one row on top as the stock's header (logo, ticker, name, price,
 * day), and under it what this thing says, the part that differs: a thesis's opinion, a filing's events, a report's
 * figures. The body shows two lines; an expand button on hover, at the row's end, opens the rest in place.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StockRow, type StockRowProps } from "@/components/domain/stock-row";
import { cn } from "@/lib/utils";

export function StockCard({ body, ...header }: StockRowProps & { body?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  // The button only where the two lines hide something.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setCut(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [body]);

  const expand =
    cut || open ? (
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={open ? "Show less" : "Show more"}
        onClick={(e) => {
          // Inside a card that is a link, the button must not follow it.
          e.preventDefault();
          setOpen((o) => !o);
        }}
      >
        {open ? <ChevronUp /> : <ChevronDown />}
      </Button>
    ) : null;

  return (
    <div className="rounded-lg border p-1">
      <StockRow strong {...header} action={expand ?? header.action} />
      {body ? (
        // The padding sits on the wrapper: on the clamped paragraph it would show the cut third line.
        <div className={cn("px-1 pt-1 pb-1.5", header.onClick && "cursor-pointer")} onClick={header.onClick}>
          <p ref={ref} className={cn("text-sm text-muted-foreground", !open && "line-clamp-2")}>
            {body}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Cards stacked, a little apart. */
export function StockCards({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-2", className)}>{children}</div>;
}
