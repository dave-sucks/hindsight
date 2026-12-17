import { PriceChange } from "@/components/ui/price-change";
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
 * The stock's price and the move beside it: one row for the thesis header and
 * the stock page. While the market is shut the price is the close, and the
 * last trade since (after hours, overnight or before the open) sits beside it
 * with its move from the close, each under a caption saying which it is.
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
  const row = (value: number, m: Move | null) => (
    <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
      <span className={cn("text-xl font-medium tabular-nums", large && "sm:text-2xl")}>{formatCurrency(value)}</span>
      {m ? (
        <PriceChange dollarChange={m.dollars} percentChange={m.pct} size="xl" className={large ? "sm:text-2xl sm:[&_svg]:size-6" : undefined} />
      ) : null}
    </div>
  );
  if (!sinceClose) return row(price, move);
  const last = sinceClose.last;
  return (
    <div className="flex flex-wrap gap-x-10 gap-y-3">
      <div>
        {row(price, move)}
        <p className="text-sm text-muted-foreground">At close</p>
      </div>
      <div>
        {row(last.price, { dollars: last.change, pct: last.changePct })}
        <p className="text-sm text-muted-foreground tabular-nums">
          {stretchOf(last.at)} · {ET_STAMP.format(new Date(last.at))} ET
        </p>
      </div>
    </div>
  );
}
