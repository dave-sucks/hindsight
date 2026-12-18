import { Moon } from "lucide-react";
import { PriceChange } from "@/components/ui/price-change";
import { formatCurrency } from "@/lib/format";
import type { OffHoursMove } from "@/lib/market-data/off-hours-move";
import { cn } from "@/lib/utils";

const ET_STAMP = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

type Move = { dollars: number; pct: number | null };

/**
 * The stock's price and the move beside it: one row for the thesis header and
 * the stock page. While the market is shut, the last trade since the close sits
 * at the row's far right (under it on a phone): a filled moon and the price,
 * muted, glinting now and then, and its move from the close in percent.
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
  const changeText = large ? "sm:text-2xl sm:[&_svg]:size-6" : undefined;
  const close = (
    <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
      <span className={priceText}>{formatCurrency(price)}</span>
      {move ? <PriceChange dollarChange={move.dollars} percentChange={move.pct} size="xl" className={changeText} /> : null}
    </div>
  );
  if (!sinceClose) return close;
  const last = sinceClose.last;
  const night = (
    <>
      <Moon className={cn("size-5 fill-current", large && "sm:size-6")} />
      <span className={priceText}>{formatCurrency(last.price)}</span>
    </>
  );
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      {close}
      <div className="flex items-center gap-2" title={`Last trade since the close · ${ET_STAMP.format(new Date(last.at))} ET`}>
        {/* The moon and the price in the muted colour; a brighter copy over them shows through a slow, faint band. */}
        <span className="relative inline-flex items-center gap-1.5 text-muted-foreground">
          {night}
          <span aria-hidden className="shimmer-glint absolute inset-0 inline-flex items-center gap-1.5 text-foreground">
            {night}
          </span>
        </span>
        <PriceChange dollarChange={last.change} percentChange={last.changePct} percentOnly size="xl" className={changeText} />
      </div>
    </div>
  );
}
