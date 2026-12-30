import type { FillFacts } from "@/lib/stocks/stock-history";
/**
 * thesis-sheet contract types. The sheet renders from a durable/live split:
 *
 *   • ThesisDossier — durable DB state (GET /api/theses/:id). Gates first paint.
 *   • QuoteResponse — the live layer (GET /api/theses/:id/quote): price + PnL +
 *     the price-dependent `resolved` envelope.
 *   • candles (StockCandle[]) and coverage (AnalystCoverageData) hydrate from
 *     their own ticker-scoped endpoints, each on its own boundary.
 *
 * Lives in lib/ because BOTH sides speak it: server routes produce it, the
 * sheet/rows/hooks consume it. Component files re-export for import paths.
 */

import type { NeedsAction } from "@/lib/agent/needs-action";
import type { When } from "@/lib/agent/triggers/condition";
import type { FireMode } from "@/lib/agent/triggers/fire-mode";
import type { PriceLine } from "@/lib/agent/triggers/price-levels";
import type { FiredLine } from "@/lib/proposals/staged";
import type { OffHoursMove } from "@/lib/market-data/off-hours-move";

export interface Trigger {
  id: string;
  predicate: When;
  action: string;
  rationale: string;
  lastFiredAt?: string;
  /** When a close last found it false after it fired (lib/agent/triggers/evaluate, firedSinceFalseClose). */
  falseAtCloseAt?: string;
  /** On fire (lib/agent/triggers/fire-mode). Absent ⇒ the action's default. */
  fireMode?: FireMode;
  /** An Auto-trim: the % it sells. */
  trimPct?: number;
  /**
   * Which record this rung is stored on — the cascade level. Set by the
   * server's resolver (lib/agent/triggers/levels), never by the client.
   *
   *   THESIS  — stored on this thesis. Editable here. Solid pill.
   *   ANALYST — an analyst standing rule, shared by all its theses.
   *   ACCOUNT — an account standing rule, shared by every analyst.
   *
   * Absent ⇒ treat as THESIS (a payload from before the cascade).
   */
  level?: "THESIS" | "ANALYST" | "ACCOUNT";
  /**
   * `level !== "THESIS"`. Drives the dotted border and the read-only
   * popover: an inherited rung is edited at the level that owns it, not
   * here, so one edit can't silently mean different things on different
   * theses.
   */
  inherited?: boolean;
  /** Who authored the value — informational, shown in the popover. */
  source?: "DEFAULT" | "AGENT" | "PRINCIPAL";
  /**
   * The rung this one displaced, if any. Makes an override legible: a
   * dashed border only ever explains levels nothing has overridden, so
   * without this a `+20% from entry` rung looks identical whether it
   * replaced the account's +10% rule or was invented from scratch.
   */
  overrides?: {
    level: "THESIS" | "ANALYST" | "ACCOUNT";
    predicate: When;
  };
}

// Position info from /triggers — quantity + cost basis + days held only.
// Live-quote-derived fields (currentPrice / marketValue / unrealizedPnl)
// come from the separate /quote response (`QuoteResponse.positionPnl`)
// and are merged into the rendered PositionRow client-side.
export interface ThesisStatePosition {
  /** Position row id — drives the sheet's "View trade →" link. Optional
   *  because the pre-fetched sheetState path (P2-19) doesn't carry it. */
  id?: string;
  quantity: number;
  avgCost: number;
  /** High-water mark (low-water on a short) — places a trailing floor. */
  peakPrice?: number | null;
  openedAt: string;
  daysHeld: number;
  closed?: boolean;
  /** False when no share of it ever filled: a buy waiting, declined, expired or withdrawn holds nothing. Absent means it did. */
  traded?: boolean;
  /** How a buy that never filled ended ("withdrawn", "declined", "expired", "cancelled"). */
  ended?: string | null;
  closedAt?: string | null;
  closePrice?: number | null;
  realizedPnl?: number | null;
  realizedPnlPct?: number | null;
  closeReason?: string | null;
  /** The post-trade verdict once closed: WIN | LOSS | BREAKEVEN. */
  outcome?: string | null;
  // Trade-as-Proposal — populated when this position has an outstanding
  // order attached. Drives the sheet's trade block: the Review control while
  // the decision is yours, "Executing" once you've approved it.
  // See docs/plans/TRADE_AS_PROPOSAL.md §6.
  pendingProposal?: ThesisPendingProposal | null;
}

/**
 * The outstanding order the sheet's trade block describes. One shape, spoken
 * by the route that builds it and the sheet that renders it, so the two
 * can't drift apart on it — three hand-copied versions of this is how the
 * sheet ended up the one surface that never learned about `executing`.
 */
export interface ThesisPendingProposal {
  orderId: string;
  intent: "OPEN" | "ADD" | "CLOSE" | "PARTIAL_CLOSE" | "MOVE";
  quantity: number;
  expiresAt: string | null;
  rationale: string | null;
  /**
   * Approved, sent to Alpaca, not filled yet (Order.status PENDING). The
   * block keeps its place and reads EXECUTING_LABEL where the Review control
   * was — there is nothing left to decide. Clears itself on the fill.
   */
  executing?: boolean;
  /** An Auto trade the analyst is still writing up (lib/proposals/auto-writeup.ts); the card reads the reason again until it lands. */
  writing?: boolean;
  /** ISO — when it was proposed, and the price the run read then (null before 2026-11-14). */
  proposedAt?: string;
  proposedPrice?: number | null;
  /** A trigger's card: the line it fired on, priced then (expert review 1.13-3). */
  firedLine?: FiredLine | null;
  /** The order it sends: "Limit $236.40, Day" (lib/trading/order-terms.ts). */
  orderWords?: string | null;
  /** The last close against its line, its limit and a buy's floor (lib/proposals/card-close.ts, expert review 1.13-4). */
  closeAgainst?: string | null;
  /** Its own analyst's newest review since it was proposed (`cardReview`, lib/proposals/card-review.ts): the card shows its note in place of the reason. */
  update?: ProposalUpdate | null;
  /** A move to another analyst (intent MOVE): where it goes. Null or absent on a trade. */
  move?: { toAnalyst: string; fromAnalyst: string | null } | null;
}

/** A review of a waiting proposal's stock: when, at what price, and its note. */
export interface ProposalUpdate {
  at: string;
  price: number | null;
  note: string;
}

/**
 * One Activity line (a saved line or a proposal's step), in the shape the
 * Activity tab's `TimelineUpdate` expects, so the Thesis tab's Agent insights
 * and the Activity tab word it the same way.
 */
export interface ActivityItem {
  id: string;
  timestamp: string;
  type: string;
  summary: string;
  rationale: string | null;
  fieldChanges: Record<string, { from: unknown; to: unknown }> | null;
  priceAtTime: number | null;
  positionAtTime: null;
  triggerId: string | null;
  signalIds: string[];
  runId: string | null;
  tradeId: string | null;
}

export interface ThesisDossier {
  thesisId: string;
  ticker: string;
  status: string;
  /** LONG | SHORT | null (pass/seed). The sheet reads direction from here. */
  direction: string | null;
  // When the thesis row was created — anchors the "started watching"
  // vertical marker on the sheet's price chart.
  createdAt: string | null;
  closedAt: string | null;
  closeReason: string | null;
  invalidatedAt: string | null;
  invalidReason: string | null;
  // P1-24 B3: reason a thesis reached RETIRED — "SOLD"|"INVALIDATED"|
  // "DROPPED"|"REPLACED"|null. Drives the terminal-status banner.
  retiredReason: string | null;
  /** The stock's playbook: its name and what it is (its words' one paragraph, the one the agents read). Null when it names none. */
  playbook?: {
    id: string;
    name: string;
    about: string;
    /** What a buy on it expects, in words; null when it names none. */
    expects: string | null;
    /** On a holding, this trade's expectation as its buy priced it (its Order): from the buy to where, by when. */
    trade: { paid: number; to: number; deadline: string } | null;
  } | null;
  /** One line per trigger at a typed price, labelled with its sentence (`priceLines`). What the chart draws. */
  priceLines: PriceLine[];
  catalystDate: string | null;
  /**
   * When this thesis next comes due for a review — DERIVED at read time from
   * the last actual review + the cadence on the resolved ladder (DAV-221;
   * there is no stored column). Null = no scheduled review.
   */
  reviewDueAt: string | null;
  /**
   * When an analyst last actually looked at this stock. Stored on the row and,
   * until DAV-304, never sent here — "last reviewed / next due / flagged or
   * not" is the review state the sheet now shows.
   */
  lastReviewedAt: string | null;
  /** The newest 5 lines with a written paragraph, newest first: the Thesis tab's Agent insights. */
  noted: ActivityItem[];
  triggers: Trigger[];
  /**
   * The analyst that owns this thesis. Lets the trigger section deep-link
   * an ANALYST-level rung to the place it can actually be edited. Null for
   * a thesis whose research run has no analyst.
   */
  analystId: string | null;
  position: ThesisStatePosition | null;
  /** Every fill on the thesis's trades (the pinned trade's alone on the trade page), newest first: the Transactions tab. */
  fills: FillFacts[];
  /**
   * The thesis's trades, all in: how many positions it has owned over its
   * life and what the closed ones realized. Computed when the sheet loads,
   * stored nowhere; the open trade's own gain is on the position card.
   */
  trades: { count: number; realized: number } | null;
  /** Analyst that authored the thesis. Null for manual/legacy runs. */
  analystName: string | null;
  // Structural belief — load-bearing fields the tactical agent reads. Surfaced to the sheet so the user can see what the agent
  // actually committed to.
  /** What the company sells, to whom and how it makes money. The Writer's; null on rows written before 2026-11-03. */
  company: string | null;
  coreBelief: string | null;
  /** The KPIs: what tells us the belief is right, one line each. */
  kpis: string[];
  // ── Conviction Expression v4 (writer-side) ──────────────────────────
  // See docs/plans/CONVICTION_EXPRESSION.md §3-§4. Tier verdict +
  // one-sentence rationale + the writer's contrarian take. Null on
  // PASS / PENDING / pre-v4 legacy rows. The conviction badge in
  // ThesisSheet header keys off `conviction`; tooltip shows
  // `convictionRationale`.
  /** What we expect of the stock from today's price, one of the five OUTLOOKS (lib/thesis/outlook.ts). */
  outlook?: string | null;
  /** The opinion: the full view of the stock at today's price. Its first paragraph is the summary. */
  outlookReason?: string | null;
  conviction: "HIGH" | "MEDIUM" | "LOW" | null;
  convictionRationale: string | null;
  // ── V2 narrative dossier (PR-9 flat schema) ──────────────────────────
  // The bear case (a retype of riskFlags), bullets-with-citations. The bull
  // case left 2026-12-18 (the belief and the opinion say why it can work); the
  // old summary (`snapshot`) left 2026-12-02; the six other research sections,
  // which nothing wrote after Nov 18, left 2026-12-03.
  bearCase: ResearchBulletSection | null;
  researchUpdatedAt: string | null;
  /** When the research writer last wrote this up, and the stock's price in its own pull (lib/thesis/written-up.ts). Null when no writer run saved it. */
  writtenUp: { at: string; price: number | null } | null;
  /** When the opinion was last written and the stock's price then: the newest Activity line that changed it, else the write-up. Null with no opinion. */
  opinionWritten: { at: string; price: number | null } | null;
  // Provenance: where the thesis came from + the analyst's one-line
  // rationale.
  sourceKind: string | null;
  sourceRationale: string | null;
  // Direction-flip chain pointer. When non-null, this thesis supersedes
  // an earlier thesis on the same ticker; renders as a "Replaces #abc"
  // chip near the StatusPill.
  parentThesisId: string | null;
}

// Conviction Expression v4 — read-time resolver envelope (§6). Live price +
// trigger evaluation + the actionability rollup that drives the
// Trade-Structure "Status" cell. Price-dependent, so it rides on the live
// QuoteResponse rather than the durable dossier.
export interface ResolvedEnvelope {
  currentPrice: number | null;
  triggerState: "ENTER_FIRED" | "ENTER_WAITING" | "EXIT_FIRED" | "NONE";
  triggerDetail: string | null;
  actionability:
    | "ENTER_NOW"
    | "WAIT_FOR_TRIGGER"
    | "PENDING_CATALYST"
    | "ACTIVE_HOLD"
    | "STALE_PAST_CATALYST"
    | "PROMOTED_DECIDE_TODAY"
    | "DEAD";
  staleness: "FRESH" | "STALE";
  resolvedAt: string;
  quoteAgeMs: number | null;
}

/** A stock's saved GICS place as the stock page shows it, and who set it. */
export interface StockGicsChip {
  code: string;
  sector: string;
  industry: string;
  subIndustry: string;
  setBy: "AGENT" | "OWNER";
}

// Response shape from /api/theses/:id/quote — the live layer. Split from the
// durable dossier so the ~1-2s Finnhub call never blocks the readable body.
// The sheet fires both in parallel: the dossier paints, this refines the price
// header, position PnL, and the resolved "Status" cell whenever Finnhub lands.
export interface QuoteResponse {
  currentPrice: number | null;
  dayChange: number | null;
  dayChangePct: number | null;
  /** While the market is shut, how it has traded since the close (`currentPrice`), its last trade included. Null in the session. */
  sinceClose?: OffHoursMove | null;
  positionPnl: {
    currentPrice: number;
    marketValue: number;
    unrealizedPnl: number;
    unrealizedPnlPct: number | null;
  } | null;
  // Company name + exchange from the Finnhub profile — thesis rows rarely
  // store them, so the sheet header reads them off the quote to show the full
  // name + "TICKER · EXCHANGE" instead of the ticker twice.
  companyName?: string | null;
  exchange?: string | null;
  /** The stock's saved place in GICS (StockInfo), or null when it isn't classified yet. */
  gics?: StockGicsChip | null;
  website?: string | null;
  // Price-dependent actionability envelope (see ResolvedEnvelope). Null when
  // the resolver couldn't run.
  resolved?: ResolvedEnvelope | null;
  /**
   * The stock's work list, lead first: why the daily run picks it up today
   * (`computeNeedsAction`, the same pure function get_stocks calls). The
   * sheet marks the triggers on it (lib/thesis/fired-triggers.ts).
   */
  needs?: NeedsAction[];
  /** Where the price sits today and over the year: the Company tab's bars (lib/stocks/stock-stats.ts `rangeBars`). */
  ranges?: Array<{ label: string; low: number | null; high: number | null; current: number | null }>;
}

// `sourcesUsed` column is Json — agents write `[{provider, title, url}]`
// at mint, but the column is permissive (some old rows have other shapes
// or null entries). Type loosely + render defensively.
export type ThesisSourcesUsedItem = {
  provider?: string;
  title?: string;
  url?: string;
  publishedAt?: string;
};
export type ThesisSourcesUsed = ThesisSourcesUsedItem[] | unknown;

// Deep-research section payload — see docs/plans/THESIS_RESEARCH_V2.md §4.4.
// Two content shapes coexist (text-with-citations OR bullet list). Keys are
// optional because the synthesis model may omit sections that don't apply.
export interface ResearchCitation {
  url?: string;
  title?: string;
  domain?: string;
  kind?: "STRUCTURED" | "WEB" | string;
}
export interface ResearchTextSection {
  text: string;
  citations?: ResearchCitation[];
}
export interface ResearchBullet {
  text: string;
  citation?: ResearchCitation;
}
export interface ResearchBulletSection {
  bullets: ResearchBullet[];
}

/**
 * The earnings layer (GET /api/theses/:id/earnings) — live from the vendor
 * when the sheet opens, never stored. The next scheduled report and the
 * last few reported quarters. What the system DID about a report (fired,
 * reviewed, traded) is the activity log, not this.
 */
export interface EarningsResponse {
  /** Next scheduled report. `epsActual` is null. */
  next: EarningsCalendarEntry | null;
  /** The calendar didn't load: no `next` then reads "not available", never "no next report". */
  calendarFailed?: boolean;
  /** Most recent report, with revenue — when the calendar still carries it. */
  latest: EarningsCalendarEntry | null;
  /** EPS history, newest first. */
  recent: Array<{
    /** Fiscal period end, YYYY-MM-DD. */
    period: string;
    /** The company's own fiscal labelling, when the vendor gives it. */
    quarter: number | null;
    year: number | null;
    actual: number | null;
    estimate: number | null;
    /** Positive = beat, negative = miss, null = not scorable. */
    surprisePct: number | null;
  }>;
}

/**
 * The filings layer (GET /api/stocks/:symbol/filings, the Company tab's
 * Filings) — what the company told the SEC, read live
 * off EDGAR. `error` is set when EDGAR couldn't be read, which is never the
 * same thing as "nothing filed".
 */
export interface FilingsResponse {
  symbol: string;
  filings: FilingEntry[];
  error?: string;
  days: number;
}

/** The News tab (GET /api/stocks/:symbol/news). `unread` is set when the news couldn't be read, which is never "no news". */
export interface NewsResponse {
  days: number;
  stories: Array<{ title: string; summary: string; source: string; url: string; at: string }>;
  unread: boolean;
}

/** One filing — the serialized `SecFiling` from lib/market-data/sec-events. */
export interface FilingEntry {
  accession: string;
  ticker: string;
  /** As filed: "8-K", "8-K/A", "NT 10-Q", "SCHEDULE 13D/A". */
  form: string;
  /** The form without an amendment suffix. */
  rootForm: string;
  /** 8-K item codes; empty for other forms. */
  items: string[];
  /** YYYY-MM-DD */
  filedDate: string;
  /** How urgent a review it deserves. */
  tier: "RED" | "MATERIAL" | "CONTEXT";
  /** The document on sec.gov. */
  url: string;
}

/** One calendar row — the serialized `EarningsReport` from lib/agent/triggers/earnings. */
export interface EarningsCalendarEntry {
  symbol: string;
  /** YYYY-MM-DD */
  reportDate: string;
  /** "bmo" | "amc" | "" — before open / after close, when known. */
  hour: string | null;
  epsActual: number | null;
  epsEstimate: number | null;
  surprisePct: number | null;
  revenueActual: number | null;
  revenueEstimate: number | null;
  quarter: number | null;
  year: number | null;
}
