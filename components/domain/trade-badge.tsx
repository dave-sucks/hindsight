import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { tradeLook, type TradeTag } from "@/lib/trade-tag";

/**
 * A trade's label and its dot, as every surface draws them (lib/trade-tag.ts):
 * "Proposal · Buy" beside a dot that is yellow and breathing while it waits
 * for you, yellow and still at the broker, solid once filled, light gray once
 * it ended. A list holds it in the plain status pill (`TradeBadge`); the
 * stock's card and the sheet's banner write it beside their own dot. The
 * fading of a line that never traded is the line's (`TRADE_FADED`), so the
 * label, the sentence and the words fade together.
 */
export function TradeDot({ tag, className }: { tag: TradeTag; className?: string }) {
  return <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", tradeLook(tag).dot, className)} />;
}

/** The label's words: shimmering while the proposal waits for you. */
export function TradeLabelText({ tag }: { tag: TradeTag }) {
  const look = tradeLook(tag);
  return <span className={look.shimmer ? "shimmer-text" : undefined}>{look.label}</span>;
}

/** The label in the plain status pill, for the lists: the homepage Activity and the Transactions tab. */
export function TradeBadge({ tag }: { tag: TradeTag }) {
  return (
    <Badge variant="status">
      <TradeDot tag={tag} />
      <TradeLabelText tag={tag} />
    </Badge>
  );
}
