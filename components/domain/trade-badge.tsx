import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { TRADE_ACTION_WORD, type TradeTag } from "@/lib/trade-tag";

/**
 * The one trade badge: the action, always, in the same plain pill as every
 * other Activity line ("Started watching", "Position closed"). Only the dot
 * says something, and only what can be named in a line (lib/trade-tag.ts):
 * amber, it waits (for you, or to fill); green, shares were bought; red, a
 * rule refused it or its run broke; gray, anything else. How a trade ended
 * (declined, expired, withdrawn) is in the words after the badge, never in
 * the pill's look (the owner, 2026-12-04: no dashed pills). The Transactions
 * tab, the home and Runs Activity and a stock's Activity tab all draw this one.
 */
export function TradeBadge({ tag }: { tag: TradeTag }) {
  return (
    <Badge variant="status">
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", dotClass(tag))} />
      {TRADE_ACTION_WORD[tag.action]}
    </Badge>
  );
}

function dotClass(tag: TradeTag): string {
  if ((tag.state === "proposed" && tag.waiting) || tag.state === "placed") return "bg-amber-500";
  if (tag.state === "filled" && (tag.action === "BUY" || tag.action === "ADD")) return "bg-positive";
  if (tag.state === "blocked") return "bg-negative";
  return "bg-muted-foreground/60";
}
