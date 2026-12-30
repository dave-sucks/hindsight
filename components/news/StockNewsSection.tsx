"use client";

/**
 * One company's news, the News tab everywhere: newest first, the date, the headline, the site it ran on and what it
 * says, each a link to the story. A failed read says so, never "no news".
 */

import { useEffect, useState } from "react";
import { StockCard, StockCards } from "@/components/domain/stock-card";
import { Skeleton } from "@/components/ui/skeleton";
import type { NewsResponse } from "@/lib/types/thesis-sheet";

/** "Dec 29", the New York day it ran. */
const ran = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

export function StockNewsSection({ symbol }: { symbol: string }) {
  const [data, setData] = useState<NewsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/stocks/${encodeURIComponent(symbol)}/news`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((json: NewsResponse | null) => {
        if (cancelled) return;
        setData(json);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }
  if (!data || data.unread) {
    return <p className="text-sm text-muted-foreground">The news on {symbol} couldn&apos;t be read. Try again shortly.</p>;
  }
  if (data.stories.length === 0) {
    return <p className="text-sm text-muted-foreground">No news on {symbol} in the last {data.days} days.</p>;
  }
  return (
    <StockCards>
      {data.stories.map((s) => (
        <StockCard key={s.url + s.at} lead={ran(s.at)} text={s.title} end={s.source} href={s.url} external body={s.summary} />
      ))}
    </StockCards>
  );
}
