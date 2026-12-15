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
import { cn } from "@/lib/utils";
import { describeFilingEvent } from "@/lib/market-data/sec-events";
import type { FilingEntry, FilingsResponse } from "@/lib/types/thesis-sheet";

/** "Dec 9"; a date from another year names its year. */
function fmtDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const year = d.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : "numeric";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year, timeZone: "UTC" });
}

/**
 * A filing as the card says it: the form and its first event in the header ("8-K — officer or director leaving or
 * joining (5.02)", "+2 more" when there are more), and every event under it when there are several.
 */
export function filingParts(f: Parameters<typeof describeFilingEvent>[0]): { title: string; events: string | null } {
  const [form, ...rest] = describeFilingEvent(f).split(" — ");
  const events = rest.join(" — ").split(/(?<=\)), /).filter(Boolean);
  if (events.length === 0) return { title: form, events: null };
  const more = events.length > 1 ? ` +${events.length - 1} more` : "";
  const all = events.join(", ");
  return { title: `${form} — ${events[0]}${more}`, events: events.length > 1 ? all[0].toUpperCase() + all.slice(1) : null };
}

/** How much a filing matters, at the header's end: a dot and the word; routine ones say nothing. */
export function FilingTier({ tier }: { tier: FilingEntry["tier"] }) {
  if (tier === "CONTEXT") return null;
  const serious = tier === "RED";
  return (
    <span className={cn("flex items-center gap-1.5", serious ? "text-negative" : "text-foreground")}>
      <span className={cn("size-1.5 rounded-full", serious ? "bg-negative" : "bg-amber-500")} />
      {serious ? "Serious" : "Material"}
    </span>
  );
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
          const { title, events } = filingParts(f);
          return (
            <StockCard
              key={`${f.accession}-${f.filedDate}`}
              lead={fmtDate(f.filedDate)}
              text={title}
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
