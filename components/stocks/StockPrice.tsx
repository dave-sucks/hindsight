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
 * The stock's price and the move beside it, on one line: the thesis header's and
 * the stock page's. While the market is shut, the last trade since the close is
 * a second line at the row's far right (under it on a phone): a filled moon and the price,
 * muted, glinting now and then, and its move from the close in percent. The
 * moon's tooltip says which stretch and when.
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
  const priceText = cn("text-xl font-medium tabular-nums", large && "sm:text-2xl");
  // A move is a size under its price where the two rows stack (below sm), its price's size beside it.
  const changeText = cn("text-lg sm:text-xl", large && "sm:text-2xl");
  const close = (
    <div className="flex items-center gap-2">
      <span className={priceText}>{formatCurrency(price)}</span>
      {move ? (
        <span className={changeText}>
          <PriceChange dollarChange={move.dollars} percentChange={move.pct} size="inherit" />
        </span>
      ) : null}
    </div>
  );
  if (!sinceClose) return close;
  const last = sinceClose.last;
  const moon = <Moon className={cn("size-5 fill-current", large && "sm:size-6")} />;
  const lastPrice = <span className={priceText}>{formatCurrency(last.price)}</span>;
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      {close}
      <div className="flex items-center gap-2">
        {/* The moon and the price in the muted colour; a brighter copy over them shows through a slow band, and lets the hover through to the moon. */}
        <span className="relative inline-flex items-center gap-1.5 text-muted-foreground">
          <Tooltip>
            <TooltipTrigger render={<span className="inline-flex cursor-help">{moon}</span>} />
            <TooltipContent>
              {stretchOf(last.at)} · {ET_STAMP.format(new Date(last.at))} ET
            </TooltipContent>
          </Tooltip>
          {lastPrice}
          <span aria-hidden className="shimmer-glint pointer-events-none absolute inset-0 inline-flex items-center gap-1.5 text-foreground">
            {moon}
            {lastPrice}
          </span>
        </span>
        <span className={changeText}>
          <PriceChange dollarChange={last.change} percentChange={last.changePct} percentOnly size="inherit" />
        </span>
      </div>
    </div>
  );
}
