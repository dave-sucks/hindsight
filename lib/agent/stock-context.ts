/**
 * stock-context.ts — what an agent is handed about one stock before it
 * decides: its Activity (lib/thesis/activity-feed.ts) as one list, newest
 * first, one sentence per line (`activityRead`). The rule is a filter and
 * nothing else:
 *
 *   in  — from the last 45 days (`READ_DAYS`): the newest 3 reviews (a run's
 *         line with a note; one per run), the newest 3 news notes (the Market
 *         Reviewer's, medium or high impact), the owner's newest 3 notes; and
 *         the owner's last answer on a trade in this stock, an approval or a
 *         decline, with words or none, whatever its date (`READ`);
 *   out — trigger edits, trigger fires, the runs' proposal steps, and
 *         low-impact news.
 *
 * The newest two of the runs' reviews and the news read in full (`FULL`);
 * an older one reads as its first sentence with its id, one read away by
 * that id (get_stocks' note_ids). The owner's notes and answers are always
 * whole (expert review 5.3-8).
 *
 * At a row's depth (docs/plans/TOOLS.md §2, §13) the same list is filtered to
 * "since the last look" (`sinceLastLook`): its analyst's newest review and
 * every line since, with no count per kind; the owner's notes from the 45
 * days; and the owner's last answer on a trade whatever its date. A stock its
 * analyst hasn't reviewed in the 45 days reads the 45 days. One reader, one
 * filter more.
 *
 * Every sentence has the same parts: what it is, who wrote it, when, the
 * price then, the verdict when it has one, and the note. Every agent reads
 * the same list; it is built here and nowhere else.
 *
 * Two facts read off the same feed stay here: the fires no run has answered
 * (`openFires`), which decide whether the stock is on a run's list, and what
 * the owner set on each trigger (`ownerSets`), said on the trigger's own line.
 *
 * Pure: needs-action.ts imports it.
 */
import { writerOf } from "@/lib/thesis/writers";
import { isNotelessEdit } from "@/lib/agent/no-note";
import { proposalSideQty, proposalUserMessage, type TimelineUpdate } from "@/components/agent/sheets/thesis-timeline-utils";
import type { FeedItem } from "@/lib/thesis/activity-feed";
import { firstSentence } from "@/lib/portfolio/snapshot";

/** One Activity line, as the callers load it. Any order. */
export interface ActivityRow {
  id?: string;
  type: string;
  timestamp: Date;
  triggerId?: string | null;
  summary?: string | null;
  rationale?: string | null;
  fieldChanges?: unknown;
  /** Set when a run wrote the line; null for the principal and the app's bookkeeping. */
  runId?: string | null;
  runMode?: string | null;
  priceAtTime?: number | null;
}

/** A trigger fired since the last agent answer. */
export interface OpenFire {
  triggerId: string;
  count: number;
  firstAt: Date;
  lastAt: Date;
  lastPrice: number | null;
  /** The newest fire line's summary — the label when the trigger is gone. */
  summary: string | null;
}

export interface StockContext {
  /** The list, ready to print; null when nothing on the stock is read. */
  text: string | null;
  openFires: OpenFire[];
  /** The owner's newest change to each trigger, by trigger id. */
  ownerSets: Map<string, OwnerSet>;
}

/** The owner's newest change to a trigger: when, and what it was before (null when it was added, or nothing in its sentence moved). */
export interface OwnerSet {
  at: Date;
  was: string | null;
}

type Changes = {
  source?: { to?: unknown };
  triggerOps?: { to?: Array<{ op?: string; id?: string; text?: string }> };
  proposal?: { to?: { intent?: string; quantity?: number; proposedQuantity?: number; edited?: boolean; userMessage?: string } };
};
const changesOf = (r: ActivityRow): Changes =>
  r.fieldChanges && typeof r.fieldChanges === "object" ? (r.fieldChanges as Changes) : {};
const newestFirst = <T extends ActivityRow>(rows: T[]): T[] => [...rows].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const money = (n: number) => `$${n.toFixed(2)}`;

/** A proposal step, or an edit made by hand. */
export function isPrincipalRow(r: ActivityRow): boolean {
  if (r.type.startsWith("PROPOSAL_")) return true;
  if (r.runId) return false;
  return (r.rationale ?? "").startsWith("[USER]") || changesOf(r).source?.to === "USER";
}

/**
 * A line a run wrote: a review, an update, a status move, a close. Not a fire,
 * a proposal step, the principal's edit, or the app's bookkeeping (those
 * carry no run).
 */
export function isAgentAnswer(r: ActivityRow): boolean {
  return !!r.runId && r.type !== "TRIGGER_FIRED" && r.type !== "NOTE" && !isPrincipalRow(r) && !isNotelessEdit(r.fieldChanges);
}

/**
 * How a removal in the cleanup of copied rules (scripts/sweep-frozen-copies.ts)
 * begins its summary; thesis-edit.ts writes it from here. Those removals took
 * template lines off stocks and decided nothing about a stock, so they never
 * ask a run for an answer.
 */
export const COPIED_RULE_CLEANUP = "Removed a copied rule from ";

/** Every trigger fired after the newest agent answer, newest first. */
export function openFires(rows: ActivityRow[]): OpenFire[] {
  const byTrigger = new Map<string, OpenFire>();
  for (const r of newestFirst(rows)) {
    if (isAgentAnswer(r)) break;
    if (r.type !== "TRIGGER_FIRED" || !r.triggerId) continue;
    const seen = byTrigger.get(r.triggerId);
    if (seen) {
      seen.count += 1;
      seen.firstAt = r.timestamp;
    } else {
      byTrigger.set(r.triggerId, {
        triggerId: r.triggerId,
        count: 1,
        firstAt: r.timestamp,
        lastAt: r.timestamp,
        lastPrice: typeof r.priceAtTime === "number" ? r.priceAtTime : null,
        summary: r.summary ?? null,
      });
    }
  }
  return [...byTrigger.values()];
}

const ET = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "09-14 11:43", Eastern. */
export function etStamp(d: Date): string {
  const p = Object.fromEntries(ET.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** The feed item in the shape the Activity tab's title grammar reads. */
export function asTimelineUpdate(item: FeedItem): TimelineUpdate {
  return {
    ...item,
    timestamp: item.timestamp.toISOString(),
    fieldChanges: (item.fieldChanges ?? null) as TimelineUpdate["fieldChanges"],
    positionAtTime: (item.positionAtTime ?? null) as TimelineUpdate["positionAtTime"],
  };
}

/** How many of each kind of line an agent reads, the newest of each. Every kind has a number. */
export const READ = { review: 3, news: 3, note: 3, answer: 1, move: 1 } as const;
type Kind = keyof typeof READ;
/** How many of the newest reviews and news lines read in full; an older one is its first sentence. */
export const FULL = 2;
/** How far back an agent reads: nothing older than this many days. */
export const READ_DAYS = 45;
/** The Market Reviewer's news an agent reads: a low note is background, left on the Activity tab. */
const NEWS_IMPACTS: ReadonlySet<string> = new Set(["medium", "high"]);

const WHEN = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

type Read = { kind: Kind; what: string; who: string; verdict: string | null; note: string };
/** To an agent "you" is the agent: the owner's lines name the owner (expert review F1). The screen keeps "you" (`writerOnScreen`). */
const OWNER = "the owner";
const ownerNamed = (who: string | null) => (who == null || who === "you" ? OWNER : who);
type SharedNote = { author?: string; impact?: string | null; effect?: string | null };

/** The line as an agent reads it, or null when the filter leaves it out. */
function readOf(i: FeedItem): Read | null {
  const note = oneLine((i.rationale ?? "").replace(/^\[USER\]\s*/, ""));
  if (i.type === "TRIGGER_FIRED") return null;
  // The owner's answer on a trade, named "Declined sell 300 shares" or "Approved buy 20 shares", with the words they
  // wrote on it when they wrote any: an answer with none still counts (TOOLS.md §13).
  if (i.type === "PROPOSAL_REJECTED" || (i.type === "PROPOSAL_APPROVED" && i.id.startsWith("order:"))) {
    const tu = asTimelineUpdate(i);
    const words = i.type === "PROPOSAL_REJECTED" ? (proposalUserMessage(tu) ?? (i.id.startsWith("order:") ? note : null)) : null;
    return { kind: "answer", what: [i.type === "PROPOSAL_REJECTED" ? "Declined" : "Approved", proposalSideQty(tu)].filter(Boolean).join(" "), who: OWNER, verdict: null, note: words ? oneLine(words) : "" };
  }
  if (i.type.startsWith("PROPOSAL_") && !i.runId) return null;
  // The stock moved to another analyst by an edit, not a move order (Dec 3, 2026): the owner's, like a move they approve.
  const moved = (i.fieldChanges as { analyst?: { from?: unknown; to?: unknown } } | null)?.analyst;
  if (i.type === "UPDATED" && moved && (moved.from || moved.to)) {
    return { kind: "move", what: `Moved from ${String(moved.from ?? "no analyst")} to ${String(moved.to ?? "no analyst")}`, who: OWNER, verdict: null, note };
  }
  if (!note) return null;
  if (i.type === "SHARED_NOTE") {
    const n = ((i.fieldChanges as { sharedNote?: { to?: SharedNote } } | null)?.sharedNote?.to ?? {}) as SharedNote;
    if (n.author !== "MARKET_REVIEWER") return { kind: "note", what: "Note", who: ownerNamed(writerOf(i)), verdict: null, note };
    if (!NEWS_IMPACTS.has(n.impact ?? "")) return null;
    return { kind: "news", what: "News", who: writerOf(i) ?? "the Market Reviewer", verdict: [n.impact ? `${n.impact} impact` : null, n.effect].filter(Boolean).join(", ") || null, note };
  }
  if (i.type === "NOTE") return { kind: "note", what: "Note", who: ownerNamed(writerOf(i)), verdict: null, note };
  // A review: a run's line with a note. An edit saved with no note, the owner's edit and the app's own lines carry no run or no note.
  if (!i.runId || isNotelessEdit(i.fieldChanges)) return null;
  return { kind: "review", what: "Review", who: writerOf(i) ?? "an agent", verdict: i.verdict ? i.verdict.toLowerCase() : null, note };
}

/** The id a later note answers, and a read asks for the line by. */
const lineId = (i: FeedItem) => i.noteId ?? (i.id.startsWith("order:") || i.id.startsWith("note:") ? null : i.id);

/** A note's first sentence (`firstSentence`, lib/portfolio/snapshot.ts), with "…" when there is more. */
function firstOf(note: string): string {
  const first = firstSentence(note);
  return first && first.length < note.replace(/\s+/g, " ").trim().length ? `${first} …` : note;
}

/** "Review by its analyst, Nov 18, 8:01 AM at $39.27: weaker. <note> [id …]" — the id is the one a later note answers. */
function sentence(i: FeedItem, r: Read, whole = true): string {
  const price = i.priceAtTime != null ? ` at ${money(i.priceAtTime)}` : "";
  const id = lineId(i);
  const said = `${r.verdict ? `${r.verdict}. ` : ""}${whole ? r.note : firstOf(r.note)}`;
  return `  ${r.what} by ${r.who}, ${WHEN.format(i.timestamp)}${price}${said ? `: ${said}` : ""}${id ? ` [id ${id}]` : ""}`;
}

/** Its analyst's newest review in the feed (newest first), its timestamp; null when there is none. */
function lastLook(feed: FeedItem[], oldest: number): number | null {
  for (const i of feed) {
    if (i.timestamp.getTime() < oldest) break;
    const r = readOf(i);
    if (r?.kind === "review" && r.who === "its analyst") return i.timestamp.getTime();
  }
  return null;
}

/** The stock's Activity as every agent reads it (see the top of the file); `sinceLastLook` filters it to a row's depth. */
export function activityRead(args: { ticker: string; feed: FeedItem[]; now?: Date; full?: ReadonlySet<string>; sinceLastLook?: boolean }): string | null {
  const oldest = args.now ? args.now.getTime() - READ_DAYS * 86_400_000 : -Infinity;
  const look = args.sinceLastLook ? lastLook(args.feed, oldest) : null;
  const runs = new Set<string>();
  const read: Record<Kind, number> = { review: 0, news: 0, note: 0, answer: 0, move: 0 };
  const lines: string[] = [];
  let whole = 0;
  let cut = false;
  for (const i of args.feed) {
    const r = readOf(i);
    const id = lineId(i);
    // A line asked for by its id reads whole, wherever it falls.
    if (r && id && args.full?.has(id)) {
      lines.push(sentence(i, r));
      continue;
    }
    if (!r) continue;
    // The owner's last answer on a trade and last move of the stock are read whatever their date; everything else is from the 45 days.
    const always = r.kind === "answer" || r.kind === "move";
    if (i.timestamp.getTime() < oldest && !always) continue;
    // Since the last look: the review itself and every line since, however many; before it, the owner's notes, answer and move.
    const sinceLook = look != null && i.timestamp.getTime() >= look;
    if (look != null && !sinceLook && r.kind !== "note" && !always) continue;
    if (!sinceLook && read[r.kind] >= READ[r.kind]) continue;
    if (always && read[r.kind] >= READ[r.kind]) continue;
    // A run that saved its note on two lines is one review.
    if (r.kind === "review" && runs.has(i.runId!)) continue;
    if (r.kind === "review") runs.add(i.runId!);
    read[r.kind] += 1;
    // The owner's lines are whole; the runs' and the news, the newest FULL.
    const mine = r.kind === "note" || always;
    const full = mine || whole < FULL;
    if (!mine && full) whole += 1;
    if (!full && firstOf(r.note) !== r.note) cut = true;
    lines.push(sentence(i, r, full));
  }
  if (lines.length === 0) return null;
  const T = args.ticker.toUpperCase();
  const move = read.move > 0 ? "; and the owner's move of it to another analyst" : "";
  const head =
    look != null
      ? `Activity on $${T} since its analyst's last review, newest first: that review and every line since, ${READ.note} of the owner's notes from the last ${READ_DAYS} days, and the owner's last answer on a trade, whatever its date${move}. The owner's lines whole; of the rest, the newest ${FULL} in full and the older by their first sentence.`
      : `Activity on $${T} in the last ${READ_DAYS} days, newest first: the last ${READ.review} reviews, ${READ.news} news notes and ${READ.note} of the owner's notes; and the owner's last answer on a trade, whatever its date${move}. The owner's lines whole; of the rest, the newest ${FULL} in full and the older by their first sentence.`;
  return [
    head,
    ...lines,
    // Where the rest is: a line whole by its id; at a row's depth, the stock read in full (a read by name), its 45 days and its raw log.
    [cut ? `A line in full: get_stocks(tickers: ["${T}"], note_ids: ["<its id>"]).` : null, args.sinceLastLook ? `${look != null ? `The ${READ_DAYS} days and the raw log` : "The raw log"}: get_stocks(tickers: ["${T}"], detail: "full").` : null].filter(Boolean).join(" ") || null,
  ].filter((x): x is string => x != null).join("\n");
}

/** "Sell if below $930.60" beside "Sell if below $804" → "$930.60": the part of the old sentence the new one doesn't share. */
function wasWords(before: string, after: string): string | null {
  if (before === after) return null;
  const a = before.split(" ");
  const b = after.split(" ");
  let same = 0;
  while (same < a.length - 1 && a[same] === b[same]) same += 1;
  return a.slice(same).join(" ");
}

/** The owner's newest change to each trigger, read off the stock's own Activity lines: when, and what the trigger was before. */
export function ownerSets(feed: FeedItem[]): Map<string, OwnerSet> {
  const out = new Map<string, OwnerSet>();
  for (const item of feed) {
    if (!isPrincipalRow(item)) continue;
    const ops = changesOf(item).triggerOps?.to;
    for (const o of Array.isArray(ops) ? ops : []) {
      if (!o?.id || out.has(o.id) || o.op === "remove") continue;
      const changed = /^Changed: (.+) → (.+)$/.exec(o.text ?? "");
      out.set(o.id, { at: item.timestamp, was: changed ? wasWords(changed[1], changed[2]) : null });
    }
  }
  return out;
}

/** What a run is handed on a stock, and the fires no run has answered, read off the whole feed. */
export function buildStockContext(args: { ticker: string; feed: FeedItem[]; now?: Date; full?: ReadonlySet<string>; sinceLastLook?: boolean }): StockContext {
  return { text: activityRead(args), openFires: openFires(args.feed), ownerSets: ownerSets(args.feed) };
}
