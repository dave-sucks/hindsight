"use client";

/**
 * ThesisSheet — standalone sheet body extracted from thesis-card.tsx.
 *
 * Exports:
 *  - ThesisSheetBody: raw content (no Sheet wrapper). Used by ThesisCard.
 *  - ThesisSheet: controlled Sheet wrapping ThesisSheetBody. Used by
 *    ThesisCardRenderer and any surface that needs to open the sheet
 *    programmatically without the card trigger.
 */

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLivePoll } from "@/hooks/useLivePoll";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { EarningsCard } from "@/components/domain/earnings-card";
import { ThesisChart } from "@/components/domain/thesis-chart";
import { PriceChange } from "@/components/ui/price-change";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ChipTabs } from "@/components/ui/chip-tabs";
import { ThesisHeader } from "@/components/domain/thesis-header";
import { TradeSummary } from "@/components/domain/trade-summary";
import { Transactions } from "@/components/trades/Transactions";
import type { FillFacts } from "@/lib/stocks/stock-history";
import type { RangeMove } from "@/components/stocks/StockPriceChart";
import { formatCurrency } from "@/lib/format";
import type { SourceChipData } from "@/components/chat/SourceChip";
import { RecentActivity, ThesisTimelineSection } from "@/components/agent/sheets/ThesisTimelineSection";
import { needsActionFlag } from "@/lib/agent/needs-action-line";
import { FlagNotificationIcon } from "@/components/ui/flag-notification-icon";
import { latestNoteView } from "@/lib/thesis/latest-note";
import { caseBullets, type CaseBullet } from "@/lib/thesis/case-bullets";
import { stripCitationTags } from "@/lib/thesis/clean-text";
import type { NeedsAction } from "@/lib/agent/needs-action";
import { agentWatchDays } from "@/lib/agent/triggers/agent-watch";
import {
  PlaybookLine,
  ThesisTriggersSection,
  type ThesisDossier,
  type QuoteResponse,
} from "@/components/agent/sheets/ThesisTriggersSection";
import type { StockCandle } from "@/lib/actions/finnhub.actions";
import type { AnalystCoverageData } from "@/lib/actions/analyst-coverage";
import type { EarningsResponse, FilingsResponse } from "@/lib/types/thesis-sheet";
import { describeFilingEvent } from "@/lib/market-data/sec-events";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionLabel } from "@/components/domain/section-label";
import {
  AnalystCards,
  researchCitationSources,
} from "@/components/domain/analyst-consensus";
import { SourceCitation } from "@/components/ai-elements/inline-citation";
import type { ThesisStatus } from "@/lib/thesis-status";
import { ChevronDown, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConvictionChip, OutlookChip, StockRow, type Conviction } from "@/components/domain/thesis-header";
import { cn } from "@/lib/utils";

// ─── Types (canonical definitions — re-exported from thesis-card.tsx) ─────────

export type ThesisCardData = {
  /**
   * Persisted Thesis row id. Optional because agent runs render the card
   * inline before the row commits. When present, the sheet shows the
   * Activity timeline section by fetching ThesisUpdate rows.
   */
  thesis_id?: string;
  ticker: string;
  // P1-24: a committed view (LONG/SHORT) or null. A pass stores direction=null
  // and is identified by status=PASSED, not by the direction column.
  direction: "LONG" | "SHORT" | null;
  reasoning_summary?: string;
  /** The stock's own triggers, each as its sentence (what a save hands back). */
  triggers?: string[];
  /** What we paid, on a holding. */
  paid?: number | null;
  hold_duration?: string;
  signal_types?: string[];
  sources?: SourceChipData[];
  pass_reason?: string;
  company_name?: string | null;
  // P1-24: PASSED is the researched-declined status (a pass now stores
  // direction=null). Threaded so the sheet's isPass keys on status.
  status?: "HOLDING" | "RETIRED" | "WATCHING" | "PROMOTED" | "PASSED";
  created_at?: string;
  /** Days between the agent's reviews; null = a plain watch (DAV-225). */
  agent_watch_days?: number | null;
  /**
   * Per-thesis "needs work today" annotation set by get_theses: the lead of
   * the stock's work list. Drives the flag on the read-theses table row.
   * null/undefined means no work needed.
   */
  needs_action?: NeedsAction | null;
  /** Each situation the stock is in, as its one wording (lib/agent/situations.ts `situationLabels`). */
  situations?: string[];
};

// ─── Sub-components ───────────────────────────────────────────────────────────

// StatusPill and ConvictionBadge live in components/domain/thesis-header.tsx —
// the ONE header the sheet and the trade page share.

// ── PositionRow ──
// Plain text, no card wrapper. Three stacked lines:
//   "Bought {N} shares at ${avg}, now trading at ${current}"
//   +$X ↗ N.NN%                                                (one size up)
//   "{LONG|SHORT} · target ${T} / stop ${S} · {HORIZON} horizon"
//
// The third line is the "intent" suffix — at-a-glance what kind of
// trade this is and where the exits are. Renders only when we have
// horizon/target/stop info to show.

// WatchingRow ("Watching for entry above $X") was deleted in this redesign.
// The headline is now coreBelief — the standing opinion — and the actual
// entry condition is read from the ENTER trigger below it. The derived
// headline duplicated trigger data, often got stale, and pre-empted the
// belief text from being the visual anchor.

// Per-block skeletons were deleted 2026-06-02. The sheet now does a single
// atomic load (see the ThesisSheetBody effect + the `loaded` gate): one full
// skeleton while every fetch is in flight, then the whole body renders once
// with complete data. Each block renders iff its value is present — no
// tri-state (`real : loading-skeleton : null`), no partial-paint window.

// TradeStructureBlock (Status · Horizon · Next review · Size) was deleted
// 2026-09-30. Dave: "For trade structure. No. lol. We just dont need it."
// Next review was a row of derived restatements: the review clock is a
// review-clock trigger and shows in the trigger list, the horizon is on
// the thesis body, and "Status" was an internal actionability enum nobody
// could name. Nothing here had a reader.

/**
 * The work flag over the stock's Activity: why a run will pick it up today,
 * named (`needsActionFlag`), with the other situations it is in. Absent when
 * nothing is flagged. The analysts' notes are the Activity rows below it.
 */
function WorkFlagLine({
  status,
  needsAction,
  situations,
  quoteLoading,
  quoteFailed,
}: {
  status: string;
  needsAction: NeedsAction | null;
  /** Every situation the stock is in, lead first; the ones the lead didn't put it in follow the flag. */
  situations: Array<{ name: string; text?: string; lead: boolean }>;
  quoteLoading: boolean;
  /** The live layer came back empty — we do not KNOW whether anything is flagged. */
  quoteFailed: boolean;
}) {

  // ONE flag line.
  // Each situation in the one wording the stock table and an agent's row print (situationLabels); the flag alone when a read carries no situations.
  const flag = needsAction ? needsActionFlag(needsAction) : null;
  const said = [...new Set(situations.map((x) => x.text ?? x.name))];
  const view = latestNoteView({
    status,
    hasNote: false,
    hasReasons: flag != null || said.length > 0,
    quoteLoading,
    quoteFailed,
  });
  if (!view) return null;
  // Nothing while the live layer loads, and no wrapper when there is nothing
  // to say: an empty element still takes a slot in the stack's spacing, which
  // read as a double gap under the chips (2026-11-04).
  if (view.flags === "hidden" || view.flags === "loading") return null;

  return (
    <>
      {view.flags === "reasons" ? (
        // The lead flag, then the other situations the stock is in. With no
        // work flag, the situations alone are why the morning read lists it.
        <p className="flex items-center gap-1.5 text-sm text-foreground">
          <FlagNotificationIcon className="size-4 shrink-0" />
          <span>
            Flagged for review — {said.length > 0 ? said.join(" · ") : flag ? `${flag.name}${flag.detail ? `: ${flag.detail}` : ""}` : null}
          </span>
        </p>
      ) : view.flags === "unchecked" ? (
        // The flags are computed against the live price. Without one we do
        // not know whether this stock is flagged, and saying "nothing" would
        // be a clean-looking answer to a question we could not ask.
        <p className="text-sm text-muted-foreground">
          Couldn&apos;t reach the live price, so the work flags couldn&apos;t be checked.
        </p>
      ) : null}
    </>
  );
}

/**
 * "Written Nov 25 at $569.30": when a part of the thesis was written and the
 * stock's price then, for its label (the opinion's and the belief's). Null
 * without a date.
 */
function writtenLabel(written: { at: string; price: number | null } | null | undefined): string | null {
  const at = written ? new Date(written.at) : null;
  if (!at || !Number.isFinite(at.getTime())) return null;
  const day = at.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `Written ${day}${written?.price != null ? ` at ${formatCurrency(written.price)}` : ""}`;
}

/** A label and its written line, "Current opinion · Written Dec 3 at $701.22". */
function WrittenLabel({ label, written, action }: { label: string; written: string | null; action?: ReactNode }) {
  return (
    <SectionLabel action={action}>
      <span className="tabular-nums">
        {label}
        {written ? ` · ${written}` : ""}
      </span>
    </SectionLabel>
  );
}

/** The label over a section of the Research tab, as the tab has always drawn it. */
function Label({ children }: { children: ReactNode }) {
  return <SectionLabel>{children}</SectionLabel>;
}

/** A labelled section, exposed on the tab. */
function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

/** A sentence as the Writer stored it: the citation tags removed, a **bold** lead drawn bold. */
function Prose({ text }: { text: string }) {
  const parts = stripCitationTags(text).split("**");
  if (parts.length < 3) return <>{parts.join("")}</>;
  return <>{parts.map((part, i) => (i % 2 === 1 ? <strong key={i} className="font-medium">{part}</strong> : part))}</>;
}

/** Bullets, each with its source pill when it names one. */
function Bullets({ items }: { items: ReadonlyArray<CaseBullet> }) {
  return (
    <ul className="space-y-1.5">
      {items.map((b, i) => (
        <li key={i} className="flex gap-2 text-sm text-foreground leading-relaxed">
          <span className="text-muted-foreground/50 select-none">•</span>
          <span className="flex-1">
            <Prose text={b.text} />
            {b.citation ? (
              <>
                {" "}
                <SourceCitation sources={researchCitationSources([b.citation])} />
              </>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ── FilingsBlock ───────────────────────────────────────────────────────
// What this company told the SEC in the last month, live off EDGAR when the
// sheet opens — the serious and material filings only, since the routine
// ones (earnings results, press releases, exhibits) are noise on a sheet.
// One line, each filing linked. Renders nothing when there are none, and
// says so plainly when EDGAR couldn't be read — "no filings" would be a
// different claim. See docs/plans/SEC_FILINGS.md §8.

function FilingsBlock({ data }: { data: FilingsResponse }) {
  const worthALook = data.filings.filter((f) => f.tier !== "CONTEXT");
  if (!data.error && worthALook.length === 0) return null;

  return (
    <Section label="Filings">
      {data.error ? (
        <p className="text-sm text-muted-foreground">SEC filings unavailable — {data.error}.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
          {worthALook.slice(0, 4).map((f, i) => (
            <span key={f.accession} className="inline-flex items-center gap-1.5">
              {i > 0 && <span className="text-muted-foreground/40">·</span>}
              <span className="text-muted-foreground tabular-nums">
                {new Date(`${f.filedDate}T00:00:00Z`).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                })}
              </span>
              <a
                href={f.url}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "font-medium underline-offset-4 hover:underline",
                  f.tier === "RED" ? "text-red-500" : "text-foreground",
                )}
              >
                {describeFilingEvent(f)}
              </a>
            </span>
          ))}
        </div>
      )}
    </Section>
  );
}

/** Writer text for the sheet: the citation tags removed; null when empty. */
function clean(v: string | null | undefined): string | null {
  return v?.trim() ? stripCitationTags(v) : null;
}

/**
 * The current opinion (the owner's design, 2026-12-04): its label with when
 * it was written and the price then; the first paragraph large; then the rest
 * of the opinion and the conviction's reason under a fade that a ghost button
 * opens. The outlook and the conviction sit in the button's row: the
 * opinion's two scores. Every paragraph is the analyst's own.
 */
function OpinionBlock({ state }: { state: ThesisDossier }) {
  const [lead, ...rest] = (state.outlookReason ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const reason = clean(state.convictionRationale);
  const conviction = (state.conviction ?? null) as Conviction | null;
  const more = rest.length > 0 || reason != null;
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreId = useId();
  // Whether the closed fade hides anything: a rest short enough to show whole gets no button.
  useLayoutEffect(() => {
    const el = moreRef.current;
    if (!el || open) return;
    const check = () => setClipped(el.scrollHeight > el.clientHeight + 1);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, state.outlookReason, reason]);
  if (!lead) return null;
  const button = more && (clipped || open);
  return (
    <div className="space-y-2">
      <WrittenLabel label="Current opinion" written={writtenLabel(state.opinionWritten)} />
      <p className="text-lg font-normal text-foreground leading-relaxed">
        <Prose text={lead} />
      </p>
      {more ? (
        <div className="relative">
          <div ref={moreRef} id={moreId} className={cn("space-y-3 text-sm text-foreground leading-relaxed", !open && "max-h-20 overflow-hidden")}>
            {rest.map((p, i) => (
              <p key={i}>
                <Prose text={p} />
              </p>
            ))}
            {reason ? (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Why {conviction ? `${conviction.charAt(0)}${conviction.slice(1).toLowerCase()} conviction` : "this conviction"}
                </p>
                <p>{reason}</p>
              </div>
            ) : null}
          </div>
          {!open && clipped ? (
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-background to-transparent" />
          ) : null}
        </div>
      ) : null}
      {state.outlook || conviction || button ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <OutlookChip outlook={state.outlook} />
          <ConvictionChip conviction={conviction} />
          {button ? (
            <span className="ml-auto">
              <Button variant="ghost" size="xs" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={moreId}>
                {open ? "Show less" : "Show more"}
                <ChevronDown data-icon="inline-end" className={cn("transition-transform", open && "rotate-180")} />
              </Button>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The Thesis tab, first (the owner's order, 2026-12-04): our view of the
 * stock, top to bottom. The work flag; the current opinion with its outlook
 * and conviction; the core belief, with the date the Writer wrote it, and
 * its KPIs, which test it; the triggers under the playbook they come from;
 * the Agent insights. What is about the company, whatever we think of it, is
 * the Company tab.
 */
function ThesisView({
  state,
  flag,
  href,
  triggers,
  insights,
}: {
  state: ThesisDossier;
  /** The work flag line. */
  flag: ReactNode;
  /** Where View thesis goes; null when this is the thesis's fullest page. */
  href: string | null;
  /** The triggers under their playbook, or the playbook alone where the surface hides the triggers. */
  triggers: ReactNode;
  /** The newest Activity lines with a paragraph. */
  insights: ReactNode;
}) {
  const belief = clean(state.coreBelief);
  const kpis = (state.kpis ?? []).filter(Boolean).map((text) => ({ text }));
  const viewed = clean(state.outlookReason) != null || belief != null || kpis.length > 0;
  return (
    <>
      <div className="space-y-4">
        {flag}
        {viewed ? <OpinionBlock state={state} /> : <p className="text-sm text-muted-foreground">No research on this stock yet.</p>}
      </div>

      {belief ? (
        <div className="space-y-2">
          <WrittenLabel
            label="Core belief"
            written={writtenLabel(state.writtenUp)}
            action={
              href ? (
                <Link href={href} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">
                  View thesis
                </Link>
              ) : null
            }
          />
          <p className="text-base text-foreground leading-relaxed">{belief}</p>
        </div>
      ) : null}

      {kpis.length > 0 ? (
        <Section label="KPIs">
          <Bullets items={kpis} />
        </Section>
      ) : null}

      {triggers}
      {insights}
    </>
  );
}

/**
 * The Company tab (the owner, 2026-12-04): the stock, whatever we think of
 * it. Who the company is (the Writer's two sentences) with its facts as
 * chips; the stock page's key stats; the bull and the bear case, the debate
 * our belief takes a side in; the filings; on the sheet, Wall Street and the
 * earnings record. A row written before the company line shows nothing
 * there, never a placeholder.
 */
function CompanyView({
  state,
  filings,
  chips,
  stats,
  cards,
}: {
  state: ThesisDossier;
  filings: FilingsResponse | null;
  /** The exchange, the industry and the website. */
  chips: ReactNode;
  /** The stock page's range bars and key stats. */
  stats?: ReactNode;
  /** Wall Street and the earnings record, where the surface has no sidebar for them. */
  cards?: ReactNode;
}) {
  const company = clean(state.company);
  const bull = caseBullets(state.bullCase);
  const bear = caseBullets(state.bearCase);
  return (
    <>
      <div className="space-y-2">
        {company ? (
          <p className="text-lg font-normal text-foreground leading-relaxed">{company}</p>
        ) : bull.length === 0 && bear.length === 0 ? (
          <p className="text-sm text-muted-foreground">No research on this company yet.</p>
        ) : null}
        {chips}
      </div>

      {stats}

      {bull.length > 0 ? (
        <Section label="Bull case">
          <Bullets items={bull} />
        </Section>
      ) : null}

      {bear.length > 0 ? (
        <Section label="Bear case">
          <Bullets items={bear} />
        </Section>
      ) : null}

      {filings ? <FilingsBlock data={filings} /> : null}

      {cards}
    </>
  );
}

// ── TerminalStatusAlert ─────────────────────────────────────────────────
// Renders a single Alert when the thesis is in a terminal state. Tells
// the user *why* the thesis ended + when, so the rest of the sheet
// (entry levels, triggers, etc.) reads as history rather than as live
// state. Added 2026-05-18 (THESIS_CLEANUP PR-2) — both reasons were
// fetched but never rendered.
function TerminalStatusAlert({
  status,
  retiredReason,
  closedAt,
  closeReason,
  invalidatedAt,
  invalidReason,
}: {
  status: ThesisStatus | undefined;
  retiredReason: string | null;
  closedAt: string | null;
  closeReason: string | null;
  invalidatedAt: string | null;
  invalidReason: string | null;
}) {
  // CLOSED is deliberately NOT handled here. A closed position renders
  // inside TradeBlock ("Bought N @ $X, closed at $Y" + realized P&L + close
  // reason) — the single source of truth for the closed trade state. This
  // banner exists only for terminal states with NO trade to show:
  // INVALIDATED (thesis disproven) and ARCHIVED (walked away from the
  // watchlist without ever trading).
  // P1-24 B3: legacy INVALIDATED/ARCHIVED collapse into RETIRED + retiredReason.
  // Show the banner only for the no-trade terminals: legacy INVALIDATED /
  // ARCHIVED, or RETIRED with reason INVALIDATED / DROPPED. RETIRED+SOLD has a
  // real trade (TradeBlock owns it) and RETIRED+REPLACED is shown via
  // supersession — skip both, same as CLOSED.
  const retiredNoTrade =
    status === "RETIRED" &&
    (retiredReason === "INVALIDATED" || retiredReason === "DROPPED");
  if (!retiredNoTrade) {
    return null;
  }
  // RETIRED+INVALIDATED tracks invalidatedAt/invalidReason; RETIRED+DROPPED
  // ("walked away" without a trade outcome) reuses closedAt/closeReason.
  const isInvalid = retiredReason === "INVALIDATED";
  const date = isInvalid ? invalidatedAt : closedAt;
  const reason = isInvalid ? invalidReason : closeReason;
  if (!date && !reason) return null;
  const title = isInvalid ? "Thesis invalidated" : "Thesis archived";
  const formattedDate = date
    ? new Date(date).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;
  return (
    <Alert>
      <AlertTitle>{title}{formattedDate ? ` · ${formattedDate}` : ""}</AlertTitle>
      {reason ? <AlertDescription>{reason}</AlertDescription> : null}
    </Alert>
  );
}

// AnalystConsensusWidget lives in components/domain/analyst-consensus.tsx —
// the ONE Street-view widget shared with the stock page sidebar.

// ─── ThesisSheetBody ──────────────────────────────────────────────────────────

// One skeleton for the ENTIRE sheet — shown while the atomic load is in flight.
// Mirrors the real layout (identity header, price line, trade block, thesis
// paragraph, chart) so there's no layout jump when the real content swaps in.
/** The body's skeleton: price line, trade block, chart, paragraph. */
export function ThesisBodySkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-20 w-full rounded-lg" />
      <Skeleton className="h-[300px] w-full rounded-lg" />
      <div className="space-y-2">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-11/12" />
        <Skeleton className="h-5 w-3/4" />
      </div>
    </div>
  );
}

function ThesisSheetSkeleton() {
  return (
    <div className="px-4 pb-6 pt-2 space-y-5">
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <Skeleton className="size-11 rounded-lg shrink-0" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-3 w-28" />
          </div>
        </div>
        <ThesisBodySkeleton />
      </div>
    </div>
  );
}

// The sheet's ENTIRE contract: which thesis. Everything rendered is fetched by
// thesis_id — the durable dossier (GET /api/theses/:id) gates the paint, then
// the live layers (quote, candles, coverage) hydrate their own regions. No
// row-snapshot props, no second source. (Callers still hand ThesisSheet full
// ThesisCardData for back-compat; the wrapper forwards only these two fields.)
export interface ThesisSheetBodyProps {
  /** Persisted Thesis id — the sheet loads everything by this. */
  thesis_id?: string;
  /** Only used before/without a load: skeleton a11y + the error state. */
  ticker: string;
}

/** Everything the sheet loads for one thesis, by id. */
export interface ThesisSheetData {
  state: ThesisDossier | null;
  loaded: boolean;
  quote: QuoteResponse | null;
  quoteLoading: boolean;
  earnings: EarningsResponse | null;
  filings: FilingsResponse | null;
  candles: StockCandle[] | null;
  candlesLoading: boolean;
  coverage: AnalystCoverageData | null;
  coverageLoading: boolean;
  /** Re-fetch the dossier + quote after a trigger edit or a send-to-agent. */
  refresh: () => void;
}

/**
 * The sheet's data, as a hook, so the sheet and the trade page load the same
 * thesis the same way. Durable-first paint, progressive live hydration:
 *   • GET /api/theses/:id                  → dossier (DB only) — GATES paint
 *   • GET /api/theses/:id/quote            → price + PnL + resolved (Finnhub)
 *   • GET /api/stocks/candles?symbols=…    → price chart (Alpaca)
 *   • GET /api/theses/:id/analyst-coverage → Wall Street (ratings + targets)
 * Each live layer has its own loading flag driving a region-level skeleton.
 */
export function useThesisSheetData(
  thesis_id: string | undefined,
  ticker: string,
  /** The trade page's own position row; the sheet takes the thesis's current one. */
  positionId?: string | null,
): ThesisSheetData {
  const [state, setState] = useState<ThesisDossier | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(true);
  // Earnings + filings: own regions, never gate the paint, no skeleton (the
  // block simply appears when the vendor answers; absence is a valid state).
  const [earnings, setEarnings] = useState<EarningsResponse | null>(null);
  const [filings, setFilings] = useState<FilingsResponse | null>(null);
  const [candles, setCandles] = useState<StockCandle[] | null>(null);
  const [candlesLoading, setCandlesLoading] = useState(true);
  const [coverage, setCoverage] = useState<AnalystCoverageData | null>(null);
  const [coverageLoading, setCoverageLoading] = useState(true);
  // Bumped after a trigger edit so the dossier re-fetches and the open sheet
  // reflects the new value without a manual reopen (live layers don't move).
  const [refreshKey, setRefreshKey] = useState(0);
  // The header price re-pulls on the live cadence while the sheet is open.
  const [liveTick, setLiveTick] = useState(0);
  useLivePoll(() => setLiveTick((n) => n + 1));

  // Re-gate (show the skeletons) only when a DIFFERENT thesis opens — NOT on a
  // refreshKey bump from a trigger edit, which swaps the dossier in place. Clear
  // the live data too, not just the loading flags: otherwise an in-place
  // thesis_id switch briefly renders the PREVIOUS thesis's price/chart/coverage.
  useEffect(() => {
    setLoaded(false);
    setQuote(null);
    setCandles(null);
    setCoverage(null);
    setEarnings(null);
    setFilings(null);
    setQuoteLoading(true);
    setCandlesLoading(true);
    setCoverageLoading(true);
  }, [thesis_id]);

  useEffect(() => {
    if (!thesis_id) return;
    let cancelled = false;
    fetch(`/api/theses/${thesis_id}/earnings`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: EarningsResponse | null) => {
        if (!cancelled) setEarnings(json);
      })
      .catch(() => {
        /* absent block is the failure state */
      });
    return () => {
      cancelled = true;
    };
  }, [thesis_id]);

  useEffect(() => {
    if (!thesis_id) return;
    let cancelled = false;
    fetch(`/api/theses/${thesis_id}/filings`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: FilingsResponse | null) => {
        if (!cancelled) setFilings(json);
      })
      .catch(() => {
        /* absent block is the failure state */
      });
    return () => {
      cancelled = true;
    };
  }, [thesis_id]);

  // Durable dossier — the ONLY fetch that gates the paint. Re-runs on a
  // trigger edit (refreshKey) to swap the new triggers in place.
  useEffect(() => {
    if (!thesis_id) return;
    let cancelled = false;
    fetch(`/api/theses/${thesis_id}${positionId ? `?position=${encodeURIComponent(positionId)}` : ""}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: ThesisDossier | null) => {
        if (cancelled) return;
        setState(json);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [thesis_id, positionId, refreshKey]);

  // Quote ALSO re-fetches on refreshKey: it carries the `resolved` envelope,
  // whose actionability is computed from the thesis's triggers, so a trigger
  // edit must re-resolve it (candles/coverage don't move on a trigger edit).
  // quoteLoading is NOT set here — a refetch updates price + resolved in
  // place without flashing the header skeleton.
  useEffect(() => {
    if (!thesis_id) return;
    let cancelled = false;
    fetch(`/api/theses/${thesis_id}/quote`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: QuoteResponse | null) => {
        if (!cancelled) setQuote(json);
      })
      .catch(() => {
        if (!cancelled) setQuote(null);
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [thesis_id, refreshKey, liveTick]);

  useEffect(() => {
    if (!thesis_id) return;
    // No ticker → nothing to chart; clear the loading flag so the chart region
    // doesn't sit on an eternal skeleton (the reset effect set it true).
    if (!ticker) {
      setCandlesLoading(false);
      return;
    }
    let cancelled = false;
    setCandlesLoading(true);
    fetch(`/api/stocks/candles?symbols=${encodeURIComponent(ticker)}&days=400`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { candles?: Record<string, StockCandle[]> } | null) => {
        if (cancelled) return;
        setCandles(json?.candles?.[ticker.toUpperCase()] ?? null);
      })
      .catch(() => {
        if (!cancelled) setCandles(null);
      })
      .finally(() => {
        if (!cancelled) setCandlesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [thesis_id, ticker]);

  useEffect(() => {
    if (!thesis_id) return;
    let cancelled = false;
    setCoverageLoading(true);
    fetch(`/api/theses/${thesis_id}/analyst-coverage`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: AnalystCoverageData | null) => {
        if (!cancelled) setCoverage(json);
      })
      .catch(() => {
        if (!cancelled) setCoverage(null);
      })
      .finally(() => {
        if (!cancelled) setCoverageLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [thesis_id]);

  return {
    state,
    loaded,
    quote,
    quoteLoading,
    earnings,
    filings,
    candles,
    candlesLoading,
    coverage,
    coverageLoading,
    refresh: () => setRefreshKey((k) => k + 1),
  };
}

// ─── ThesisBody ──────────────────────────────────────────────────────────────
// Everything under the header, the same on the sheet and the trade page: the
// price with the chart's selected move, then the tabs. Thesis is our view
// (ThesisView: the opinion, the belief and its KPIs, the triggers, the newest
// Activity lines with a note); Company is the stock, whatever we think of it
// (CompanyView); Activity is the whole list (the owner's order, 2026-12-04).
//   surface "sheet": the trade banner shows for a held or closed position and
//                    the stock cards (Wall Street, earnings) close the Company tab.
//   surface "page":  the page's right-hand column carries the position card
//                    and the stock cards beside every tab, so the banner shows
//                    only while a proposal waits on you.
export function ThesisBody({
  data,
  thesis_id,
  ticker,
  surface,
  displayName,
  stockHref,
  aside,
  moreTabs,
  overviewStats,
  transactions,
  showTriggers = true,
  showActivity = true,
}: {
  data: ThesisSheetData & { state: ThesisDossier };
  thesis_id?: string;
  ticker: string;
  surface: "sheet" | "page";
  /** The company's name for the stock row; the quote's when omitted. */
  displayName?: string;
  /** Where the stock row links; null on the stock's own page. */
  stockHref?: string | null;
  /**
   * The page's right-hand cards. Rendered beside the tab panels, under the
   * tab row, so they start level with the chart instead of with the price.
   */
  aside?: ReactNode;
  /** More tabs after Transactions (the stock page's Fundamentals and News). */
  moreTabs?: Array<{ label: string; content: ReactNode }>;
  /** The stock page's range bars and key stats, under the company line on the Company tab. */
  overviewStats?: ReactNode;
  /** The Transactions tab's fills. Omitted, the thesis's own trades' fills (the route's). */
  transactions?: FillFacts[];
  /** The stock page hides the plan: it is the stock, not the trade. */
  showTriggers?: boolean;
  /** The stock page has no Activity tab: the thesis's list is the thesis's. */
  showActivity?: boolean;
}) {
  const { state, quote, quoteLoading, earnings, filings, candles, candlesLoading, coverage, coverageLoading, refresh } = data;
  const extraTabs = moreTabs ?? [];
  // What the chart's selected range shows; the price row prints it.
  const [move, setMove] = useState<RangeMove | null>(null);
  // The open tab: Agent insights' "View all" opens Activity; the position card opens Transactions.
  const [tab, setTab] = useState("thesis");
  // The stock row sticks to the top; once the price row has scrolled under it, the row shows the price instead of the name.
  const priceRowRef = useRef<HTMLDivElement>(null);
  const [priceScrolledOff, setPriceScrolledOff] = useState(false);
  useEffect(() => {
    const el = priceRowRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setPriceScrolledOff(!e.isIntersecting), { rootMargin: "-48px 0px 0px 0px", threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // ── Derived — durable from `state`, live from the hydration states ────────
  const liveStatus = state.status as ThesisStatus;
  const position = state.position;
  // P1-24: a pass is identified by status=PASSED (direction is null on a pass).
  const isPass = state.status === "PASSED";
  const direction: "LONG" | "SHORT" | null =
    state.direction === "LONG" || state.direction === "SHORT"
      ? state.direction
      : null;

  // The price row's move. On 1D it is the quote's own day change — the live
  // price against yesterday's close, the same number the ticker tape shows.
  // On every other range it is what the chart shows for that stretch.
  const dayMove =
    quote?.dayChange != null ? { dollars: quote.dayChange, pct: quote.dayChangePct } : null;
  const shownMove =
    move == null || move.range === "1D"
      ? (dayMove ?? (move ? { dollars: move.dollars, pct: move.pct } : null))
      : { dollars: move.dollars, pct: move.pct };

  const pendingProposal = position?.pendingProposal ?? null;

  // Wall Street: the consensus card, live. It hydrates on its own boundary so
  // it never blocks the chart; skeleton until it lands.
  const wallStreet =
    coverageLoading && !coverage ? (
      <Skeleton className="h-40 w-full rounded-lg" />
    ) : (
      <AnalystCards coverage={coverage} currentPrice={quote?.currentPrice ?? null} entry={position && !position.closed ? position.avgCost : null} />
    );

  // The active position, one element in two looks (the owner's design,
  // 2026-11-05): the banner under the price on the sheet, the card at the top
  // of a page's sidebar, each in every state. On a page its click opens the
  // Transactions tab; on the sheet it opens the trade's page.
  // The Transactions tab's fills: the stock page hands in the stock's; the sheet and the trade page have the thesis's.
  const fills: FillFacts[] = transactions ?? state.fills ?? [];
  const tradeProps = position
    ? {
        position,
        pnl: quote?.positionPnl ?? null,
        pendingProposal,
        direction,
        onOpen: surface === "page" ? () => setTab("transactions") : undefined,
        trades: state.trades ?? null,
        // The newest analyst paragraph on the stock, for the page card's foot.
        note: (state.noted ?? [])[0]?.rationale ?? null,
        ticker,
        analystId: state.analystId,
        fills,
      }
    : null;
  const tradeBanner = tradeProps && surface === "sheet" ? <TradeSummary look="banner" {...tradeProps} /> : null;
  const tradeCard = tradeProps && surface === "page" ? <TradeSummary look="card" {...tradeProps} /> : null;
  // The stock cards — Wall Street, the earnings record — built once. With a
  // sidebar (the page) they go there; without one (the sheet) they close the
  // Company tab.
  // One tight group (the owner, 2026-11-06): the three cards sit close, apart from the section gap around them.
  const stockCards = (
    <div className="space-y-3">
      {wallStreet}
      {earnings ? <EarningsCard data={earnings} streetEps={coverage?.eps?.nextQuarter ?? null} /> : null}
    </div>
  );

  // The page's two columns: the chart and the tabs on the left, the cards on
  // the right. The price row sits above both, with the header, so the chart
  // and the first card start level (the owner, 2026-11-05).
  const noted = state.noted ?? [];

  const columns = cn(surface === "page" && "grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]");
  // The stock's facts as chips under the company line (the conviction moved to the opinion's row, 2026-12-04).
  const website = quote?.website ?? null;
  const host = website ? website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : null;
  const facts = [quote?.exchange, quote?.industry].filter((v): v is string => Boolean(v?.trim()));
  const factChips =
    facts.length > 0 || host ? (
      <div className="flex flex-wrap items-center gap-1.5">
        {facts.map((f) => (
          <Badge key={f} variant="fact" shape="square">{f}</Badge>
        ))}
        {host && website ? (
          <Badge variant="fact" shape="square" render={<a href={website} target="_blank" rel="noopener noreferrer" />}>
            {host}
            <ExternalLink />
          </Badge>
        ) : null}
      </div>
    ) : null;
  // Whether it needs work today (DAV-304): the one line, at the top of the Thesis tab.
  const workFlag = (
    <WorkFlagLine
      status={state.status}
      needsAction={quote?.needsAction ?? null}
      situations={quote?.situations ?? []}
      quoteLoading={quoteLoading}
      quoteFailed={!quoteLoading && quote == null}
    />
  );
  // Where the Thesis tab's View thesis goes: the stock's page (the owner, 2026-11-06: the trade's own page opens only from the sheet's expand); nothing when this is the stock's page.
  const thesisHref = stockHref === null ? null : `/stocks/${ticker}`;
  const sideColumn =
    surface === "page" ? (
      <div className="hidden lg:block space-y-4">
        {tradeCard}
        {aside}
        {stockCards}
      </div>
    ) : null;

  // ── The tabs, in order: Thesis · Company · Activity (not on the stock page) · Transactions · the page's own ──
  // The playbook heads the triggers it wrote; where the surface hides the triggers (the stock page) it stands alone.
  const playbook = state.playbook ? { name: state.playbook.name, line: state.playbook.line, horizon: state.horizon } : null;
  const triggers =
    showTriggers && thesis_id ? (
      <ThesisTriggersSection
        thesisId={thesis_id}
        data={state}
        direction={direction}
        editable={!isPass && (liveStatus === "HOLDING" || liveStatus === "WATCHING")}
        onChanged={refresh}
        streetMissing={!coverageLoading && coverage?.priceTargets == null}
        playbook={playbook}
      />
    ) : playbook ? (
      <Section label="Playbook">
        <PlaybookLine {...playbook} />
      </Section>
    ) : null;
  const thesisContent = (
    <ThesisView
      state={state}
      flag={workFlag}
      href={thesisHref}
      triggers={triggers}
      insights={
        // Agent insights: the newest 5 Activity lines with a written paragraph, in the Activity tab's own design.
        <RecentActivity items={noted} triggers={state.triggers} onViewAll={showActivity ? () => setTab("activity") : undefined} />
      }
    />
  );
  const companyContent = (
    <CompanyView state={state} filings={filings} chips={factChips} stats={overviewStats} cards={surface === "sheet" ? stockCards : null} />
  );
  const activityContent = (
    <>
      {thesis_id ? (
        <ThesisTimelineSection
          thesisId={thesis_id}
          triggers={state.triggers}
          provenance={state.sourceKind ? { sourceKind: state.sourceKind, rationale: state.sourceRationale ?? null } : null}
        />
      ) : (
        <p className="text-xs text-muted-foreground">No activity yet — this thesis hasn&apos;t been persisted.</p>
      )}
    </>
  );
  const tabs: Array<{ value: string; label: string; content: ReactNode }> = [
    { value: "thesis", label: "Thesis", content: thesisContent },
    { value: "company", label: "Company", content: companyContent },
    ...(showActivity ? [{ value: "activity", label: "Activity", content: activityContent }] : []),
    {
      value: "transactions",
      label: "Transactions",
      content: (
        <Transactions
          ticker={ticker}
          fills={fills}
          openThesis={surface === "page"}
          held={position && !position.closed && pendingProposal?.intent !== "OPEN" ? { shares: position.quantity, avgCost: position.avgCost } : null}
          currentPrice={quote?.currentPrice ?? null}
        />
      ),
    },
    ...extraTabs.map((t) => ({ value: t.label.toLowerCase(), label: t.label, content: t.content })),
  ];
  const tabOptions = tabs.map((t) => ({ value: t.value, label: t.label }));

  const condensedPrice =
    quote?.currentPrice != null ? (
      <div className="flex items-center gap-2 whitespace-nowrap">
        <span className="text-lg font-normal tabular-nums">{formatCurrency(quote.currentPrice)}</span>
        {shownMove ? <PriceChange dollarChange={shownMove.dollars} percentChange={shownMove.pct} size="lg" /> : null}
      </div>
    ) : null;

  return (
    <div className="flex flex-col gap-4">
      {/* ── The stock row, stuck to the top as you scroll (the owner, 2026-11-05); the price takes the name's place once the price row is under it ── */}
      <StockRow
        ticker={ticker}
        displayName={displayName ?? quote?.companyName ?? ticker}
        href={stockHref}
        condensed={priceScrolledOff}
        price={condensedPrice}
        className="sticky top-0 z-20 -my-2 bg-background py-2"
      />

      {/* ── The price closes the header (the owner's order, 2026-11-05): the live price and the selected range's move, one size up on desktop, above both columns; on the sheet the trade under it ── */}
      {/* Hydrates from /quote after the dossier paints: skeleton while in
          flight, nothing if the vendor failed (currentPrice null). */}
      <div ref={priceRowRef}>
        {quoteLoading ? (
          <Skeleton className="h-7 w-32 sm:h-8" />
        ) : quote?.currentPrice != null ? (
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
            <span className="text-xl font-medium tabular-nums sm:text-2xl">
              {formatCurrency(quote.currentPrice)}
            </span>
            {shownMove ? (
              <PriceChange dollarChange={shownMove.dollars} percentChange={shownMove.pct} size="xl" className="sm:text-2xl sm:[&_svg]:size-6" />
            ) : null}
          </div>
        ) : null}
      </div>
      {tradeBanner}

    <div className={columns}>
    <div className="min-w-0">
    <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-4">
      {/* ── Price chart (annotated), the first thing in the column ─── */}
      {/* Full price line with one line per price trigger and "Paid" on a holding, + "Watching"/"Bought"
          markers. Its selected range's move prints in the price row above,
          not inside the chart. */}
      {!isPass && candlesLoading ? (
        <Skeleton className="h-[300px] w-full rounded-lg" />
      ) : !isPass && candles && candles.length >= 2 ? (
        <ThesisChart
          ticker={ticker}
          candles={candles}
          direction={direction === "SHORT" ? "SHORT" : "LONG"}
          avgCost={position?.avgCost ?? null}
          priceLines={state.priceLines ?? null}
          current={quote?.currentPrice ?? null}
          addedAt={state.createdAt}
          enteredAt={position?.openedAt ?? null}
          soldAt={position?.closedAt ?? null}
          variant="full"
          onChange={setMove}
          showChange={false}
        />
      ) : null}

      {/* The sections, as chips: the chart is always worth the screen; the chips pick what sits under it. */}
      <ChipTabs options={tabOptions} value={tab} onChange={(v) => { if (v != null) setTab(String(v)); }} clearable={false} />

      {tabs.map((t) => (
        <TabsContent key={t.value} value={t.value} className="space-y-8">
          {t.content}
        </TabsContent>
      ))}
    </Tabs>
    </div>
    {sideColumn}
    </div>
    </div>
  );
}

// ─── ThesisSheetBody ──────────────────────────────────────────────────────────
// The sheet: the terminal-state alert, then the shared header, then the body.
export function ThesisSheetBody({ thesis_id, ticker }: ThesisSheetBodyProps) {
  const data = useThesisSheetData(thesis_id, ticker);

  // Skeleton until the DURABLE dossier settles, an honest error if it failed.
  // A sheet without a persisted id (e.g. a failed record_thesis card) has
  // nothing to load — that's the error state, not an eternal skeleton.
  if (!data.loaded && thesis_id) {
    return <ThesisSheetSkeleton />;
  }
  const state = data.state;
  if (!state) {
    return (
      <div className="px-4 py-16 text-center space-y-1">
        <p className="text-sm font-medium">Couldn&apos;t load this thesis</p>
        <p className="text-xs text-muted-foreground">
          {ticker} — the thesis data failed to load. Close and reopen the sheet to retry.
        </p>
      </div>
    );
  }

  return (
    <div className="px-4 pb-6 pt-3 space-y-4">
      {/* Terminal non-trade states only (INVALIDATED / DROPPED): why the thesis
          ended + when, so the rest reads as history. Returns null otherwise. */}
      <TerminalStatusAlert
        status={state.status as ThesisStatus}
        retiredReason={state.retiredReason ?? null}
        closedAt={state.closedAt ?? null}
        closeReason={state.closeReason ?? null}
        invalidatedAt={state.invalidatedAt ?? null}
        invalidReason={state.invalidReason ?? null}
      />
      <div className="space-y-3">
        <ThesisHeader
          ticker={ticker}
          status={state.status}
          agentWatchDays={agentWatchDays(state.triggers)}
          retiredReason={state.retiredReason ?? null}
          outlook={state.outlook ?? null}
          outlookReason={state.outlookReason ?? null}
          analystId={state.analystId}
          thesisId={thesis_id}
          onSent={data.refresh}
          surface="sheet"
          expandHref={state.position?.id ? `/trades/${state.position.id}` : `/stocks/${ticker}`}
          closeTrade={state.position?.id && !state.position.closed ? { tradeId: state.position.id } : null}
        />
        <ThesisBody data={{ ...data, state }} thesis_id={thesis_id} ticker={ticker} surface="sheet" />
      </div>
    </div>
  );
}

// ─── ThesisSheet — controlled standalone sheet ────────────────────────────────

// Accepts full ThesisCardData for caller back-compat, but the sheet loads
// everything by id — only thesis_id + ticker are actually consumed.
interface ThesisSheetProps extends ThesisCardData {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ThesisSheet({ open, onOpenChange, ...data }: ThesisSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" size="xl" floating showCloseButton={false} className="gap-0">
        <SheetHeader className="p-0">
          <SheetTitle className="sr-only">{data.ticker} Thesis</SheetTitle>
        </SheetHeader>
        <ThesisSheetBody thesis_id={data.thesis_id} ticker={data.ticker} />
      </SheetContent>
    </Sheet>
  );
}
