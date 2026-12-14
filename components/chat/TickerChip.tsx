"use client";

import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { StockLogo } from "@/components/StockLogo";
import { Badge } from "@/components/ui/badge";
import { useEffect, useState, memo } from "react";
import {
  fetchQuote,
  usePrefetchTickers,
  type QuoteData,
} from "@/hooks/useTickerQuote";

// The quote cache + fetch path now live in @/hooks/useTickerQuote (one shared
// source behind every price/day-change surface). Re-exported here so existing
// importers (ticker-markdown) keep working unchanged.
export { usePrefetchTickers };

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatPrice(price: number): string {
  if (price >= 1000) return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return price.toFixed(2);
}

// ─── Inline TickerChip — a stock named in the chat's prose ────────────────────
// The stock's logo (the one table's, at its inline size), its ticker in the
// prose's own face, weight and colour with a dotted underline that says there
// is more on hover, and its move on the day as the badge the thesis sheet draws
// its outlook in (a square `Badge`), green or red by its sign and with no arrow:
// the sign says it (the owner, Dec 12, 2026). The hover card is a plain card:
// the logo, the ticker, the price, the move; it opens the stock.

const moveText = (pct: number) => `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;

export const TickerChip = memo(function TickerChip({
  symbol,
}: {
  symbol: string;
}) {
  const [quote, setQuote] = useState<QuoteData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchQuote(symbol.toUpperCase()).then((q) => {
      if (!cancelled) {
        setQuote(q);
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [symbol]);

  const sym = symbol.toUpperCase();
  const name = (
    <span className="inline-flex items-center gap-1 align-baseline">
      <StockLogo ticker={sym} size="xs" />
      <span className="underline decoration-dotted decoration-muted-foreground/60 underline-offset-4">${sym}</span>
    </span>
  );

  // Loading or no data: the name alone.
  if (loading || !quote) return <span className="mx-0.5">{name}</span>;

  const tone = quote.changePct >= 0 ? "positive" : "negative";

  return (
    <HoverCard>
      <HoverCardTrigger render={<span className="mx-0.5 inline-flex cursor-pointer items-center gap-1.5 align-baseline" />}>
        {name}
        <Badge variant={tone} shape="square" className="tabular-nums">
          {moveText(quote.changePct)}
        </Badge>
      </HoverCardTrigger>
      <HoverCardContent side="top">
        <a href={`/stocks/${sym}`} className="flex items-center gap-3">
          <StockLogo ticker={sym} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">${sym}</span>
            <span className="block text-muted-foreground tabular-nums">${formatPrice(quote.price)}</span>
          </span>
          <Badge variant={tone} shape="square" className="tabular-nums">
            {moveText(quote.changePct)}
          </Badge>
        </a>
      </HoverCardContent>
    </HoverCard>
  );
});

// ─── Ticker parser ───────────────────────────────────────────────────────────
// Matches $AAPL, $TSLA, $SPY etc. in text. Won't match inside URLs or code.

const TICKER_PATTERN = /(?<!\w)\$([A-Z]{1,5})(?!\w)/g;

export type TickerSegment =
  | { type: "text"; value: string }
  | { type: "ticker"; symbol: string };

export function parseTickerMentions(text: string): TickerSegment[] {
  const segments: TickerSegment[] = [];
  let lastEnd = 0;
  let match: RegExpExecArray | null;

  // Reset lastIndex for global regex
  TICKER_PATTERN.lastIndex = 0;

  while ((match = TICKER_PATTERN.exec(text)) !== null) {
    if (match.index > lastEnd) {
      segments.push({ type: "text", value: text.slice(lastEnd, match.index) });
    }
    segments.push({ type: "ticker", symbol: match[1] });
    lastEnd = match.index + match[0].length;
  }

  if (lastEnd < text.length) {
    segments.push({ type: "text", value: text.slice(lastEnd) });
  }

  return segments;
}

