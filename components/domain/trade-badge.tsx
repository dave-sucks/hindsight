import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { TRADE_ACTION_WORD, type TradeTag } from "@/lib/trade-tag";

/**
 * The one trade badge (the owner, 2026-12-04): the action, always, and where
 * the trade stands in its border and its dot (lib/trade-tag.ts). Solid when
 * the order went to the broker, dashed when it did not; amber while it waits.
 * The Transactions tab, the home and Runs Activity and a stock's Activity tab
 * all draw this one.
 */
export function TradeBadge({ tag }: { tag: TradeTag }) {
  const variant = tag.state === "ended" ? "ended" : tag.state === "proposed" || tag.state === "blocked" ? "proposal" : "status";
  return (
    <Badge variant={variant}>
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", dotClass(tag))} />
      {TRADE_ACTION_WORD[tag.action]}
    </Badge>
  );
}

function dotClass(tag: TradeTag): string {
  switch (tag.state) {
    case "proposed":
      return tag.waiting ? "bg-amber-500" : "bg-muted-foreground/60";
    case "placed":
      return "bg-amber-500";
    case "filled":
      return tag.action === "BUY" || tag.action === "ADD" ? "bg-positive" : tag.action === "SHORT" ? "bg-negative" : "bg-muted-foreground/60";
    case "ended":
      return "bg-muted-foreground/30";
    case "blocked":
      return "bg-negative";
  }
}
