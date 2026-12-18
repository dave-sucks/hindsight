import { Moon } from "lucide-react";
import { PriceChange } from "@/components/ui/price-change";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatCurrency } from "@/lib/format";
import { etMinutesOf } from "@/lib/market-data/intraday-window";
import type { OffHoursMove } from "@/lib/market-data/off-hours-move";
import { cn } from "@/lib/utils";

const ET_STAMP = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Which stretch of the tape a trade after the close printed in. */
function stretchOf(at: string): string {
  const minutes = etMinutesOf(at);
  if (minutes < 4 * 60 || minutes >= 20 * 60) return "Overnight";
  if (minutes < 9 * 60 + 30) return "Pre-market";
  return "After hours";
}

type Move = { dollars: number; pct: number | null };

/**
 * The stock's price and its move, and while the market is shut the last trade
 * since the close (a filled moon and the price, muted, glinting now and then,
 * and its move from the close in percent; the moon's tooltip says which
 * stretch and when): the thesis header's and the stock page's. One row, the
 * close at the left and the moon at the right; the moon drops under the close
 * only when the two don't fit. Side by side on desktop every number is its
 * price's size; on a phone a move is percent only, two sizes under its price,
 * their bottoms level.
 */
export function StockPrice({
  price,
  move,
  sinceClose,
  large = false,
}: {
  price: number;
  move: Move | null;
  sinceClose?: OffHoursMove | null;
  /** One size up on desktop, the thesis header's. */
  large?: boolean;
}) {
  // leading-none on both, so a block's bottom is its text's and items-end lines a smaller move up with its price.
  const priceText = cn("text-xl font-medium leading-none tabular-nums", large && "sm:text-2xl");
  const changeText = cn("flex text-base leading-none sm:text-xl", large && "sm:text-2xl");
  const block = "flex items-end gap-2 whitespace-nowrap";
  const close = (
    <div className={block}>
      <span className={priceText}>{formatCurrency(price)}</span>
      {move ? (
        <>
          <span className={cn(changeText, "sm:hidden")}>
            <PriceChange dollarChange={move.dollars} percentChange={move.pct} percentOnly size="inherit" />
          </span>
          <span className={cn(changeText, "hidden sm:flex")}>
            <PriceChange dollarChange={move.dollars} percentChange={move.pct} size="inherit" />
          </span>
        </>
      ) : null}
    </div>
  );
  const last = sinceClose?.last;
  const moon = <Moon className={cn("size-5 fill-current", large && "sm:size-6")} />;
  const night = last ? (
    <div className={block}>
      {/* The moon and the price in the muted colour; a brighter copy over them shows through a slow band, and lets the hover through to the moon. */}
      <span className="relative inline-flex items-center gap-1.5 text-muted-foreground">
        <Tooltip>
          <TooltipTrigger render={<span className="inline-flex cursor-help">{moon}</span>} />
          <TooltipContent>
            {stretchOf(last.at)} · {ET_STAMP.format(new Date(last.at))} ET
          </TooltipContent>
        </Tooltip>
        <span className={priceText}>{formatCurrency(last.price)}</span>
        <span aria-hidden className="shimmer-glint pointer-events-none absolute inset-0 inline-flex items-center gap-1.5 text-foreground">
          {moon}
          <span className={priceText}>{formatCurrency(last.price)}</span>
        </span>
      </span>
      <span className={changeText}>
        <PriceChange dollarChange={last.change} percentChange={last.changePct} percentOnly size="inherit" />
      </span>
    </div>
  ) : null;
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 py-1">
      {close}
      {night}
    </div>
  );
}
