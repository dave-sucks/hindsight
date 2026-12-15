"use client";

/**
 * One company's SEC filings, the one list of them: the Company tab's
 * Filings everywhere, and the Fundamentals tab of a stock with no thesis. Newest first:
 * the date, what the filing IS in plain words (the 8-K item code named), a
 * label on the ones that deserve a review, and a link to the document. Live
 * off EDGAR; nothing stored. A failed read says so — that is never the same
 * as "nothing filed". See docs/plans/SEC_FILINGS.md §8.
 */

import { useEffect, useState } from "react";
import { StockCard, StockCards } from "@/components/domain/stock-card";
import { Skeleton } from "@/components/ui/skeleton";
import { describeFilingEvent } from "@/lib/market-data/sec-events";
import type { FilingEntry, FilingsResponse } from "@/lib/types/thesis-sheet";

/** "Dec 9"; a date from another year names its year. */
function fmtDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const year = d.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : "numeric";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year, timeZone: "UTC" });
}

/** Serious and material filings say so at the row's end, in words; routine ones say nothing. */
/** "8-K — major agreement signed (1.01), …" as the card's two parts: the form in the header, the events under it. */
export function filingParts(f: Parameters<typeof describeFilingEvent>[0]): { form: string; events: string | null } {
  const [form, ...rest] = describeFilingEvent(f).split(" — ");
  const events = rest.join(" — ");
  return { form, events: events ? events[0].toUpperCase() + events.slice(1) : null };
}

export function FilingTier({ tier }: { tier: FilingEntry["tier"] }) {
  if (tier === "CONTEXT") return null;
  return tier === "RED" ? <span className="text-negative">Serious</span> : <span className="text-muted-foreground">Material</span>;
}

export function StockFilingsSection({ symbol }: { symbol: string }) {
  const [data, setData] = useState<FilingsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/stocks/${encodeURIComponent(symbol)}/filings`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: FilingsResponse | null) => {
        if (!cancelled) setData(json);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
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
      </div>
    );
  }
  // A read that failed is its own state — saying "no filings" here would be
  // a lie the reader can't tell from the truth.
  if (!data || data.error) {
    return (
      <p className="text-sm text-muted-foreground">
        SEC filings unavailable{data?.error ? ` — ${data.error}` : ""}. This isn&apos;t &ldquo;nothing filed&rdquo;; try again shortly.
      </p>
    );
  }
  if (data.filings.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {symbol} filed nothing worth a look in the last {data.days} days.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        What {symbol} told the SEC in the last {data.days} days. The code is the event; read the document before acting on it.
      </p>
      <StockCards>
        {data.filings.map((f) => {
          const { form, events } = filingParts(f);
          return (
            <StockCard
              key={`${f.accession}-${f.filedDate}`}
              lead={fmtDate(f.filedDate)}
              text={form}
              end={<FilingTier tier={f.tier} />}
              href={f.url}
              external
              body={events}
            />
          );
        })}
      </StockCards>
    </div>
  );
}
