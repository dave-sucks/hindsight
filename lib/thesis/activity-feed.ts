/**
 * activity-feed.ts — a stock's one Activity list.
 *
 * The rule: the Activity tab shows the whole list, the Overview shows the
 * newest 5 lines with a note, and an agent reads a filtered cut of it,
 * one sentence per line (lib/agent/stock-context.ts). One function builds the list, so no two
 * surfaces can disagree:
 * the stock's saved Activity lines (`ThesisUpdate`) plus its orders' steps:
 * a proposal's Proposed / Approved / Declined / Expired, built from its order
 * (the Order table is the source of truth; its ThesisUpdate copies were
 * dropped ~78% of the time by a fire-and-forget bug, so only the price a
 * Declined or Expired copy recorded is read from them), and the fill of an
 * order that was never a proposal (approvals off, or your own click).
 *
 * A paragraph lives in one place: the proposal's reason on its "Proposed"
 * step, your comment on a "Declined" step. An "Approved" or "Expired" step is
 * a title. (Until 2026-10-30 the Expired step carried the proposal's reason
 * again, so the tab showed "Its reason is the Expired line above".)
 *
 * Pure. The loaders are in activity-feed.server.ts (the routes) and
 * lib/agent/work-inputs.ts (the agents' read).
 */
import { wasProposed } from "@/lib/proposals/staged";
import { moveOf, moveWords } from "@/lib/proposals/move-card";

/** How many of a stock's newest written-up lines the Overview shows as Agent insights. */
export const NOTED_ITEMS = 5;

/** One Activity line, as every surface reads it. */
export interface FeedItem {
  id: string;
  timestamp: Date;
  type: string;
  summary: string;
  rationale: string | null;
  fieldChanges: unknown;
  priceAtTime: number | null;
  positionAtTime: unknown;
  triggerId: string | null;
  /** The rule the line answered or fired on, as it stood then; null on proposal steps and on lines saved before 2026-11-03. */
  triggerAction: string | null;
  triggerCondition: unknown;
  signalIds: string[];
  runId: string | null;
  /** The run's mode when a run wrote the line; null otherwise. */
  runMode: string | null;
  /** The analyst whose run wrote it, by name, where the loader read it (the Activity tab's byline, lib/thesis/writers.ts). */
  runAnalyst?: string | null;
  tradeId: string | null;
  /** A review's verdict (STRONGER / UNCHANGED / WEAKER / BROKEN); null when it gave none. */
  verdict: string | null;
  /** What the review decided, and why its trade was refused when it was (lib/agent/review-decision.ts): the screen's title. */
  decision?: string | null;
  decisionRefused?: string | null;
  /** The earlier line this note answers, and when that line was written. */
  answersUpdateId: string | null;
  answersAt: Date | null;
  /** On a Proposed step, the run's note it carries: the saved line a later note can answer. */
  noteId: string | null;
  /** On a step that carries a run's note, what the note changed (its outlook, conviction, opinion), for the screen's line under the title. */
  noteChanges?: unknown;
}

/** A saved Activity line, as the loaders select it (a test's row may carry no id or summary). */
export interface StoredLine {
  id?: string;
  timestamp: Date;
  type: string;
  summary?: string | null;
  rationale?: string | null;
  fieldChanges?: unknown;
  priceAtTime?: number | null;
  positionAtTime?: unknown;
  triggerId?: string | null;
  triggerAction?: string | null;
  triggerCondition?: unknown;
  signalIds?: string[];
  runId?: string | null;
  tradeId?: string | null;
  /** The run that wrote it: its kind, and when it started. */
  run?: { mode: string | null; startedAt?: Date | null; agentConfig?: { name: string } | null } | null;
  runMode?: string | null;
  verdict?: string | null;
  decision?: string | null;
  decisionRefused?: string | null;
  answersUpdateId?: string | null;
  answers?: { timestamp: Date } | null;
}

/** An order on the stock, as the loaders select it. It went through the approval seam when it has a deadline or the triggers its proposal answers. */
export interface ProposalOrder {
  id: string;
  status: string;
  intent: string | null;
  side: string;
  quantity: number | { toString(): string };
  symbol: string;
  rationale: string | null;
  rejectionMessage: string | null;
  expiresAt: Date | null;
  /** A withdrawn proposal: why, in words (who took it back, what replaced it; before Dec 5, 2026 the close pass's reason). Absent on older loaders' rows. */
  withdrawnReason?: string | null;
  alpacaConfirmedAt: Date | null;
  filledPrice: number | null;
  /** The price it was proposed at; absent on older loaders' rows. */
  proposedPrice?: number | null;
  createdAt: Date;
  updatedAt: Date;
  positionId: string | null;
  /** The triggers a proposal answers; absent on older loaders' rows. */
  triggerIds?: string[];
  /** When it was staged as a proposal (since 2026-12-01; older proposals carry an expiry or their triggers). */
  proposedAt?: Date | null;
  filledAt?: Date | null;
  /** The position's cost: a sale's fill carries it, so its gain can be read. */
  position?: { avgCost: number } | null;
  /** A move's card: the analyst it goes to (lib/proposals/move.ts); absent on a trade and on older loaders' rows. */
  move?: unknown;
}

/**
 * When a proposal was answered: a decline's or an approval's time, the close it
 * ran out at, the moment it was taken back; null while it waits. The time its
 * outcome's Activity line carries, and the one get_trades says
 * (lib/agent/proposal-line.ts).
 */
export function answeredAt(o: Pick<ProposalOrder, "status" | "alpacaConfirmedAt" | "expiresAt" | "updatedAt">): Date | null {
  switch (o.status) {
    case "AWAITING_APPROVAL":
      return null;
    case "EXPIRED":
      return o.expiresAt ?? o.updatedAt;
    case "WITHDRAWN":
      return o.updatedAt;
    default:
      // A decline, or an approval (at the broker, filled, a move made, cancelled after).
      return o.alpacaConfirmedAt ?? o.updatedAt;
  }
}

/** The steps of one order: a proposal's "Proposed" anchor, then its outcome when it has one; any other order's fill. */
export function proposalSteps(o: ProposalOrder): FeedItem[] {
  const intent = o.intent ?? "OPEN";
  const quantity = Number(o.quantity);
  const qty = ` — ${o.side === "BUY" ? "buy" : "sell"} ${quantity} sh`;
  // A move to another analyst reads as the move, never as shares bought or sold (g-who-moves).
  const move = intent === "MOVE" ? moveOf(o.move) : null;
  const what = move ? moveWords(move, o.symbol).replace(/^Move/, "move") : `${intent} on ${o.symbol}${qty}`;
  const sale = intent === "CLOSE" || intent === "PARTIAL_CLOSE";
  const fill = { priceAtTime: o.filledPrice ?? null, positionAtTime: sale && o.position ? { qty: quantity, avgCost: o.position.avgCost, unrealizedPnL: null } : null };
  const base = {
    fieldChanges: {
      proposal: {
        from: { orderId: o.id, status: "AWAITING_APPROVAL" },
        // A move names where it goes, for the screen's title ("Move · to Tech Leaders"); a trade carries none.
        // Its prices, for the screen's sentence: what it was proposed at, and what it filled at.
        to: { orderId: o.id, status: o.status, intent, side: o.side, quantity, proposedPrice: o.proposedPrice ?? null, filledPrice: o.filledPrice ?? null, userMessage: o.rejectionMessage, ...(move ? { move: { toAnalyst: move.toAnalyst, fromAnalyst: move.fromAnalyst } } : {}) },
      },
    },
    priceAtTime: null,
    positionAtTime: null,
    triggerId: null,
    triggerAction: null,
    triggerCondition: null,
    signalIds: [] as string[],
    runId: null,
    runMode: null,
    tradeId: o.positionId,
    verdict: null,
    answersUpdateId: null,
    answersAt: null,
    noteId: null,
  };
  if (!wasProposed(o)) {
    // Never a proposal: its fill is its one step.
    return o.status === "FILLED" ? [{ ...base, ...fill, id: `order:${o.id}:filled`, timestamp: o.filledAt ?? o.updatedAt, type: "ORDER_FILLED", summary: `Filled ${intent} on ${o.symbol}${qty}`, rationale: null }] : [];
  }
  const steps: FeedItem[] = [
    { ...base, id: `order:${o.id}:proposed`, timestamp: o.createdAt, type: "PROPOSAL_PROPOSED", summary: move ? `Proposed: ${moveWords(move, o.symbol)}` : `Proposed ${what}`, rationale: o.rationale },
  ];
  if (o.status === "REJECTED") {
    steps.push({ ...base, id: `order:${o.id}:rejected`, timestamp: answeredAt(o)!, type: "PROPOSAL_REJECTED", summary: move ? `Rejected the ${what}` : `Rejected ${intent} proposal on ${o.symbol}${qty}`, rationale: o.rejectionMessage ?? null });
  } else if (o.status === "EXPIRED") {
    steps.push({ ...base, id: `order:${o.id}:expired`, timestamp: answeredAt(o)!, type: "PROPOSAL_EXPIRED", summary: move ? `The ${what} expired without decision` : `${intent} proposal on ${o.symbol} expired without decision`, rationale: null });
  } else if (o.status === "WITHDRAWN") {
    // Taken down before you answered, with why in words, whoever took it down (the close pass, a stop-watching fire).
    steps.push({ ...base, id: `order:${o.id}:withdrawn`, timestamp: answeredAt(o)!, type: "PROPOSAL_WITHDRAWN", summary: o.withdrawnReason ? `Withdrawn: ${o.withdrawnReason}` : "Withdrawn", rationale: null });
  } else if (o.status !== "AWAITING_APPROVAL") {
    // PENDING / FILLED / CANCELLED after approval: the approve moment, with the real fill price when known.
    steps.push({ ...base, ...fill, id: `order:${o.id}:approved`, timestamp: answeredAt(o)!, type: "PROPOSAL_APPROVED", summary: move ? `Moved ${o.symbol} to ${move.toAnalyst} on your approval` : `Approved ${what}`, rationale: null });
  }
  return steps;
}

function proposalOrderId(fieldChanges: unknown): string | null {
  const fc = fieldChanges as { proposal?: { from?: { orderId?: unknown }; to?: { orderId?: unknown } } } | null;
  const oid = fc?.proposal?.to?.orderId ?? fc?.proposal?.from?.orderId;
  return typeof oid === "string" ? oid : null;
}

/** A saved line in the feed's shape. */
export function toFeedItem(u: StoredLine): FeedItem {
  return {
    id: u.id ?? `${u.type}:${u.timestamp.getTime()}`,
    timestamp: u.timestamp,
    type: u.type,
    summary: u.summary ?? "",
    rationale: u.rationale ?? null,
    fieldChanges: u.fieldChanges ?? {},
    priceAtTime: u.priceAtTime ?? null,
    positionAtTime: u.positionAtTime ?? null,
    triggerId: u.triggerId ?? null,
    triggerAction: u.triggerAction ?? null,
    triggerCondition: u.triggerCondition ?? null,
    signalIds: u.signalIds ?? [],
    runId: u.runId ?? null,
    runMode: u.runMode ?? u.run?.mode ?? null,
    runAnalyst: u.run?.agentConfig?.name ?? null,
    tradeId: u.tradeId ?? null,
    verdict: u.verdict ?? null,
    ...(u.decision ? { decision: u.decision, decisionRefused: u.decisionRefused ?? null } : {}),
    answersUpdateId: u.answersUpdateId ?? null,
    answersAt: u.answers?.timestamp ?? null,
    noteId: null,
  };
}

/**
 * The feed: the saved lines and the proposals' steps, newest first. A saved
 * PROPOSAL_* copy of an order the steps cover is dropped. A run's note on a
 * proposal it made (the note row stamped with the order as its `tradeId`,
 * lib/proposals/auto-writeup.ts) is one line with the proposal: the
 * "Proposed" step (a fill, for an order never proposed) carries the note,
 * the run and the trigger it answered. A note stamped with a card a later run
 * withdrew (its run started after the card was made) is one line with the
 * "Withdrawn" step instead, at the note's own time, so the line an agent reads
 * is the same review it was before the stamp.
 * A dropped Declined or Expired copy gives its step the price it recorded.
 * `limit` cuts the merged list; a caller that wants the newest N loads at
 * least N of each.
 */
export function activityFeed(args: { updates: StoredLine[]; orders: ProposalOrder[]; limit?: number }): FeedItem[] {
  const covered = new Map(args.orders.map((o) => [o.id, o]));
  const noteFor = new Map<string, FeedItem>();
  const withdrawalNote = new Map<string, FeedItem>();
  const priceFor = new Map<string, number>();
  const kept: FeedItem[] = [];
  for (const u of args.updates) {
    const item = toFeedItem(u);
    if (u.type.startsWith("PROPOSAL_")) {
      const oid = proposalOrderId(u.fieldChanges);
      if (oid != null && covered.has(oid)) {
        const key = `${oid}:${u.type}`;
        if ((u.type === "PROPOSAL_REJECTED" || u.type === "PROPOSAL_EXPIRED") && item.priceAtTime != null && !priceFor.has(key)) priceFor.set(key, item.priceAtTime);
        continue;
      }
    } else if ((u.type === "UPDATED" || u.type === "REVIEWED") && item.tradeId) {
      const order = covered.get(item.tradeId);
      // A note from a run that started after the card was made is the one that withdrew it.
      const started = u.run?.startedAt;
      const notes = order?.status === "WITHDRAWN" && started && started > order.createdAt ? withdrawalNote : noteFor;
      if (order && !notes.has(order.id)) {
        notes.set(order.id, item);
        continue;
      }
    }
    kept.push(item);
  }
  const steps = args.orders.flatMap(proposalSteps).map((s) => {
    const oid = proposalOrderId(s.fieldChanges) ?? "";
    const withdrawal = s.type === "PROPOSAL_WITHDRAWN" ? withdrawalNote.get(oid) : undefined;
    const note = withdrawal ?? (s.type === "PROPOSAL_PROPOSED" || s.type === "ORDER_FILLED" ? noteFor.get(oid) : undefined);
    if (note) {
      const { rationale, runId, runMode, runAnalyst, triggerId, triggerAction, triggerCondition, priceAtTime, verdict, answersUpdateId, answersAt } = note;
      return { ...s, ...(withdrawal ? { timestamp: note.timestamp } : {}), rationale, runId, runMode, runAnalyst, triggerId, triggerAction, triggerCondition, priceAtTime: s.priceAtTime ?? priceAtTime, verdict, answersUpdateId, answersAt, noteId: note.id, noteChanges: note.fieldChanges };
    }
    const price = priceFor.get(`${oid}:${s.type}`);
    return price != null ? { ...s, priceAtTime: price } : s;
  });
  const merged = [...kept, ...steps].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  return args.limit != null ? merged.slice(0, args.limit) : merged;
}

/**
 * Whether a line carries a paragraph someone wrote: an analyst's note, the
 * owner's note, or the owner's words on a proposal. A trigger fire's
 * rationale is the check's figures ("200-day $941.20; price $884.83"), not a
 * write-up, so a fire never counts.
 */
export function hasWrittenParagraph(item: Pick<FeedItem, "type" | "rationale" | "fieldChanges">): boolean {
  if (item.type === "TRIGGER_FIRED") return false;
  if (item.rationale?.trim()) return true;
  const msg = (item.fieldChanges as { proposal?: { to?: { userMessage?: unknown } } } | null | undefined)?.proposal?.to?.userMessage;
  return typeof msg === "string" && msg.trim().length > 0;
}

/**
 * The Overview's Agent insights: the newest 5 lines with a written paragraph
 * (the owner's choice, 2026-11-04: the view shows the helpful notes, not every
 * line). The agents' read is `activityRead` (lib/agent/stock-context.ts), untouched by this.
 */
export function notedItems<T extends FeedItem>(feed: T[]): T[] {
  return feed.filter(hasWrittenParagraph).slice(0, NOTED_ITEMS);
}

/** A line as the screen draws it: a review carries the lines folded into it (`foldLooks`). */
export type ScreenItem = FeedItem & { folded?: FeedItem[] };

/** How far apart a sale's fill and the line its fill wrote can be: the fill writes both together. */
const SAME_FILL_MS = 10 * 60_000;

/**
 * The changes of status a trade made, each with the trade's line that
 * already says it, on the screens (the owner, 2026-12-04: one line per
 * trade): a buy's fill opened the position, a sale's fill closed it. The
 * opened line carries the position as its `tradeId`, as the fill's step does;
 * the closed line carries none, so it goes with the sale's fill written at
 * the same moment. A line with no fill beside it (positions from before the
 * orders were kept) says it alone. The agents' read keeps every line.
 */
export function statusSaidByTrade(feed: FeedItem[]): Map<string, string> {
  const fills = feed.flatMap((i) => {
    const to = (i.fieldChanges as { proposal?: { to?: { status?: unknown; intent?: unknown } } } | null)?.proposal?.to;
    const filled = (i.type === "PROPOSAL_APPROVED" || i.type === "ORDER_FILLED") && to?.status === "FILLED";
    return filled && (to.intent === "OPEN" || to.intent === "CLOSE") ? [{ item: i, intent: to.intent }] : [];
  });
  const said = new Map<string, string>();
  for (const i of feed) {
    if (i.type !== "STATUS_CHANGED" && i.type !== "CLOSED") continue;
    const status = (i.fieldChanges as { status?: { from?: unknown; to?: unknown } } | null)?.status;
    if (status?.to === "HOLDING") {
      const buy = fills.find((f) => f.intent === "OPEN" && i.tradeId != null && f.item.tradeId === i.tradeId);
      if (buy) said.set(i.id, buy.item.id);
    } else if (status?.from === "HOLDING") {
      const gap = (f: (typeof fills)[number]) => Math.abs(f.item.timestamp.getTime() - i.timestamp.getTime());
      const sale = fills.filter((f) => f.intent === "CLOSE" && gap(f) <= SAME_FILL_MS).sort((a, b) => gap(a) - gap(b))[0];
      if (sale) said.set(i.id, sale.item.id);
    }
  }
  return said;
}

/** A line the screen folds into its run's look: a fire, or an edit saved with no paragraph of its own. */
function foldsIntoLook(i: FeedItem): boolean {
  return !i.verdict && !hasWrittenParagraph(i) && (i.type === "TRIGGER_FIRED" || i.type === "UPDATED" || i.type === "REVIEWED");
}

/**
 * One item per review, on the screen (the owner's design, 2026-12-03). A review
 * is the line a run ended its review with: its verdict and note, on a review or
 * on the proposal, fill or withdrawal that carries the note. The run's other
 * lines on the stock, its trigger's fire and its trigger edits, have no
 * paragraph of their own and go inside it, so the review reads as one item;
 * each run's newest look takes them. A fire that started no run (Flag for
 * Review) goes inside the next review that answered its trigger, unless the
 * trigger fired again first. A fire no review followed keeps its own line. A
 * change of status a trade made (the position opened, the position closed)
 * goes inside the trade's line (`statusSaidByTrade`), so a buy or a sale
 * reads as one item, with the triggers the change swapped. The agents' read
 * (lib/agent/stock-context.ts) is not folded.
 */
export function foldLooks(feed: FeedItem[]): ScreenItem[] {
  const isLook = (i: FeedItem) => i.verdict != null && i.type !== "TRIGGER_FIRED";
  const lookOf = new Map<string, string>();
  for (const i of feed) if (i.runId && isLook(i) && !lookOf.has(i.runId)) lookOf.set(i.runId, i.id);
  const trades = statusSaidByTrade(feed);
  const hostOf = (j: number): string | undefined => {
    const i = feed[j];
    const trade = trades.get(i.id);
    if (trade) return trade;
    if (!foldsIntoLook(i)) return undefined;
    const ofRun = i.runId ? lookOf.get(i.runId) : undefined;
    if (ofRun) return ofRun === i.id ? undefined : ofRun;
    if (i.type !== "TRIGGER_FIRED" || i.runId || !i.triggerId) return undefined;
    // Newest first: the lines above it are later. The nearest look on its trigger answered it; a later fire of it owns the next.
    for (let k = j - 1; k >= 0; k--) {
      const later = feed[k];
      if (later.triggerId !== i.triggerId) continue;
      if (later.type === "TRIGGER_FIRED") return undefined;
      if (isLook(later)) return later.id;
    }
    return undefined;
  };
  const inside = new Map<string, FeedItem[]>();
  const kept: FeedItem[] = [];
  feed.forEach((i, j) => {
    const look = hostOf(j);
    if (look) inside.set(look, [...(inside.get(look) ?? []), i]);
    else kept.push(i);
  });
  return kept.map((i) => (inside.has(i.id) ? { ...i, folded: inside.get(i.id) } : i));
}

/** The feed item as the sheet's JSON carries it (timestamps as ISO strings), with the lines folded into it. */
export function serializeFeedItem(item: ScreenItem): ReturnType<typeof serializeLine> & { folded?: ReturnType<typeof serializeLine>[] } {
  const { folded, ...line } = item;
  return folded ? { ...serializeLine(line), folded: folded.map(serializeLine) } : serializeLine(line);
}

function serializeLine(item: FeedItem) {
  return { ...item, timestamp: item.timestamp.toISOString(), fieldChanges: (item.fieldChanges ?? null) as Record<string, { from: unknown; to: unknown }> | null };
}
