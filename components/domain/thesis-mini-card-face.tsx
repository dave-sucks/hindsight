"use client";

/** The thesis card as it looks (ThesisMiniCard says what each piece is), drawn from what it is handed. */
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PriceChange } from "@/components/ui/price-change";
import { StatusPill, StockRow } from "@/components/domain/thesis-parts";
import type { tradeLine } from "@/components/domain/trade-summary";
import type { ThesisCardData } from "@/components/agent/sheets/ThesisSheet";
import { agentWatchDays } from "@/lib/agent/triggers/agent-watch";
import { formatCurrency } from "@/lib/format";
import { firstParagraph } from "@/lib/thesis/clean-text";
import type { QuoteResponse, ThesisDossier } from "@/lib/types/thesis-sheet";

export function ThesisMiniCardFace({
  thesis,
  state,
  quote,
  line,
  loading,
  onOpen,
}: {
  thesis: ThesisCardData;
  /** The thesis and its quote as they are now; null where neither was read. */
  state: ThesisDossier | null;
  quote: QuoteResponse | null;
  /** The position's line and its gain. */
  line: ReturnType<typeof tradeLine> | null;
  /** The price is on its way. */
  loading: boolean;
  onOpen: () => void;
}) {
  // Live state takes precedence; the prop snapshot is the fallback.
  const status = state?.status ?? thesis.status;
  const belief =
    state?.coreBelief?.trim() ||
    firstParagraph(state?.outlookReason) ||
    (status === "PASSED" ? thesis.pass_reason : null) ||
    thesis.reasoning_summary ||
    null;

  // The Card as it comes, at its small size; the click and the spacing sit on the divs around and inside it.
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className="cursor-pointer"
    >
      <Card size="sm">
        <CardContent>
          <div className="flex flex-col gap-2">
            <div className="flex">
              <StatusPill status={status ?? ""} agentWatchDays={state ? agentWatchDays(state.triggers) : null} />
            </div>

            {/* The stock, as the sheet draws it; no links of its own, the card is the click. */}
            <StockRow ticker={thesis.ticker} displayName={thesis.company_name ?? quote?.companyName ?? thesis.ticker} href={null} />

            {/* The live price and the day's move, one size: the price in the text's color, the move in its own. */}
            {quote?.currentPrice != null ? (
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-lg font-medium tabular-nums shrink-0">{formatCurrency(quote.currentPrice)}</span>
                {quote.dayChange != null ? <PriceChange dollarChange={quote.dayChange} percentChange={quote.dayChangePct} size="lg" /> : null}
              </div>
            ) : loading ? (
              <div className="grid h-7 w-32">
                <Skeleton />
              </div>
            ) : null}

            {/* The position: its line, then its gain (dimmed once the trade is closed and the gain is final). */}
            {line ? (
              <div className="space-y-0.5">
                <p className="truncate text-sm tabular-nums">{line.sentence}</p>
                {line.gain ? (
                  <div className={line.settled ? "opacity-60" : undefined}>
                    <PriceChange dollarChange={line.gain.dollar} percentChange={line.gain.pct} size="sm" />
                  </div>
                ) : null}
              </div>
            ) : null}

            {belief ? <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">{belief}</p> : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
