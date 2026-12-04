/**
 * thesis-timeline-utils — pure helpers behind the ThesisSheet Activity tab
 * (P1-33 slice 1). No React: kept out of ThesisTimelineSection.tsx so the
 * title-grammar / field-change / ladder-diff logic is unit-testable.
 *
 * The visual language (principal spec, 2026-08-20):
 *   - NO badges. Every row is one consistently-worded title in two tones:
 *     `primary` (medium weight — the core event) + `secondary` (light
 *     weight — the variable values). titleSegments() owns that grammar.
 *   - Colored rail dots carry the money semantics: green = bought,
 *     red = sold, amber = a proposal that did NOT trade (declined /
 *     expired / awaiting).
 *   - Stored `summary` strings are inconsistent legacy prose — the title
 *     is DERIVED here, never rendered verbatim.
 *
 *   - ladderChangeLines: the trigger ops the caller sent, one chip each
 *     ("Entry $183 → $190") — never a diff of two lists
 *   - buildTimeline: each line itself; identical neighbours fold into one ×N row
 */

import { conditionsOf, shapeOf, whenText, type Condition, type Watch } from "@/lib/agent/triggers/condition";

export type FieldChange = { from: unknown; to: unknown };

export interface TimelineUpdate {
  id: string;
  timestamp: string;
  type: string;
  summary: string;
  rationale: string | null;
  fieldChanges: Record<string, FieldChange> | null;
  priceAtTime: number | null;
  positionAtTime: {
    qty: number;
    avgCost: number;
    unrealizedPnL: number | null;
  } | null;
  triggerId: string | null;
  signalIds: string[];
  runId: string | null;
  tradeId: string | null;
  /** A review's verdict (STRONGER / UNCHANGED / WEAKER / BROKEN); its title carries the word. */
  verdict?: string | null;
  /** The rule the line answered, as it stood then: the title reads these first, the live list by id second. */
  triggerAction?: string | null;
  triggerCondition?: unknown;
}

// ── Proposal metadata (Order-derived rows) ───────────────────────────────────

function proposalMeta(u: TimelineUpdate): {
  side: "buy" | "sell" | null;
  quantity: number | null;
} {
  const fc = u.fieldChanges as
    | { proposal?: { to?: { intent?: unknown; quantity?: unknown } } }
    | null;
  const to = fc?.proposal?.to;
  const intent = to?.intent;
  const side =
    intent === "OPEN" || intent === "ADD"
      ? ("buy" as const)
      : intent === "CLOSE" || intent === "PARTIAL_CLOSE"
        ? ("sell" as const)
        : null;
  const quantity = typeof to?.quantity === "number" ? to.quantity : null;
  return { side, quantity };
}

/** The order's status on a proposal row (the Order's, on a row built from it). */
function proposalStatus(u: TimelineUpdate): unknown {
  return (u.fieldChanges as { proposal?: { to?: { status?: unknown } } } | null)?.proposal?.to?.status;
}

/** Is this Proposed row still sitting in the approval queue? */
function isAwaiting(u: TimelineUpdate): boolean {
  return proposalStatus(u) === "AWAITING_APPROVAL";
}

/** An approved order not filled: sent and waiting (for the open), or cancelled after. */
const NOT_FILLED: ReadonlySet<string> = new Set(["PENDING", "CANCELLED"]);

/** The trade a proposal is, by its order's intent. */
const TRADE_OF_INTENT: Record<string, string> = { OPEN: "Buy", ADD: "Add", CLOSE: "Sell", PARTIAL_CLOSE: "Trim" };

/** "Sell withdrawn", "Add proposed": a proposal's title names its trade, then how it ended. */
function proposalTitle(outcome: string): (u: TimelineUpdate) => string {
  return (u) => {
    const intent = (u.fieldChanges as { proposal?: { to?: { intent?: unknown } } } | null)?.proposal?.to?.intent;
    return `${TRADE_OF_INTENT[String(intent)] ?? "Trade"} ${outcome}`;
  };
}

/** The order this row belongs to, when it's an Order-derived proposal row. */
export function proposalOrderId(u: TimelineUpdate): string | null {
  const m = u.id.match(/^order:([^:]+):/);
  return m?.[1] ?? null;
}

// ── Title grammar ────────────────────────────────────────────────────────────
// One consistent sentence shape per event: `primary` names the event (Bought /
// Sold / Trigger: / Reviewed / Updated…), `secondary` carries its variable
// values (shares, prices, levels). The renderer sets primary medium,
// secondary light @80%.

export interface TitleSegments {
  primary: string;
  secondary: string | null;
  /** Trailing medium-weight clause — the decision on trigger episodes
   * ("— passed", "— raised floor to $62.00"). */
  outcome?: string | null;
}

// Strips " on CYTK", " on $CYTK (HOLDING)" etc. from legacy summaries — the
// sheet is already scoped to one ticker, so naming it in every row is noise.
const TICKER_CLAUSE = /\s+on\s+\$?[A-Z][A-Z0-9.\-]{0,6}(\s*\([A-Z]+\))?/;

function stripTicker(s: string): string {
  return s.replace(TICKER_CLAUSE, "").replace(/\s{2,}/g, " ").trim();
}

/**
 * "Price above $817 — consider entry (signal: …)" → "Price above $817".
 * "Scheduled review due on CYTK (HOLDING)" → "Scheduled review due".
 * The action clause and deferral notes are dropped — the title names the
 * condition; the expanded rationale carries the rest.
 */
export function triggerPhrase(summary: string): string {
  let s = summary;
  s = s.replace(/\s*\(signal:[\s\S]*$/, "");
  const dash = s.lastIndexOf(" — ");
  if (dash > 0) s = s.slice(0, dash);
  return stripTicker(s).trim();
}

function fmtQty(quantity: number | null): string | null {
  if (quantity == null) return null;
  return `${quantity} share${quantity === 1 ? "" : "s"}`;
}

function fmtPrice(v: number | null | undefined): string | null {
  return typeof v === "number" ? `$${v.toFixed(2)}` : null;
}

function tradeSentence(u: TimelineUpdate): string | null {
  const { quantity } = proposalMeta(u);
  const qty = fmtQty(quantity);
  const fill = fmtPrice(u.priceAtTime);
  if (!qty) return null;
  return fill ? `${qty} at ${fill}` : qty;
}

/**
 * ── The ONE place a row is identified ───────────────────────────────────────
 *
 * A stored `type` is not an event. `STATUS_CHANGED` is four different things
 * (a position opened, a position sold, a name dropped, a name back on watch),
 * and `UPDATED` is two (a run wrote it, or you edited it from the trigger
 * popover). Every renderer downstream used to re-derive which one it was
 * looking at, so the same if-ladder lived in the title, in the dot, and in
 * the "does this show its prose" set.
 *
 * It happens once, here. Everything after this keys off `EventKind` alone —
 * one table lookup each, no nesting, no re-reading fieldChanges.
 */
export type EventKind =
  | "fired"
  | "reviewed"
  | "note"
  | "shared-note"
  | "created"
  | "updated"
  | "edited-by-you"
  | "invalidated"
  | "superseded"
  | "opened"
  | "sold"
  | "dropped"
  | "back-to-watching"
  | "status"
  | "closed"
  | "bought"
  | "sold-fill"
  | "approved"
  | "declined"
  | "expired"
  | "withdrawn"
  | "proposed"
  | "unknown";

export function eventKind(u: TimelineUpdate): EventKind {
  const fc = u.fieldChanges ?? {};
  switch (u.type) {
    case "TRIGGER_FIRED":
      return "fired";
    case "REVIEWED":
      return "reviewed";
    // The principal's note, from chat (lib/agent/notes.ts).
    case "NOTE":
      return "note";
    // One note written to several stocks, an analyst or the account (lib/agent/shared-notes.ts).
    case "SHARED_NOTE":
      return "shared-note";
    case "CREATED":
      return "created";
    case "UPDATED":
      // Your own edits from the trigger popover: marked in fieldChanges, or (rows before 2026-10-06) by a [USER] tag on the note.
      return isYourEdit(u) ? "edited-by-you" : "updated";
    case "INVALIDATED":
      return "invalidated";
    case "SUPERSEDED":
      return "superseded";
    case "STATUS_CHANGED":
      if (fc.status?.to === "HOLDING") return "opened";
      if (fc.retiredReason?.to === "SOLD") return "sold";
      if (fc.retiredReason?.to === "DROPPED") return "dropped";
      if (fc.status?.to === "WATCHING") return "back-to-watching";
      return "status";
    case "CLOSED":
      return "closed";
    // An order never proposed (approvals off, or your own click) reads as its fill. An approval whose
    // order hasn't filled (sent and waiting for the open, or cancelled) is an approval; a saved copy
    // from before the Order was the truth (status APPROVED, or none) reads as its fill, as it always has.
    case "ORDER_FILLED":
    case "PROPOSAL_APPROVED": {
      const { side } = proposalMeta(u);
      if (side && NOT_FILLED.has(String(proposalStatus(u)))) return "approved";
      return side === "buy" ? "bought" : side === "sell" ? "sold-fill" : "approved";
    }
    case "PROPOSAL_REJECTED":
      return "declined";
    case "PROPOSAL_EXPIRED":
      return "expired";
    case "PROPOSAL_WITHDRAWN":
      return "withdrawn";
    case "PROPOSAL_PROPOSED":
      return "proposed";
    default:
      return "unknown";
  }
}

/**
 * kind → the two-tone sentence. One row per kind, read it like a table.
 * `secondary` is a function only because some kinds carry a value from the
 * row (a price, a share count); none of them branch on anything else.
 */
const TITLES: Record<EventKind, { primary: string | ((u: TimelineUpdate) => string); secondary: (u: TimelineUpdate) => string | null }> = {
  fired:              { primary: "Trigger:",         secondary: (u) => triggerPhrase(u.summary) },
  reviewed:           { primary: "Reviewed",         secondary: () => "no changes" },
  note:               { primary: "Note added",       secondary: (u) => stripTicker(u.summary) || null },
  // Its summary names who wrote it and to whom; titleSegments splits it ("Your note" + "to the whole account").
  "shared-note":      { primary: "Note",             secondary: (u) => u.summary || null },
  created:            { primary: "Created",          secondary: (u) => stripTicker(u.summary) || null },
  updated:            { primary: "Updated",          secondary: updatedSecondary },
  "edited-by-you":    { primary: "Edited by you",    secondary: updatedSecondary },
  invalidated:        { primary: "Invalidated",      secondary: () => "belief broken" },
  superseded:         { primary: "Superseded",       secondary: () => "replaced by a newer thesis" },
  opened:             { primary: "Position opened",  secondary: () => "watching → holding" },
  sold:               { primary: "Position closed",  secondary: () => "retired — sold" },
  dropped:            { primary: "Archived",         secondary: () => "dropped from watch" },
  "back-to-watching": { primary: "Back to watching", secondary: () => null },
  status:             { primary: "Status changed",   secondary: statusSecondary },
  closed:             { primary: "Position closed",  secondary: closedSecondary },
  bought:             { primary: "Bought",           secondary: tradeSentence },
  "sold-fill":        { primary: "Sold",             secondary: tradeSentence },
  // A proposal names its trade and how it ended ("Sell proposed", "Buy expired"); the rest is the shares and why.
  approved:           { primary: proposalTitle("approved"),  secondary: tradeSentence },
  declined:           { primary: proposalTitle("declined"),  secondary: proposalShares },
  expired:            { primary: proposalTitle("expired"),   secondary: (u) => dashed(proposalShares(u), "no decision") },
  // Taken down with its reason, whoever wrote it: its summary is "Withdrawn: closed back above $236 at $238.10".
  withdrawn:          { primary: proposalTitle("withdrawn"), secondary: (u) => dashed(proposalShares(u), (u.summary ?? "").replace(/^Withdrawn:?\s*/, "")) },
  proposed:           { primary: proposalTitle("proposed"),  secondary: proposedSecondary },
  unknown:            { primary: "",                 secondary: () => null },
};

export function titleSegments(u: TimelineUpdate): TitleSegments {
  const kind = eventKind(u);
  if (kind === "unknown")
    return withVerdict(u, {
      // Legacy/unrecognised type — title-case it rather than invent grammar.
      primary: u.type.charAt(0) + u.type.slice(1).toLowerCase().replace(/_/g, " "),
      secondary: null,
    });
  const cut = kind === "shared-note" ? (u.summary ?? "").indexOf(" to ") : -1;
  if (cut > 0) return withVerdict(u, { primary: u.summary!.slice(0, cut), secondary: u.summary!.slice(cut + 1) });
  const t = TITLES[kind];
  return withVerdict(u, { primary: typeof t.primary === "string" ? t.primary : t.primary(u), secondary: t.secondary(u) });
}

/** A trigger as a review's title reads it: the one the review answered, found by the row's `triggerId`. */
export interface TitleTrigger {
  id: string;
  action: string;
  predicate: unknown;
}

/**
 * A fire's title: "Trigger: Review if below $110", and with "(since removed)" once the rule it names is gone from
 * the thesis's list. No list to look in (`triggers` absent) says nothing.
 */
export function fireTitle(u: TimelineUpdate, triggers?: ReadonlyArray<TitleTrigger>): TitleSegments {
  const t = titleSegments(u);
  if (!triggers || !u.triggerId || triggers.some((x) => x.id === u.triggerId)) return t;
  return { ...t, secondary: `${t.secondary ?? ""} (since removed)`.trim() };
}

/** What a review on a measure is called. A measure not named here titles the review with the trigger's own condition. */
const REVIEW_KINDS: Partial<Record<Watch, (c: Condition) => string>> = {
  report: (c) => (c.is === "after" ? "Post-earnings review" : "Pre-earnings review"),
  surprise: () => "Post-earnings review",
  repeat: () => "Scheduled review",
  from_date: () => "Checkpoint review",
  filing: () => "Filing review",
};

/**
 * A plain review's title (see isPlainReview): what kind of review it was,
 * from the trigger that fired. A review after a sale line fired is a "Sale
 * review" with that line's condition ("Sale review below $42.70"); a review
 * trigger is named by its measure: "Pre-earnings review", "Post-earnings
 * review", "Scheduled review" (the review clock), "Checkpoint review" (so
 * many days after the buy), "Filing review", or "Review" with the price or
 * chart condition ("Review below the 200-day average"); no trigger is
 * "Review". A line keeps its rule's action and condition as they stood
 * (2026-11-03 on), so the title holds after the rule is edited or removed;
 * an older line looks its rule up by id in the live list, and one since
 * removed is "Review". The verdict's word follows ("Pre-earnings review ·
 * weaker"). The agent's own list names every one of them "Review"
 * (lib/agent/stock-context.ts).
 */
export function reviewTitle(u: TimelineUpdate, triggers?: ReadonlyArray<TitleTrigger>): TitleSegments {
  const kept = u.triggerAction && u.triggerCondition != null ? { action: u.triggerAction, predicate: u.triggerCondition } : null;
  const trigger = kept ?? (u.triggerId ? triggers?.find((t) => t.id === u.triggerId) : undefined);
  const when = trigger ? shapeOf(trigger.predicate) : null;
  if (!when) return withVerdict(u, { primary: "Review", secondary: "" });
  if (trigger!.action === "EXIT") return withVerdict(u, { primary: "Sale review", secondary: whenText(when) });
  for (const c of conditionsOf(when)) {
    const kind = REVIEW_KINDS[c.watch];
    if (kind) return withVerdict(u, { primary: kind(c), secondary: "" });
  }
  return withVerdict(u, { primary: "Review", secondary: whenText(when) });
}

/** A review's verdict word after its title, lowercase: "· weaker". */
function withVerdict(u: TimelineUpdate, t: TitleSegments): TitleSegments {
  if (!u.verdict) return t;
  const word = `· ${u.verdict.toLowerCase()}`;
  return { ...t, secondary: t.secondary ? `${t.secondary} ${word}` : word };
}

/** "buy 28 shares" — the side and size of a proposal, as the agents' read names a decline (lib/agent/stock-context.ts). */
export function proposalSideQty(u: TimelineUpdate): string | null {
  const { side, quantity } = proposalMeta(u);
  const qty = fmtQty(quantity);
  return side && qty ? `${side} ${qty}` : (qty ?? null);
}

/** "28 shares": a proposal's size; its title already names the trade. */
function proposalShares(u: TimelineUpdate): string | null {
  return fmtQty(proposalMeta(u).quantity);
}

/** "28 shares — no decision"; either part alone when the other is missing. */
function dashed(...parts: Array<string | null>): string | null {
  return parts.filter(Boolean).join(" — ") || null;
}

function proposedSecondary(u: TimelineUpdate): string | null {
  return dashed(proposalShares(u), isAwaiting(u) ? "awaiting your review" : null);
}

function statusSecondary(u: TimelineUpdate): string | null {
  const fc = u.fieldChanges ?? {};
  const from = fc.status?.from;
  const to = fc.status?.to;
  return from != null && to != null
    ? `${String(from).toLowerCase()} → ${String(to).toLowerCase()}`
    : null;
}

/** "Closed XENE position on approved proposal — STOP" → "stop". */
function closedSecondary(u: TimelineUpdate): string | null {
  const dash = u.summary.lastIndexOf("— ");
  if (dash === -1) return null;
  const tail = u.summary.slice(dash + 2).trim();
  return tail.length > 0 && tail.length <= 20 ? tail.toLowerCase() : null;
}

/**
 * Secondary clause for UPDATED titles: the compact list of what actually
 * moved — "target $80.00 → $95.00, stop $54.00 → $62.00, triggers".
 * Null when nothing derivable (pre-fix rows with empty diffs).
 */
export function updatedSecondary(u: TimelineUpdate): string | null {
  const fc = u.fieldChanges;
  if (!fc || typeof fc !== "object") return null;
  // ONE rule: this line says what the chips don't. A level move (entry /
  // target / stop) is written as a trigger op and already renders as a chip
  // under the title, so naming it here too prints the same change twice.
  const coveredByChips = ladderChangeLines(u).length > 0;
  const parts: string[] = [];
  for (const { key, label, fmt } of SCALAR_LINES) {
    const entry = fc[key];
    if (!entry || (coveredByChips && LEVEL_KEYS.has(key))) continue;
    parts.push(`${label.toLowerCase()} ${fmt(entry.from)} → ${fmt(entry.to)}`);
  }
  if (parts.length === 0 && RESEARCH_KEYS.some((k) => fc[k]))
    parts.push("research refreshed");
  return parts.length > 0 ? parts.join(", ") : null;
}

// `snapshot` (the old summary) is on audit rows written before it left the
// schema (2026-12-02).
const RESEARCH_KEYS = [
  "snapshot",
  "bullCase",
  "bearCase",
  "recentCatalysts",
  "fundamentals",
  "latestEarnings",
  "catalystsAndEvents",
  "analystConsensus",
  "insiderTechnical",
  "researchData",
] as const;

// ── Rail dot ─────────────────────────────────────────────────────────────────
// One mark, one meaning, on every line (the owner's design, 2026-12-02):
//   waiting   a proposal still waiting for you: amber, glowing. Nothing else is amber.
//   answered  a proposal that has ended, on its Proposed line: solid, the foreground.
//   buy/sell  a trade that happened: green in, orange out, whether it was proposed or not.
//   no-trade  a proposal that ended with nothing traded (declined, expired,
//             withdrawn, approved and then cancelled): a hollow ring.
// Everything else gray. Until 2026-12-02 every declined and expired ending
// was amber too, so a stock with 28 lapsed sales read as 28 waiting ones.

export type DotKind =
  | "buy"
  | "sell"
  | "waiting"
  | "answered"
  | "no-trade"
  | "quiet"
  | "default";

const DOTS: Record<EventKind, DotKind> = {
  opened: "buy",
  bought: "buy",
  sold: "sell",
  "sold-fill": "sell",
  closed: "sell",
  declined: "no-trade",
  expired: "no-trade",
  withdrawn: "no-trade",
  proposed: "waiting",
  approved: "default",
  fired: "default",
  reviewed: "default",
  note: "default",
  "shared-note": "default",
  created: "default",
  updated: "default",
  "edited-by-you": "default",
  invalidated: "default",
  superseded: "default",
  dropped: "default",
  "back-to-watching": "default",
  status: "default",
  unknown: "default",
};

export function dotFor(u: TimelineUpdate): DotKind {
  const kind = eventKind(u);
  // Only a proposal still waiting on the owner glows; once it is answered or ends, its Proposed line is the answered mark.
  if (kind === "proposed" && !isAwaiting(u)) return "answered";
  // Approved, then cancelled before it filled: nothing traded.
  if (kind === "approved" && proposalStatus(u) === "CANCELLED") return "no-trade";
  return DOTS[kind];
}

/** The word for a proposal's end, from the Order's status on its Proposed row; null while it still waits. */
export function proposalOutcomeWord(u: TimelineUpdate): string | null {
  if (eventKind(u) !== "proposed" || isAwaiting(u)) return null;
  const status = (u.fieldChanges as { proposal?: { to?: { status?: unknown } } } | null)?.proposal?.to?.status;
  return status === "EXPIRED" ? "— expired" : status === "WITHDRAWN" ? "— withdrawn" : status === "REJECTED" ? "— declined" : typeof status === "string" ? "— approved" : null;
}

// ── Timeline assembly (grouping · clustering · spans) ────────────────────────
// Pure pipeline the component renders from. Rows arrive newest-first.

export type TimelineItem =
  | { kind: "event"; row: TimelineUpdate }
  /** ≥2 consecutive items that print the same sentence — see `foldKey`. */
  | { kind: "fold"; items: TimelineItem[] };

export type TimelineFilter = "all" | "money" | "triggers";

function rowMatchesFilter(row: TimelineUpdate, filter: TimelineFilter): boolean {
  if (filter === "all") return true;
  if (filter === "money")
    return (
      row.type.startsWith("PROPOSAL_") ||
      row.type === "ORDER_FILLED" ||
      row.type === "STATUS_CHANGED" ||
      row.type === "CLOSED"
    );
  return (
    row.type === "TRIGGER_FIRED" ||
    // Keep the response rows too, so fire→decision episodes survive the
    // filter instead of collapsing to bare conditions.
    (row.triggerId != null &&
      (row.type === "UPDATED" || row.type === "REVIEWED"))
  );
}

/**
 * The feed as the tab draws it: each line itself (a fire, a note, a
 * proposal, your edit), newest first, with consecutive identical lines
 * folded. Until 2026-10-30 a fire was paired with the next review after it
 * and drawn as one row with a guessed outcome; the one paragraph per trade
 * makes every line its own, as the agent reads them.
 */
export function buildTimeline(
  rows: TimelineUpdate[],
  filter: TimelineFilter,
): TimelineItem[] {
  const items: TimelineItem[] = rows.filter((r) => rowMatchesFilter(r, filter)).map((row) => ({ kind: "event", row }));

  // ── The one clustering rule ───────────────────────────────────────────
  // Consecutive items that READ THE SAME fold into one "×N" row covering
  // their date range. Nothing about triggers, nothing about what is
  // "quiet" — if two rows in a row would print the same sentence, you only
  // want to be told once.
  //
  // This replaced two separate mechanisms that each folded a different
  // thing with its own rules: a "repeat" fold for identical trigger
  // episodes (the P1-37 re-fire wall) and a "cluster" fold for runs of
  // housekeeping rows ("5 quiet check-ins"). Both are this.
  const out: TimelineItem[] = [];
  let run: TimelineItem[] = [];
  const flush = () => {
    if (run.length >= 2) out.push({ kind: "fold", items: run });
    else out.push(...run);
    run = [];
  };
  for (const item of items) {
    if (run.length > 0 && foldKey(run[0]) !== foldKey(item)) flush();
    run.push(item);
  }
  flush();
  return out;
}

/**
 * What makes two consecutive rows "the same row twice": the sentence they
 * print. Derived from the rendered title, so nothing can read identically
 * on screen and fail to fold, or fold while reading differently.
 *
 * A row with its own prose never folds — the writing is the point, and two
 * paragraphs are not one row said twice.
 */
function foldKey(item: TimelineItem): string {
  if (item.kind === "fold") return `fold:${item.items.length}`;
  const row = toRow(item);
  if (row.description) return `unique:${row.key}`;
  const t = row.title;
  return `${t.primary}|${t.secondary ?? ""}|${t.outcome ?? ""}`;
}

/** Newest timestamp an item covers (drives month headers). */
export function itemTimestamp(item: TimelineItem): string {
  if (item.kind === "event") return item.row.timestamp;
  return itemTimestamp(item.items[0]);
}

/** A proposal's stretch of the rail: still waiting for you, or ended. */
export type SpanKind = "waiting" | "ended";

/**
 * The rail a proposal covers, drawn dashed: from its Proposed line to the
 * line it ended on (same orderId), and for one still waiting, from its
 * Proposed line up to the newest line, since everything above it happened
 * while it waited. Keyed by display index i: the line UNDER item i. Where
 * two overlap, a waiting one wins.
 */
export function proposalSpanSegments(items: TimelineItem[]): Map<number, SpanKind> {
  const byOrder = new Map<string, number[]>();
  const waitingAt: number[] = [];
  items.forEach((item, idx) => {
    if (item.kind !== "event") return;
    const oid = proposalOrderId(item.row);
    if (!oid) return;
    if (eventKind(item.row) === "proposed" && isAwaiting(item.row)) waitingAt.push(idx);
    const arr = byOrder.get(oid);
    if (arr) arr.push(idx);
    else byOrder.set(oid, [idx]);
  });
  const segments = new Map<number, SpanKind>();
  for (const idxs of byOrder.values()) {
    if (idxs.length < 2) continue;
    for (let i = Math.min(...idxs); i < Math.max(...idxs); i++) segments.set(i, "ended");
  }
  for (const at of waitingAt) for (let i = 0; i < at; i++) segments.set(i, "waiting");
  return segments;
}

/**
 * Month header label — "August"; "November 2025" when it isn't this year;
 * and a year or more back, the year alone: that far out the month says
 * nothing the reader needs.
 */
function monthLabel(d: Date, now: Date): string {
  if (now.getTime() - d.getTime() >= 365 * 86_400_000) return String(d.getFullYear());
  const month = d.toLocaleString("en-US", { month: "long" });
  return d.getFullYear() === now.getFullYear()
    ? month
    : `${month} ${d.getFullYear()}`;
}

/**
 * The period a row falls in, as the list labels it: "Today", "Yesterday",
 * "This week" (the last seven days), then the month ("October", or
 * "November 2025" in another year), then just the year once a row is a year
 * or more old. The labels carry the time now that a row's own timestamp
 * shows only on hover.
 */
export function periodLabel(timestamp: string, now = new Date()): string {
  const d = new Date(timestamp);
  if (!Number.isFinite(d.getTime())) return "";
  if (d.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  if (now.getTime() - d.getTime() < 7 * 86_400_000) return "This week";
  return monthLabel(d, now);
}

/** A label where the period changes, newest first; null where it doesn't. The first is whatever period the first row is in. */
export function groupLabels(timestamps: string[], now = new Date()): (string | null)[] {
  return timestamps.map((t, i) => {
    const label = periodLabel(t, now);
    return i === 0 || label !== periodLabel(timestamps[i - 1], now) ? label : null;
  });
}

// ── Field-change lines (expanded view) ───────────────────────────────────────
// Exact from → to for the scalar plan fields. The trigger ops carry their
// own lines ("Stop $64 → $71"), so the level columns yield to them.

// Level keys on audit rows written before the level columns went (2026-11-16); new rows carry triggerOps.
const LEVEL_KEYS = new Set(["targetPrice", "stopLoss", "entryPrice"]);

const SCALAR_LINES: Array<{
  key: string;
  label: string;
  fmt: (v: unknown) => string;
}> = [
  { key: "targetPrice", label: "Upside", fmt: fmtLevel },
  { key: "stopLoss", label: "Floor", fmt: fmtLevel },
  { key: "entryPrice", label: "Buy", fmt: fmtLevel },
  { key: "outlook", label: "Outlook", fmt: fmtOutlook },
  { key: "conviction", label: "Conviction", fmt: fmtPlain },
  { key: "horizon", label: "Horizon", fmt: fmtPlain },
];

function fmtLevel(v: unknown): string {
  return typeof v === "number" ? `$${v.toFixed(2)}` : "—";
}

/** "Bullish"; a stock with no outlook yet reads "not rated". */
function fmtOutlook(v: unknown): string {
  return typeof v === "string" && v ? `${v.charAt(0)}${v.slice(1).toLowerCase()}` : "not rated";
}

function fmtPlain(v: unknown): string {
  return v == null ? "—" : String(v);
}

/**
 * One chip per trigger op. `fieldChanges.triggerOps.to` is the list of ops
 * the caller sent, stored verbatim with the line the feed shows. Rows from
 * before ops (a `triggers` from/to diff) render no chips — their summary
 * still says what happened.
 */
export type LadderChange = {
  kind: "add" | "remove" | "edit" | "not-applied";
  text: string;
};

/** The trigger ops on a row, [] when it has none. */
export function ladderChangeLines(u: TimelineUpdate): LadderChange[] {
  const ops = u.fieldChanges?.triggerOps?.to;
  if (!Array.isArray(ops)) return [];
  return ops.flatMap((o) => {
    const { op, text } = (o ?? {}) as { op?: unknown; text?: unknown };
    if (typeof text !== "string" || !text) return [];
    const kind = op === "add" ? "add" : op === "remove" ? "remove" : "edit";
    return [{ kind, text } as LadderChange];
  });
}


/**
 * What a call asked for and did not get, one chip each, from the row's
 * `fieldChanges.notApplied` (update_thesis): "Not applied: back to
 * watching — the position is still open". Kept apart from the trigger ops,
 * so a row that changed nothing still reads "no change".
 */
export function notAppliedLines(u: TimelineUpdate): LadderChange[] {
  const list = (u.fieldChanges as { notApplied?: { to?: unknown } } | null)?.notApplied?.to;
  if (!Array.isArray(list)) return [];
  return list.flatMap((e) => {
    const { field, to, why } = (e ?? {}) as { field?: unknown; to?: unknown; why?: unknown };
    if (typeof field !== "string") return [];
    const reason = typeof why === "string" && why ? ` — ${why}` : "";
    return [{ kind: "not-applied" as const, text: `Not applied: ${askedFor(field, to)}${reason}` }];
  });
}

/**
 * The KPIs a refresh took off the stock, one chip each (g-kpi-dropped): "KPI
 * struck: Net new ARR over $200M a quarter — missed at $185M", or one that
 * left with no reason given. From the row's `fieldChanges.kpisStruck` and
 * `kpisDropped` (update_thesis).
 */
export function kpiLines(u: TimelineUpdate): LadderChange[] {
  const fc = u.fieldChanges as { kpisStruck?: { to?: unknown }; kpisDropped?: { to?: unknown } } | null;
  const struck = Array.isArray(fc?.kpisStruck?.to) ? fc.kpisStruck.to : [];
  const dropped = Array.isArray(fc?.kpisDropped?.to) ? fc.kpisDropped.to : [];
  return [
    ...struck.flatMap((e) => {
      const { kpi, reason } = (e ?? {}) as { kpi?: unknown; reason?: unknown };
      return typeof kpi === "string" ? [{ kind: "remove" as const, text: `KPI struck: ${kpi}${typeof reason === "string" && reason ? ` — ${reason}` : ""}` }] : [];
    }),
    ...dropped.flatMap((k) => (typeof k === "string" ? [{ kind: "remove" as const, text: `KPI dropped, no reason given: ${k}` }] : [])),
  ];
}

function askedFor(field: string, to: unknown): string {
  const price = typeof to === "number" ? ` $${to}` : "";
  const word = typeof to === "string" ? to.toLowerCase() : null;
  if (field === "change_status") return to === "WATCHING" ? "back to watching" : to === "INVALIDATED" ? "invalidate" : to === "ARCHIVED" ? "drop the stock" : "status change";
  if (field === "direction") return to === "PASS" ? "pass" : word ? `flip to ${word}` : "direction change";
  if (field === "conviction") return word ? `conviction ${word}` : "conviction";
  if (field === "entry_price") return `buy at${price}`;
  if (field === "target_price") return `upside line${price}`;
  if (field === "stop_loss") return `floor${price}`;
  if (field === "triggers") return "trigger changes";
  return field.replace(/_/g, " ");
}

/** The principal's written note on a declined proposal, when present. */
export function proposalUserMessage(u: TimelineUpdate): string | null {
  const fc = u.fieldChanges as
    | { proposal?: { to?: { userMessage?: unknown } } }
    | null;
  const msg = fc?.proposal?.to?.userMessage;
  return typeof msg === "string" && msg.trim().length > 0 ? msg : null;
}

// ── The row view-model — ONE shape, rendered one way ─────────────────────────
// Every timeline item (event / trigger episode / ×N repeat / quiet cluster)
// maps into this before rendering, so the component has no per-type branches
// left. Variants live here as data, not as JSX conditionals.
//
//   dot          which of the six rail marks
//   title        two-tone sentence (+ optional medium outcome clause)
//   chips        sub-metadata (ladder rung changes) — ALWAYS visible,
//                ALWAYS chips. Scalars are never repeated here; they're
//                already in title.secondary.
//   description  prose, clamped to 2 lines; `showDescription` decides
//                whether it's visible before any click, per type.
//   fold         true for the roll-up rows whose whole surface is a control

export interface TimelineRow {
  key: string;
  /** Underlying ThesisUpdate type ("" for fold rows) — lets the caller
   * target a specific row (e.g. merging provenance into CREATED). */
  type: string;
  dot: DotKind;
  title: TitleSegments;
  chips: LadderChange[];
  /** Quote at the moment of the event. Null when unknown, and null on
   * trade rows whose title already carries the fill price. */
  price: number | null;
  /** The move from the previous priced row (the one before it in time), set by `withPriceChanges`. */
  priceChange?: { dollars: number; pct: number } | null;
  description: string | null;
  /** Per-type constant: is the description visible before any click? */
  showDescription: boolean;
  /**
   * When it happened, already worded — a relative stamp for a single moment
   * ("3h", "Mon 11:56 AM"), a span for an episode ("fired Sep 16 – 17 ·
   * answered Sep 18") or for a fold ("Aug 13 – 17"). ONE field: the row used
   * to carry a raw timestamp and a pre-built range and the component had to
   * know which kinds used which.
   */
  when: string;
  runId: string | null;
  /** Order id — drives the dashed proposal span. */
  orderId: string | null;
  /** Fold row (×N roll-up): the row itself is the control. */
  fold: boolean;
  /** An agent note's impact and effect, drawn as its flame and Bullish / Bearish / Neutral in place of their words. */
  signal?: { impact: string | null; effect: string | null } | null;
}

/** An agent note's two fields, off its line (lib/agent/shared-notes.ts noteLine); null on any other line. */
function noteSignalOf(u: TimelineUpdate): TimelineRow["signal"] {
  if (u.type !== "SHARED_NOTE") return null;
  const to = (u.fieldChanges as { sharedNote?: { to?: { impact?: string | null; effect?: string | null } } } | null)?.sharedNote?.to;
  return to?.impact || to?.effect ? { impact: to.impact ?? null, effect: to.effect ?? null } : null;
}

/** An edit you made by hand: the trigger popover marks it in fieldChanges; older rows carry a [USER] tag on the note. */
export function isYourEdit(u: { rationale?: string | null; fieldChanges?: unknown }): boolean {
  const source = (u.fieldChanges as Record<string, { to?: unknown } | undefined> | null | undefined)?.source;
  return source?.to === "USER" || (u.rationale?.startsWith("[USER]") ?? false);
}

/** The prose for a row. Your words on a decline are said to be yours, in the paragraph's own style. */
function describe(u: TimelineUpdate): string | null {
  const note = proposalUserMessage(u);
  if (note) return `Submitted by you: “${note}”`;
  const r = u.rationale?.trim();
  if (!r) return null;
  // Principal UI edits carry a [USER] marker the title already reflects.
  return r.replace(/^\[USER\]\s*/, "");
}

/** Map any timeline item to the single render shape. */
export function toRow(item: TimelineItem): TimelineRow {
  if (item.kind === "event") {
    const u = item.row;
    const text = describe(u);
    const title = titleSegments(u);
    // An agent note's title ends with its fields in words ("· high impact · weaker", what a run reads); here they are the signal.
    const signal = noteSignalOf(u);
    return {
      key: u.id,
      type: u.type,
      dot: dotFor(u),
      title: signal ? { ...title, secondary: title.secondary?.split(" · ")[0] ?? null } : title,
      signal,
      chips: [...ladderChangeLines(u), ...kpiLines(u), ...notAppliedLines(u)],
      // A Bought/Sold title already reads "… at $832.84" — don't repeat it.
      price: u.type === "PROPOSAL_APPROVED" || u.type === "ORDER_FILLED" ? null : u.priceAtTime,
      description: text,
      // A review's own row follows the same rule as an episode's: if it
      // changed nothing, its paragraph is the agent restating the thesis and
      // stays collapsed. A transaction row is never collapsed this way — its
      // write-up is the only place that reasoning appears.
      // Every line shows its words: two lines, a click for the rest.
      showDescription: true,
      when: relativeTimestamp(u.timestamp),
      runId: u.runId,
      orderId: proposalOrderId(u),
      fold: false,
    };
  }

  // ── The fold row ──
  // N consecutive rows that print the same sentence. It borrows the first
  // one's title and dot and adds "×N" — there is no separate vocabulary for
  // a folded trigger versus a folded check-in, because there is no longer a
  // separate mechanism.
  const first = toRow(item.items[0]);
  const n = item.items.length;
  return {
    key: `f:${first.key}`,
    type: first.type,
    dot: first.dot,
    title: {
      ...first.title,
      secondary: `${first.title.secondary ?? ""}${first.title.secondary ? " " : ""}×${n}`,
    },
    chips: [],
    price: null,
    description: null,
    showDescription: false,
    when: relativeTimestamp(itemTimestamp(item)),
    runId: null,
    orderId: null,
    fold: true,
  };
}

/**
 * A plain review: a run looked and left the plan alone. Its title is the one
 * word "Review", on screen and in the agent's read. Everything that happened
 * (a fire, a proposal, a trade, your edit, your note, a plan change) keeps
 * its own title. Every row has a title line (the owner, 2026-10-30: the
 * paragraph never sits beside the price and the actions).
 */
export function isPlainReview(u: TimelineUpdate): boolean {
  const kind = eventKind(u);
  if (kind === "reviewed") return true;
  return kind === "updated" && updatedSecondary(u) == null && ladderChangeLines(u).length === 0 && kpiLines(u).length === 0 && notAppliedLines(u).length === 0;
}

/**
 * Each priced row's move from the previous priced row in time (the list is
 * newest first, so the one after it). Fold rows carry no price and are skipped. The oldest priced row has no
 * move to show, and neither does a row at the same price as the one before it.
 */
export function withPriceChanges(rows: TimelineRow[]): TimelineRow[] {
  const out = rows.map((r) => ({ ...r, priceChange: null as TimelineRow["priceChange"] }));
  let prev: number | null = null;
  for (let i = out.length - 1; i >= 0; i--) {
    const r = out[i];
    if (r.price == null) continue;
    if (prev != null && prev > 0 && r.price !== prev) out[i] = { ...r, priceChange: { dollars: r.price - prev, pct: ((r.price - prev) / prev) * 100 } };
    prev = r.price;
  }
  return out;
}

/**
 * A paragraph is never printed twice in a row.
 *
 * A proposal's life — Proposed, then Expired or Declined, and the episode
 * that staged it — each carries the ORIGINAL rationale, so ISRG showed "I am
 * buying $ISRG here because the stock has confirmed the entry level…" on
 * three rows. They are not adjacent (the episode sits between the Proposed
 * and the Expired), so this is once per feed, not once in a row. Later
 * copies keep their title, date and dot; only the repeated text goes.
 */
export function dropRepeatedProse(rows: TimelineRow[]): TimelineRow[] {
  const seen = new Set<string>();
  return rows.map((r) => {
    const text = r.description?.replace(/\s+/g, " ").trim();
    if (!text) return r;
    if (seen.has(text)) return { ...r, description: null, showDescription: false };
    seen.add(text);
    return r;
  });
}

// ── Relative timestamps ──────────────────────────────────────────────────────
// Back-to-back "Aug 12, 9:45 AM" rows are unreadable when a thesis logs a
// dozen events a day (principal, 2026-08-21). Precision decays with age:
// today is relative, the last week keeps a weekday + clock, older rows are
// just a date.

export function relativeTimestamp(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const ms = now.getTime() - d.getTime();
  if (!Number.isFinite(d.getTime())) return "";
  const mins = Math.floor(ms / 60_000);
  const time = d.toLocaleString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;

  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `${Math.floor(mins / 60)}h`;

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;

  const days = Math.floor(ms / 86_400_000);
  if (days < 7)
    return `${d.toLocaleString("en-US", { weekday: "short" })} ${time}`;

  return d.getFullYear() === now.getFullYear()
    ? d.toLocaleString("en-US", { month: "short", day: "numeric" })
    : d.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}
