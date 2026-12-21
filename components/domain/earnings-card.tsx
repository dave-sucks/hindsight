"use client";

/**
 * EarningsCard — THE earnings block, shared by the thesis sheet and the stock
 * page's Earnings tab. Same card shell as Analyst Consensus and Composite
 * Score: mono label top-left, verdict badge top-right, one visual, one legend.
 *
 * The visual is a dot plot of EPS: a hollow dot for what the street expected,
 * a filled dot for what the company printed (green above the estimate, red
 * below), a dashed line joining the two, and the upcoming quarter as an
 * estimate on its own. Under each column sits that quarter's verdict, so the
 * numbers are readable without hovering.
 *
 * Drawn by hand rather than with Recharts, for the same reason TickBar and
 * PriceGauge are: this is a fixed-height glyph with five columns, not a chart
 * anyone pans, zooms or resizes.
 *
 * What the vendor gives us (checked 2026-09-15, both plans we hold): the next
 * report's date/bell/estimates, and EPS actual vs estimate for the last FOUR
 * quarters. No past report dates, no revenue history, no post-report price
 * move — so none of those are designed for here. See docs/plans/MARKET_DATA.md.
 * `estimate` is the analysts' average for that next report and its fiscal
 * year, each with how it moved in 30 days, on the upcoming column's hover.
 */

import { SectionLabel } from "@/components/domain/section-label";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { EarningsResponse } from "@/lib/types/thesis-sheet";
import { daysUntilReport, earningsSoon } from "@/lib/market-data/earnings-window";
import { currentEstimate, estimateMoves, type EpsEstimateFacts } from "@/lib/market-data/street-consensus";

/** $13.1B / $68.0M / $113.9K — the compact money the earnings surfaces use. */
export function compactMoney(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function eps(n: number | null): string {
  return n == null ? "—" : `${n < 0 ? "−" : ""}$${Math.abs(n).toFixed(2)}`;
}

/** "Oct 13 · before open · in 28 days" — the whole when, in one line. */
function reportWhen(iso: string, hour: string | null): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const days = daysUntilReport(iso);
  const when =
    days === 0 ? "today" : days === 1 ? "tomorrow" : days > 0 ? `in ${days} days` : `${Math.abs(days)} days ago`;
  const bell = hour === "bmo" ? "before open" : hour === "amc" ? "after close" : null;
  return [date, bell, when].filter(Boolean).join(" · ");
}

/**
 * "Q2 '26" — the company's own fiscal labelling, which is the only one that
 * lines the columns up: NVDA's November report is the vendor's Q3 FY2027, and
 * a quarter derived from the date would disagree with it. Without a fiscal
 * label there is nothing to derive from (a report date is not its period —
 * an October report is usually the September quarter), so the date is shown
 * instead of a guess.
 */
function quarterLabel(iso: string, quarter: number | null, year: number | null): string {
  if (quarter != null && year != null) return `Q${quarter} '${String(year).slice(2)}`;
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

interface Column {
  key: string;
  label: string;
  estimate: number | null;
  actual: number | null;
  surprisePct: number | null;
  /** The upcoming report — estimate only, no verdict yet. */
  upcoming?: { when: string; revenueEstimate: number | null; moves: ReturnType<typeof estimateMoves> | null };
}

// ── The dot plot ─────────────────────────────────────────────────────────────
// One column per quarter, dots placed by value inside a fixed-height box.
// `pad` keeps the outermost dot off the edge so it never clips.

const PLOT_PAD = 0.12;

function DotPlot({ columns }: { columns: Column[] }) {
  const values = columns.flatMap((c) => [c.estimate, c.actual]).filter((v): v is number => v != null);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.abs(max) || 1;
  // Top of the box is the highest EPS, so a beat sits above its estimate.
  const y = (v: number) => (1 - PLOT_PAD * 2) * ((max - v) / span) * 100 + PLOT_PAD * 100;

  return (
    <div className="flex items-stretch">
      {columns.map((c) => {
        const beat = c.surprisePct != null && c.surprisePct >= 0;
        return (
          <Tooltip key={c.key}>
            <TooltipTrigger
              render={
                <div className="flex-1 min-w-0 cursor-default rounded-sm px-1 py-1 hover:bg-accent/40 transition-colors" />
              }
            >
              <div className="relative h-20">
                {/* Dashed joiner — reads as the distance between expected and printed. */}
                {c.estimate != null && c.actual != null && (
                  <span
                    className="absolute left-1/2 w-px -translate-x-1/2 border-l border-dashed border-muted-foreground/40"
                    style={{
                      top: `${Math.min(y(c.estimate), y(c.actual))}%`,
                      height: `${Math.abs(y(c.actual) - y(c.estimate))}%`,
                    }}
                  />
                )}
                {c.estimate != null && (
                  <span
                    className="absolute left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-muted-foreground/70 bg-card"
                    style={{ top: `${y(c.estimate)}%` }}
                  />
                )}
                {/* The actual, a filled dot: above or below the hollow expected one says beat or miss; its green or red shows only while the card is hovered (the owner, 2026-11-05: fewer colors at rest). */}
                {c.actual != null && (
                  <span
                    className={cn(
                      "absolute left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground transition-colors",
                      beat ? "group-hover/earnings:bg-positive" : "group-hover/earnings:bg-negative",
                    )}
                    style={{ top: `${y(c.actual)}%` }}
                  />
                )}
              </div>
              {/* The x-axis is the quarter, nothing else. The numbers and
                  the verdict are on hover — printing them under every column
                  made five columns of competing green text. */}
              <p className="mt-1 text-center text-[10px] text-muted-foreground tabular-nums">
                {c.label}
              </p>
            </TooltipTrigger>
            <TooltipContent side="top" className="text-xs">
              <QuarterDetail column={c} />
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

/**
 * What one column says on hover: two plain lines. A reported quarter is its
 * verdict and the two numbers behind it; a coming one is when it reports and
 * what is expected. No table and no colour: the tooltip's own surface is the
 * contrast, and a sentence reads faster than a grid at that size.
 */
function QuarterDetail({ column: c }: { column: Column }) {
  if (c.upcoming) {
    const { moves, revenueEstimate } = c.upcoming;
    const revenue = revenueEstimate != null ? `${compactMoney(revenueEstimate)} revenue` : null;
    const expected = moves?.quarter ? [] : [c.estimate != null ? `${eps(c.estimate)} EPS` : null, revenue].filter(Boolean);
    return (
      <div className="space-y-0.5 tabular-nums">
        <p className="font-medium">
          {c.label} · Reports {c.upcoming.when}
        </p>
        {expected.length > 0 ? <p>Expected {expected.join(", ")}</p> : null}
        {moves?.quarter ? <p>Expected EPS {moves.quarter}</p> : null}
        {moves?.quarter && revenue ? <p>Expected {revenue}</p> : null}
        {moves?.year ? <p>Fiscal year EPS {moves.year}</p> : null}
      </div>
    );
  }
  const verdict =
    c.surprisePct == null ? null : `${c.surprisePct >= 0 ? "Beat" : "Missed"} by ${Math.abs(c.surprisePct).toFixed(1)}%`;
  return (
    <div className="space-y-0.5 tabular-nums">
      <p className="font-medium">
        {c.label}
        {verdict ? ` · ${verdict}` : ""}
      </p>
      <p>
        {eps(c.actual)} vs {eps(c.estimate)} expected
      </p>
    </div>
  );
}

export function EarningsCard({
  data,
  estimate = null,
  className,
}: {
  data: EarningsResponse;
  estimate?: EpsEstimateFacts | null;
  className?: string;
}) {
  const scored = data.recent.filter((q) => q.actual != null || q.estimate != null).slice(0, 4);
  // A calendar that didn't load says so: its next report is not available, not "none".
  const nextUnknown = !data.next && data.calendarFailed === true;
  if (!data.next && !nextUnknown && scored.length === 0) return null;

  // Oldest → newest, then the upcoming quarter on the right.
  const columns: Column[] = scored
    .slice()
    .reverse()
    .map((q) => ({
      key: q.period,
      label: quarterLabel(q.period, q.quarter, q.year),
      estimate: q.estimate,
      actual: q.actual,
      surprisePct: q.surprisePct,
    }));
  if (data.next) {
    const current = currentEstimate(estimate, data.latest?.reportDate);
    columns.push({
      key: `next-${data.next.reportDate}`,
      label: quarterLabel(data.next.reportDate, data.next.quarter, data.next.year),
      estimate: current?.quarterEps ?? data.next.epsEstimate,
      actual: null,
      surprisePct: null,
      upcoming: {
        when: reportWhen(data.next.reportDate, data.next.hour),
        revenueEstimate: data.next.revenueEstimate,
        moves: current ? estimateMoves(current) : null,
      },
    });
  }

  // The next report earns a line only when it is nearly here. Its date,
  // bell, and both street estimates are on the upcoming column's hover —
  // a permanent two-line header restated them 19 days early, every day.
  const next = data.next;
  const imminent = next != null && earningsSoon(next.reportDate);

  return (
    <Card className={cn("group/earnings", className ?? "bg-muted/40 p-2 gap-3")}>
      <SectionLabel>Earnings</SectionLabel>

      {imminent && next ? (
        <p className="text-sm tabular-nums">
          <span className="text-muted-foreground">Earnings report soon — </span>
          <span className="font-medium">{reportWhen(next.reportDate, next.hour)}</span>
        </p>
      ) : null}

      {nextUnknown ? <p className="text-sm text-muted-foreground">Next report: not available</p> : null}

      {columns.length > 0 ? <DotPlot columns={columns} /> : null}

      {/* The key under the plot, the same row the consensus card's key sits
          in: the hollow dot is what was expected, the filled one what came
          in; above or below says beat or miss, so the key needs no colors. */}
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full border border-muted-foreground/70 bg-card" />
          Expected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-foreground" />
          Actual
        </span>
      </div>
    </Card>
  );
}
