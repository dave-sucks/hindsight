"use client";

import { useState } from "react";
import { StockLogo } from "@/components/StockLogo";
import { TradeStatement } from "@/components/ui/trade-statement";
import { ArrowUpRight, ArrowDownRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Favicon } from "@/components/intelligence/signal-feed";
import { ThesisSheet } from "@/components/agent/sheets/ThesisSheet";
import { getThesisStatusDisplay } from "@/lib/thesis-status";
import { ThesisChart } from "@/components/domain/thesis-chart";
import type { StockCandle } from "@/lib/actions/finnhub.actions";

// 2026-04-29: removed inline expand-on-click and analyst-link button.
// The Details button opens the full ThesisSheet which has more
// detailed thesis info than the inline expansion ever did, and the
// analyst link clutters the row footer for a single-user app where
// the user already knows their analysts.

// ── Types ────────────────────────────────────────────────────────────────────

type SourceItem = { type: string; provider: string; title: string; url?: string | null };

export interface ThesisRowData {
  id: string;
  ticker: string;
  // P1-24: LONG | SHORT | null (a pass/seed stores direction=null).
  direction: string | null;
  reasoningSummary: string;
  createdAt?: string | null;
  analystName?: string | null;
  analystId?: string | null;
  runId?: string | null;
  currentPrice?: number | null;
  priceChange?: { amount: number; percent: number } | null;
  /**
   * Daily candles for the inline price chart (Perplexity-style). Populated
   * only by the feed for WATCHING/HOLDING rows — absent everywhere else, so
   * the chart is opt-in per surface. Falls back to the gauge when present but
   * empty, and renders nothing when absent. See thesis-chart.tsx.
   */
  candles?: StockCandle[];
  companyName?: string | null;
  decision?: string | null;
  sourcesUsed?: unknown;
  /**
   * Lifecycle status — drives the row's leading badge (Watching / Active /
   * Closed / Invalidated / Archived / Superseded / Promoted). When the
   * direction is PASS we render "Pass" instead regardless of status; PASS
   * is terminal-at-write and ARCHIVED is just the storage shape. Typed as
   * `string` so callers can pass DB-raw values without narrowing —
   * `getThesisStatusDisplay` falls back gracefully on unknown values.
   */
  status?: string;
  /** Days between the agent's reviews; null = a plain watch (DAV-225). */
  agentWatchDays?: number | null;
}

interface ThesisRowProps {
  thesis: ThesisRowData;
  showTicker?: boolean;
}

// ── Formatting helpers ──────────────────────────────────────────────────────

const $ = (n: number) => `$${n.toFixed(2)}`;
const pct = (n: number) => `${Math.abs(n).toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2)}%`;
const pnlCls = (v: number) => v >= 0 ? "text-positive" : "text-negative";
const PctArrow = ({ value }: { value: number }) => (
  <span className={cn("inline-flex items-center gap-0.5 tabular-nums", pnlCls(value))}>
    {value >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
    {pct(value)}
  </span>
);


function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function parseSources(raw: unknown): SourceItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is SourceItem => s != null && typeof s === "object" && "title" in s);
}

function domain(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

// ── Status banner ────────────────────────────────────────────────────────────

interface RowBanner {
  label: string;
  dotClass: string;
  /** The agent reviews this on its own schedule — breathing dot + shimmer. */
  agentWatched?: boolean;
}

/** The row's status line: a stock's triggers and trades are on its sheet, nowhere else. */
function buildRowBanner(t: ThesisRowData): RowBanner | null {
  // P1-24: a pass is identified by status=PASSED (direction is null on a pass).
  if (t.status === "PASSED") {
    return {
      label: "Pass",
      dotClass: "bg-muted-foreground/40",
    };
  }

  const d = getThesisStatusDisplay(t.status);
  const status = (t.status ?? "").toUpperCase();

  if (status === "WATCHING") {
    // A name the agent revisits on its own schedule reads as "Agent Watch",
    // with the breathing dot. One you keep an eye on yourself stays
    // "Watching", still and gray.
    const agentWatched = t.agentWatchDays != null;
    return {
      label: agentWatched ? "Agent Watch" : d.label,
      dotClass: d.dotClass,
      agentWatched,
    };
  }

  if (status === "HOLDING" || status === "PROMOTED") {
    // Trade-eligible coverage with no position on the row: the status alone.
    return {
      label: d.label,
      dotClass: d.dotClass,
    };
  }

  // INVALIDATED / ARCHIVED / SUPERSEDED — the status alone.
  return {
    label: d.label,
    dotClass: d.dotClass,
  };
}

// ── Component ────────────────────────────────────────────────────────────────

export function ThesisRow({ thesis: t, showTicker = true }: ThesisRowProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const sources = parseSources(t.sourcesUsed);
  const banner = buildRowBanner(t);

  const deltaPct = t.priceChange?.percent ?? null;

  return (
    <div className="rounded-xl border bg-background overflow-hidden">

      {/* ── Stock row ── */}
      {showTicker && (
        <div className="flex items-center gap-2 px-4 py-2.5 border-b">
          <StockLogo ticker={t.ticker} size="md" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{t.companyName ?? t.ticker}</p>
            {t.companyName && <p className="font-mono text-[11px] text-muted-foreground">{t.ticker}</p>}
          </div>
          <div className="flex items-center gap-2">
            {t.currentPrice != null && <span className="text-base tabular-nums">{$(t.currentPrice)}</span>}
            {deltaPct != null && <PctArrow value={deltaPct} />}
          </div>
        </div>
      )}

      {/* ── Price chart (feed cards only) ── */}
      {/* Perplexity-style inline chart for the names you're actually tracking.
          Opt-in: only renders when the feed forwarded candles AND the thesis
          is WATCHING/HOLDING (a passed/retired thesis has nothing to track).
          Fixed 1M window, no vertical markers — open the sheet for those.
          See docs/plans/THESIS_VISUALIZATION.md. */}
      {t.candles &&
        t.candles.length >= 2 &&
        (t.status === "WATCHING" || t.status === "HOLDING") && (
          <div className="px-4 py-3 border-b">
            <ThesisChart
              ticker={t.ticker}
              candles={t.candles}
              direction={t.direction === "SHORT" ? "SHORT" : "LONG"}
              current={t.currentPrice ?? null}
              addedAt={t.createdAt ?? null}
              variant="card"
            />
          </div>
        )}

      {/* ── Body: status line + summary ── */}
      <div className="px-4 py-3 space-y-2">
        {banner ? (
          <TradeStatement
            label={banner.label}
            dotClass={banner.dotClass}
            dot={
              banner.agentWatched ? (
                <span className="agent-watch-dot size-2 rounded-full shrink-0 self-center bg-foreground" />
              ) : undefined
            }
            labelClassName={banner.agentWatched ? "shimmer-text" : undefined}
            sentence={null}
          />
        ) : null}
        <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3">
          {t.reasoningSummary}
        </p>
      </div>

      {/* ── 4. Footer ── */}
      <div className="px-4 py-2 flex items-center gap-2">
        {sources.length > 0 && (
          <div className="flex items-center gap-1">
            <div className="flex -space-x-1">
              {sources.slice(0, 4).map((s, i) => {
                const d = s.url ? domain(s.url) : null;
                return d ? <span key={i} className="rounded-full border border-background" style={{ zIndex: 4 - i }}><Favicon domain={d} size={14} /></span> : null;
              })}
            </div>
            <span className="text-[11px] text-muted-foreground tabular-nums">{sources.length} sources</span>
          </div>
        )}
        {t.createdAt && (
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {sources.length > 0 && <span className="opacity-30 mx-0.5">·</span>}
            {formatDate(t.createdAt)}
          </span>
        )}
        <div className="flex items-center gap-1 ml-auto">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setSheetOpen(true); }}
            className="inline-flex items-center h-7 px-2.5 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          >
            Details
          </button>
          {t.runId && (
            <a href={`/runs/${t.runId}`} className="inline-flex items-center h-7 px-2.5 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-accent transition-colors">
              View run
            </a>
          )}
        </div>
      </div>

      <ThesisSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        thesis_id={t.id}
        ticker={t.ticker}
        direction={t.direction === "LONG" || t.direction === "SHORT" ? t.direction : null}
        reasoning_summary={t.reasoningSummary}
        company_name={t.companyName}
        status={
          t.status === "HOLDING" ||
          t.status === "WATCHING" ||
          t.status === "PROMOTED" ||
          t.status === "RETIRED" ||
          // P1-24: PASSED reaches the sheet so its isPass keys on status, not
          // the direction prop (a pass now stores direction=null).
          t.status === "PASSED"
            ? t.status
            : undefined
        }
      />
    </div>
  );
}
