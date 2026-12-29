"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

// ── Status dot ───────────────────────────────────────────────────────────────
// The dot after the ticker, with its hover line ("Opened Aug 13, 2:26 PM",
// "Sold Sep 1, 1:48 PM", ...). Exported so the Coverage Table's name cell
// renders the SAME dot and tooltip as every trade row, instead of a bare dot.

export function StatusDot({
  className,
  label,
  alpacaId,
}: {
  className: string;
  label: string;
  alpacaId?: string | null;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className={cn("h-1.5 w-1.5 rounded-full shrink-0 cursor-default", className)} />}
      />
      <TooltipContent side="top">
        <div>
          <div>{label}</div>
          {alpacaId && <div className="opacity-60 font-mono text-[10px]">Alpaca {alpacaId}</div>}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
