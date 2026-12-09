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

import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { PlaybookSheet } from "@/components/settings/PlaybookSetupsForm";
import { toast } from "sonner";
import { expectationLine } from "@/lib/thesis/expectation-line";
import { getPlaybookSettings, type PlaybookSetupView } from "@/lib/actions/playbook-settings.actions";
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
  ThesisTriggersSection,
  type ThesisDossier,
  type QuoteResponse,
} from "@/components/agent/sheets/ThesisTriggersSection";
import type { StockCandle } from "@/lib/actions/finnhub.actions";
import type { AnalystCoverageData } from "@/lib/actions/analyst-coverage";
import type { EarningsResponse } from "@/lib/types/thesis-sheet";
import { StockFilingsSection } from "@/components/filings/StockFilingsSection";
import { RangeBar } from "@/components/stocks/RangeBar";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionLabel } from "@/components/domain/section-label";
import { READING_TEXT } from "@/components/domain/reading-text";
import {
  AnalystCards,
  researchCitationSources,
} from "@/components/domain/analyst-consensus";
import { SourceCitation } from "@/components/ai-elements/inline-citation";
import { getThesisStatusDisplay, type ThesisStatus } from "@/lib/thesis-status";
import { ChevronDown, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConvictionChip, OutlookChip, StockRow, type Conviction } from "@/components/domain/thesis-header";
import { cn } from "@/lib/utils";
import { GicsChips } from "@/components/stocks/GicsChips";
import type { StockGicsChip } from "@/lib/types/thesis-sheet";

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
//   "{LONG|SHORT} · target ${T} / stop ${S}"
//
// The third line is the "intent" suffix — at-a-glance what kind of
// trade this is and where the exits are. Renders only when we have
// target/stop info to show.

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
// review-clock trigger and shows in the trigger list, and "Status" was an internal actionability enum nobody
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
 * "Nov 25 at $569.30": when a part of the thesis was written and the stock's
 * price then, for its label ("Opinion as of …", "Core belief · Written …").
 * Null without a date.
 */
function writtenAt(written: { at: string; price: number | null } | null | undefined): string | null {
  const at = written ? new Date(written.at) : null;
  if (!at || !Number.isFinite(at.getTime())) return null;
  const day = at.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${day}${written?.price != null ? ` at ${formatCurrency(written.price)}` : ""}`;
}


/** A labelled section, exposed on the tab. */
function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <SectionLabel>{label}</SectionLabel>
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
        <li key={i} className={cn("flex gap-2", READING_TEXT.body)}>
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

/** Writer text for the sheet: the citation tags removed; null when empty. */
function clean(v: string | null | undefined): string | null {
  return v?.trim() ? stripCitationTags(v) : null;
}

/** "Medium" from "MEDIUM". */
function titleCase(v: string): string {
  return `${v.charAt(0)}${v.slice(1).toLowerCase()}`;
}

/** How tall the fold stands closed, and how much more it must hold to fold at all (a line or two shows whole). */
const FOLD_CLOSED_PX = 384;
const FOLD_SLACK_PX = 48;

/**
 * The Thesis tab's fold (the owner's design, 2026-12-04): what the analyst
 * thinks, in one piece. Its label says when the opinion was written and the
 * price then, with the outlook and the conviction at the right; the opinion is
 * the outlook's reason, so neither chip has a tooltip. Under it: the opinion,
 * its first paragraph in the tab's one large style and the rest in the body
 * style (READING_TEXT); the core belief and the KPIs that test it; the
 * conviction's reason under its level, all in the body style. Closed, it shows its first part over a
 * fade; the fade and the button under it open the rest, the height easing open,
 * and Show less brings the label back into view. Every paragraph is the analyst's own.
 */
function ThesisFold({ state }: { state: ThesisDossier }) {
  const [lead, ...rest] = (state.outlookReason ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const belief = clean(state.coreBelief);
  const kpis = (state.kpis ?? []).filter(Boolean).map((text) => ({ text }));
  const conviction = (state.conviction ?? null) as Conviction | null;
  const reason = clean(state.convictionRationale);
  const opinionAt = writtenAt(state.opinionWritten);
  const beliefAt = writtenAt(state.writtenUp);

  const [open, setOpen] = useState(false);
  // The content's whole height, measured unclipped: the fold eases open to it.
  const [full, setFull] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const measure = () => setFull(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const folds = full > FOLD_CLOSED_PX + FOLD_SLACK_PX;
  const toggle = () => {
    if (open) {
      // Closing from far down: bring the label back, so the reader is where the fold starts.
      const top = rootRef.current?.getBoundingClientRect().top ?? 0;
      if (top < 0) rootRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
    setOpen((o) => !o);
  };

  const chips =
    state.outlook || conviction ? (
      <span className="flex shrink-0 items-center gap-1.5">
        <OutlookChip outlook={state.outlook} />
        <ConvictionChip conviction={conviction} />
      </span>
    ) : undefined;

  return (
    <div ref={rootRef} className="scroll-mt-16 space-y-3">
      <SectionLabel action={chips}>
        <span className="tabular-nums">{opinionAt ? `Opinion as of ${opinionAt}` : "Opinion"}</span>
      </SectionLabel>
      <div
        id={bodyId}
        className="relative overflow-hidden transition-[max-height] duration-300 ease-out motion-reduce:transition-none"
        style={folds ? { maxHeight: open ? full : FOLD_CLOSED_PX } : undefined}
      >
        <div ref={innerRef} className="space-y-8">
          {lead ? (
            <div className="space-y-3">
              <p className={READING_TEXT.lead}>
                <Prose text={lead} />
              </p>
              {rest.map((p, i) => (
                <p key={i} className={READING_TEXT.body}>
                  <Prose text={p} />
                </p>
              ))}
            </div>
          ) : null}

          {belief ? (
            <div className="space-y-2">
              <SectionLabel>
                <span className="tabular-nums">{beliefAt ? `Core belief · Written ${beliefAt}` : "Core belief"}</span>
              </SectionLabel>
              <p className={READING_TEXT.body}>{belief}</p>
            </div>
          ) : null}

          {kpis.length > 0 ? (
            <Section label="KPIs">
              <Bullets items={kpis} />
            </Section>
          ) : null}

          {reason ? (
            <Section label={conviction ? `Conviction · ${titleCase(conviction)}` : "Conviction"}>
              <p className={READING_TEXT.body}>{reason}</p>
            </Section>
          ) : null}
        </div>
        {/* The fade over the clipped edge opens the fold too; the button under it is the control a keyboard reaches. */}
        {folds && !open ? (
          <div
            aria-hidden
            onClick={() => setOpen(true)}
            className="absolute inset-x-0 bottom-0 h-24 cursor-pointer bg-gradient-to-t from-background to-transparent"
          />
        ) : null}
      </div>
      {folds ? (
        <div className="flex justify-center">
          <Button variant="ghost" size="xs" onClick={toggle} aria-expanded={open} aria-controls={bodyId}>
            {open ? "Show less" : "Show more"}
            <ChevronDown data-icon="inline-end" className={cn("transition-transform", open && "rotate-180")} />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The stock's playbook: its name, with Open playbook for the whole of it (the Settings sheet, read-only); what it is; on a
 * holding, how far this trade has come toward what its buy expected, else what a buy on it expects; on a watch
 * waiting on a watching playbook, the ways in it is waiting for.
 */
function PlaybookSection({ playbook, price }: { playbook: NonNullable<ThesisDossier["playbook"]>; price: number | null }) {
  const [view, setView] = useState<PlaybookSetupView | null>(null);
  const [opening, start] = useTransition();
  const open = () =>
    start(async () => {
      try {
        const settings = await getPlaybookSettings();
        setView(settings.setups.find((s) => s.id === playbook.id) ?? null);
      } catch {
        toast.error("Couldn't open the playbook. Try again.");
      }
    });
  return (
    <div className="space-y-2">
      <SectionLabel
        action={
          <Button size="xs" variant="outline" onClick={open} disabled={opening}>
            Open playbook
          </Button>
        }
      >
        Playbook
      </SectionLabel>
      <p className={cn(READING_TEXT.body, "font-medium")}>{playbook.name}</p>
      <p className={READING_TEXT.body}>{playbook.about}</p>
      {playbook.trade ? (
        <p className={cn(READING_TEXT.body, "tabular-nums")}>{expectationLine(playbook.trade, price, new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }))}</p>
      ) : playbook.expects ? (
        <p className={cn(READING_TEXT.body, "tabular-nums")}>A buy expects {playbook.expects}.</p>
      ) : null}
      {playbook.ways.length > 0 ? (
        <p className={READING_TEXT.body}>Waiting for a way in: {playbook.ways.map((w) => `${w.name} (${w.playbook})`).join("; ")}.</p>
      ) : null}
      {view ? <PlaybookSheet setup={view} canEdit={false} open onOpenChange={(v) => !v && setView(null)} /> : null}
    </div>
  );
}

/**
 * The Thesis tab, first (the owner's order, 2026-12-04), the same on the
 * sheet, the trade page and the stock page: our view of the stock, top to
 * bottom. The work flag; the fold (the opinion with its outlook and
 * conviction, the core belief, the KPIs, why the conviction); the triggers;
 * the playbook they came from; the Agent insights. What is about the company,
 * whatever we think of it, is the Company tab.
 */
function ThesisView({
  state,
  flag,
  triggers,
  insights,
  price,
}: {
  state: ThesisDossier;
  /** Today's price, for how far a holding has come toward what its buy expected. */
  price: number | null;
  /** The work flag line. */
  flag: ReactNode;
  /** The stock's triggers. */
  triggers: ReactNode;
  /** The newest Activity lines with a paragraph. */
  insights: ReactNode;
}) {
  const viewed =
    clean(state.outlookReason) != null || clean(state.coreBelief) != null || (state.kpis ?? []).some(Boolean) || clean(state.convictionRationale) != null;
  return (
    <>
      <div className="space-y-4">
        {flag}
        {viewed ? <ThesisFold state={state} /> : <p className="text-sm text-muted-foreground">No research on this stock yet.</p>}
      </div>

      {triggers}

      {state.playbook ? (
        <PlaybookSection playbook={state.playbook} price={price} />
      ) : null}

      {insights}
    </>
  );
}

/**
 * The Company tab (the owner, 2026-12-04), the same on every surface: the
 * stock, whatever we think of it. Who the company is (the Writer's two
 * sentences) with its facts as chips; where the price sits today and over the
 * year; the bull and the bear case, the debate our belief takes a side in;
 * the filings, the one list of them; on the sheet, Wall Street and the
 * earnings record (a page has them in its side column). A row written before
 * the company line shows nothing there, never a placeholder.
 */
function CompanyView({
  state,
  ticker,
  chips,
  ranges,
  cards,
}: {
  state: ThesisDossier;
  ticker: string;
  /** The exchange, the industry and the website. */
  chips: ReactNode;
  /** Today's and the year's range, from the quote. */
  ranges: NonNullable<QuoteResponse["ranges"]>;
  /** Wall Street and the earnings record, where the surface has no side column for them. */
  cards?: ReactNode;
}) {
  const company = clean(state.company);
  const bull = caseBullets(state.bullCase);
  const bear = caseBullets(state.bearCase);
  return (
    <>
      <div className="space-y-2">
        {company ? (
          <p className={READING_TEXT.lead}>{company}</p>
        ) : bull.length === 0 && bear.length === 0 ? (
          <p className="text-sm text-muted-foreground">No research on this company yet.</p>
        ) : null}
        {chips}
      </div>

      {ranges.length > 0 ? (
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
          {ranges.map((r) => (
            <RangeBar key={r.label} {...r} />
          ))}
        </div>
      ) : null}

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

      <Section label="Filings">
        <StockFilingsSection symbol={ticker} />
      </Section>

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
  // The status's own word, as its pill says it (lib/thesis-status.ts): "Stopped watching · Dec 3".
  const title = getThesisStatusDisplay(status, retiredReason).label;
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
  // Earnings: its own region, never gating the paint, no skeleton (the
  // block simply appears when the vendor answers; absence is a valid state).
  const [earnings, setEarnings] = useState<EarningsResponse | null>(null);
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
    candles,
    candlesLoading,
    coverage,
    coverageLoading,
    refresh: () => setRefreshKey((k) => k + 1),
  };
}

// ─── ThesisBody ──────────────────────────────────────────────────────────────
// Everything under the header, the same on the sheet, the trade page and the
// stock page: the price with the chart's selected move, then the tabs, each
// tab one component everywhere (the owner, 2026-12-04). Thesis is our view
// (ThesisView: the fold with the opinion, the belief, its KPIs and why the
// conviction; the triggers; the playbook; the newest Activity lines with a
// note); Company is the stock, whatever we think of it (CompanyView); Activity
// is the whole list; Transactions the fills. A page adds its own tabs after
// (the stock page's Fundamentals and News).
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
  transactions,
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
  /** The Transactions tab's fills. Omitted, the thesis's own trades' fills (the route's). */
  transactions?: FillFacts[];
}) {
  const { state, quote, quoteLoading, earnings, candles, candlesLoading, coverage, coverageLoading, refresh } = data;
  const extraTabs = moreTabs ?? [];
  // What the chart's selected range shows; the price row prints it.
  const [move, setMove] = useState<RangeMove | null>(null);
  // The open tab: Agent insights' "View all" opens Activity; the position card opens Transactions.
  const [tab, setTab] = useState("thesis");
  // The owner's pick, shown at once; the next quote carries it too.
  const [savedGics, setSavedGics] = useState<{ ticker: string; gics: StockGicsChip } | null>(null);
  const gicsOverride = savedGics?.ticker === ticker ? savedGics.gics : null;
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
  // Shares exist only from fills: a buy waiting, withdrawn, declined or expired is never a holding,
  // never an entry price and never a Bought mark (DOCU, 2026-12-04).
  const traded = position != null && position.traded !== false ? position : null;
  const holding = traded && !traded.closed ? traded : null;

  // Wall Street: the consensus card, live. It hydrates on its own boundary so
  // it never blocks the chart; skeleton until it lands.
  const wallStreet =
    coverageLoading && !coverage ? (
      <Skeleton className="h-40 w-full rounded-lg" />
    ) : (
      <AnalystCards coverage={coverage} currentPrice={quote?.currentPrice ?? null} entry={holding ? holding.avgCost : null} />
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
  const exchange = quote?.exchange?.trim() || null;
  // The classification chips (expert review 1.14-3) once the quote has landed: the saved GICS place, or "Not classified".
  const factChips =
    exchange || quote || host ? (
      <div className="flex flex-wrap items-center gap-1.5">
        {exchange ? <Badge variant="fact" shape="square">{exchange}</Badge> : null}
        {quote ? <GicsChips ticker={ticker} gics={gicsOverride ?? quote.gics ?? null} onSaved={(gics) => setSavedGics({ ticker, gics })} /> : null}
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
  const sideColumn =
    surface === "page" ? (
      <div className="hidden lg:block space-y-4">
        {tradeCard}
        {aside}
        {stockCards}
      </div>
    ) : null;

  // ── The tabs, in order: Thesis · Company · Activity · Transactions, the same on every surface (the owner, 2026-12-04); then the page's own ──
  const triggers = thesis_id ? (
    <ThesisTriggersSection
      thesisId={thesis_id}
      data={state}
      direction={direction}
      editable={!isPass && (liveStatus === "HOLDING" || liveStatus === "WATCHING")}
      onChanged={refresh}
      streetMissing={!coverageLoading && coverage?.priceTargets == null}
    />
  ) : null;
  const thesisContent = (
    <ThesisView
      price={quote?.currentPrice ?? null}
      state={state}
      flag={workFlag}
      triggers={triggers}
      insights={
        // Agent insights: the newest 5 Activity lines with a written paragraph, in the Activity tab's own design.
        <RecentActivity items={noted} triggers={state.triggers} onViewAll={() => setTab("activity")} />
      }
    />
  );
  const companyContent = (
    <CompanyView state={state} ticker={ticker} chips={factChips} ranges={quote?.ranges ?? []} cards={surface === "sheet" ? stockCards : null} />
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
    { value: "activity", label: "Activity", content: activityContent },
    {
      value: "transactions",
      label: "Transactions",
      content: (
        <Transactions
          ticker={ticker}
          fills={fills}
          openThesis={surface === "page"}
          held={holding && pendingProposal?.intent !== "OPEN" ? { shares: holding.quantity, avgCost: holding.avgCost } : null}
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
      {/* Full price line with one line per price trigger and "Paid" on a holding, the "Watching" line,
          and a circle per trade from the Transactions list (filled: it traded; outlined: only proposed). Its selected range's move prints in the price row above,
          not inside the chart. */}
      {!isPass && candlesLoading ? (
        <Skeleton className="h-[300px] w-full rounded-lg" />
      ) : !isPass && candles && candles.length >= 2 ? (
        <ThesisChart
          ticker={ticker}
          candles={candles}
          direction={direction === "SHORT" ? "SHORT" : "LONG"}
          avgCost={traded?.avgCost ?? null}
          priceLines={state.priceLines ?? null}
          current={quote?.currentPrice ?? null}
          addedAt={state.createdAt}
          enteredAt={traded?.openedAt ?? null}
          soldAt={traded?.closedAt ?? null}
          fills={fills}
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
          analystId={state.analystId}
          thesisId={thesis_id}
          onSent={data.refresh}
          surface="sheet"
          expandHref={state.position?.id ? `/trades/${state.position.id}` : `/stocks/${ticker}`}
          closeTrade={state.position?.id && !state.position.closed && state.position.traded !== false ? { tradeId: state.position.id } : null}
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
