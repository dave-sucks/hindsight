/**
 * account-activity.server.ts — loads the book's Activity, a page at a time:
 * the homepage's newest lines, and the Runs page's Activity tab back through
 * the book's whole history. Three kinds of line:
 *
 *  1. Each stock's Activity list, built by the same activityFeed() from its
 *     orders (every order carries its stock since 2026-08-18), the runs'
 *     notes stamped with those orders, and its lines that changed its
 *     status, cut by the one filter (account-activity.ts): every step of a
 *     proposal, with the note the stock's tab gives it (the proposing run's
 *     on Proposed, the withdrawing run's on Withdrawn).
 *     A stock's other lines (fires, reviews, notes on no order) never pass
 *     that filter, so they are not loaded. A stock is on this book when the
 *     run that wrote it was, or when it has an order on this book (a watch
 *     written on paper and bought live).
 *  2. The attempts that never became a proposal, classified by
 *     attemptOutcomes (lib/portfolio/attempt-outcomes.ts), and the other
 *     refusals still open. A refusal and a run that broke are not Activity
 *     lines, so a stock's list cannot carry them.
 *  3. When "Show reviews" is on, the reviews that ended with no trade and no
 *     change of watch status.
 *
 * The cursor is a time. Each source reads its newest rows at or before it,
 * and knows how far back it read everything; a page is every line newer than
 * the most recent of those (`activityPage`), so no line is skipped or shown twice.
 */
// The browser entry: its null markers are the same, and it loads where the server client cannot (jest).
import { Prisma } from "@/lib/generated/prisma/browser";
import type { AlpacaEnvironment } from "@/lib/actions/api-keys.actions";
import { prisma } from "@/lib/prisma";
import { inBook } from "@/lib/agent/account-stocks";
import { activityFeed, toFeedItem, type ProposalOrder, type StoredLine } from "@/lib/thesis/activity-feed";
import { FEED_LINE_SELECT, FEED_ORDER_SELECT } from "@/lib/thesis/activity-feed.server";
import {
  ACCOUNT_ITEMS, ACTIVITY_PAGE, accountActivityKind, accountActivityLine, activityPage, attemptActivityLine, inActivityFilter, reviewActivityLine, withProposalReason, withoutTradeStatus,
  type AccountActivityLine, type ActivityFilter, type ActivityPage, type ActivitySource,
} from "@/lib/thesis/account-activity";
import { attemptOutcomes, refusalReason, tradeOfTool, TRADE_TOOLS, type AttemptLine, type AttemptRefusal } from "@/lib/portfolio/attempt-outcomes";
import type { ReviewDecision } from "@/lib/agent/review-decision";
import { describeRefusalTool, NO_LONGER_OWED } from "@/lib/agent/refusals";

type Book = { accountId: string; environment: AlpacaEnvironment };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The order statuses that never traded: still waiting, or ended without a trade. Every proposal has a Proposed line, so only Trades leaves them out. */
const PROPOSAL_STATUSES = ["AWAITING_APPROVAL", "REJECTED", "EXPIRED", "WITHDRAWN"];

/** The homepage: the book's newest `limit` lines, with the attempts of the last 30 days. */
export async function loadAccountActivity(book: Book, limit = ACCOUNT_ITEMS): Promise<AccountActivityLine[]> {
  return (await loadActivityPage(book, { take: limit, attemptsSince: new Date(Date.now() - 30 * DAY) })).items.slice(0, limit);
}

/**
 * A page of the book's Activity: the lines at or before `before` (the newest, without one) that the filter shows.
 * `attemptsSince` leaves out the attempts older than it (the homepage's 30 days); the Runs page's tab reads them all.
 * `reviews` puts the reviews among all activity.
 */
export async function loadActivityPage(
  book: Book,
  opts: { before?: Date | null; filter?: ActivityFilter; take?: number; attemptsSince?: Date | null; reviews?: boolean } = {},
): Promise<ActivityPage> {
  const filter = opts.filter ?? "all";
  const since = opts.attemptsSince ?? null;
  let before = opts.before ?? null;
  let take = opts.take ?? ACTIVITY_PAGE;
  for (let tries = 0; ; tries += 1) {
    const page = await readPage(book, before, take, filter, since, opts.reviews ?? false);
    if (page.items.length > 0 || page.next == null || tries === 8) return page;
    // Nothing the filter shows in that stretch: read on. Every row a source read at one instant: read more of them.
    if (before && page.next === before.toISOString()) take *= 4;
    else before = new Date(page.next);
  }
}

async function readPage(book: Book, before: Date | null, take: number, filter: ActivityFilter, since: Date | null, reviews: boolean): Promise<ActivityPage> {
  const sources = await Promise.all([
    filter === "attempts" || filter === "reviews" ? null : loadStockLines(book, before, take, filter),
    filter === "all" || filter === "attempts"
      ? loadAttempts(book, before, take, since).catch((err) => {
          // The record of what did not happen: its absence must not break the page.
          console.warn("[activity] attempts failed to load:", err);
          return null;
        })
      : null,
    filter === "reviews" || (filter === "all" && reviews) ? loadReviews(book, before, take) : null,
  ]);
  return activityPage(sources.filter((s): s is ActivitySource => s != null), before, filter);
}

/** Source 1: each stock's Activity list, cut to trades and watch status. */
async function loadStockLines(book: Book, before: Date | null, take: number, filter: ActivityFilter): Promise<ActivitySource> {
  const onBook = { accountId: book.accountId, environment: book.environment };
  const wantOrders = filter !== "watch";
  const wantLines = filter === "all" || filter === "watch";
  const status = filter === "trades" ? { notIn: PROPOSAL_STATUSES } : undefined;
  // An order's steps are from when it was written to its last write. So the page reads every order written
  // before the cursor and last written after it, and the newest of the rest.
  const ordersWhere = { thesisId: { not: null }, position: onBook, ...(status ? { status } : {}) };
  const select = { ...FEED_ORDER_SELECT, thesisId: true };
  const [orders, inFlight, stocksTraded] = await Promise.all([
    wantOrders ? prisma.order.findMany({ where: { ...ordersWhere, ...(before ? { updatedAt: { lte: before } } : {}) }, orderBy: { updatedAt: "desc" }, take, select }) : [],
    wantOrders && before ? prisma.order.findMany({ where: { ...ordersWhere, createdAt: { lte: before }, updatedAt: { gt: before } }, select }) : [],
    wantLines ? prisma.order.findMany({ where: { thesisId: { not: null }, position: onBook }, distinct: ["thesisId"], select: { thesisId: true } }) : [],
  ]);
  const lines = wantLines
    ? await prisma.thesisUpdate.findMany({
        where: {
          thesis: { accountId: book.accountId },
          OR: [{ thesis: { researchRun: { environment: book.environment } } }, { thesisId: { in: stocksTraded.map((o) => o.thesisId!) } }],
          fieldChanges: { path: ["status"], not: Prisma.AnyNull },
          ...(before ? { timestamp: { lte: before } } : {}),
        },
        orderBy: { timestamp: "desc" },
        take,
        select: { id: true, thesisId: true, timestamp: true, type: true, summary: true, rationale: true, fieldChanges: true, priceAtTime: true, tradeId: true, runId: true, thesis: { select: { ticker: true } } },
      })
    : [];

  const ordersFloor = orders.length === take ? orders[take - 1].updatedAt : null;
  const read = new Set([...inFlight, ...orders].map((o) => o.id));
  // The fills behind a position opened or closed, on every filter and every page: the change goes with its
  // trade's line (withoutTradeStatus), and never shows alone because the page read that fill elsewhere.
  const traded = [...new Set(lines.filter((l) => movesPosition(l.fieldChanges)).map((l) => l.thesisId))];
  const [fills, late] = await Promise.all([
    traded.length > 0 ? prisma.order.findMany({ where: { thesisId: { in: traded }, position: onBook, status: "FILLED", intent: { in: ["OPEN", "CLOSE"] } }, select }) : [],
    // A Withdrawn step is at the withdrawing run's note, which can land just after the order's last write
    // (FEIM, Dec 11: 0.3 s): a card last written within the hour below the floor can still have its step above it.
    wantOrders && ordersFloor && filter !== "trades"
      ? prisma.order.findMany({ where: { ...ordersWhere, status: "WITHDRAWN", updatedAt: { gte: new Date(ordersFloor.getTime() - HOUR), lte: ordersFloor } }, select })
      : [],
  ]);
  const all = [...inFlight, ...orders, ...[...late, ...fills].filter((o) => !read.has(o.id) && read.add(o.id))];
  // The runs' notes on these orders, as the stock's tab reads them: activityFeed puts each on its step.
  const notes = all.length > 0
    ? await prisma.thesisUpdate.findMany({ where: { tradeId: { in: all.map((o) => o.id) }, type: { in: ["UPDATED", "REVIEWED"] } }, orderBy: { timestamp: "desc" }, select: FEED_LINE_SELECT })
    : [];

  const stocks = new Map<string, { ticker: string; updates: StoredLine[]; orders: ProposalOrder[] }>();
  const stock = (id: string, ticker: string) => stocks.get(id) ?? stocks.set(id, { ticker, updates: [], orders: [] }).get(id)!;
  const orderStock = new Map<string, { thesisId: string; symbol: string }>();
  for (const o of all) {
    stock(o.thesisId!, o.symbol).orders.push(o as unknown as ProposalOrder);
    orderStock.set(o.id, { thesisId: o.thesisId!, symbol: o.symbol });
  }
  const seen = new Set<string>();
  for (const l of lines) if (!seen.has(l.id) && seen.add(l.id)) stock(l.thesisId, l.thesis.ticker).updates.push(l);
  for (const n of notes) {
    const of = n.tradeId ? orderStock.get(n.tradeId) : undefined;
    if (of && !seen.has(n.id) && seen.add(n.id)) stock(of.thesisId, of.symbol).updates.push(n);
  }
  return {
    lines: withProposalReason([...stocks.entries()].flatMap(([thesisId, s]) => withoutTradeStatus(activityFeed(s)).flatMap((item) => accountActivityLine(item, s.ticker, thesisId) ?? []))),
    floor: latest(ordersFloor, lines.length === take ? lines[take - 1].timestamp : null),
  };
}

/**
 * Source 2: what attemptOutcomes reads (the book's trigger runs and the runs a
 * trade tool was refused in, the orders around them, those refusals, and the
 * notes those trigger runs wrote), and the refusals of any other tool still
 * open after 14 days at most.
 */
async function loadAttempts(book: Book, before: Date | null, take: number, since: Date | null): Promise<ActivitySource> {
  const analystIds = (await prisma.agentConfig.findMany({ where: { accountId: book.accountId }, select: { id: true } })).map((a) => a.id);
  const upTo = before ? { lte: before } : undefined;
  const from = since ? { gte: since } : undefined;
  const [triggerRuns, refusals, blocked] = await Promise.all([
    prisma.researchRun.findMany({
      where: { agentConfigId: { in: analystIds }, environment: book.environment, mode: "INTRADAY_TACTICAL", startedAt: { ...from, ...upTo } },
      // Most trigger runs end in a proposal, so a run is an attempt in a few: read twice as many.
      orderBy: { startedAt: "desc" },
      take: take * 2,
      select: RUN_SELECT,
    }),
    prisma.gateRejection.findMany({
      // A refusal lands inside its run, minutes after it starts: an hour past the cursor keeps a run that started before it whole.
      where: { tool: { in: TRADE_TOOLS }, analystId: { in: analystIds }, createdAt: { ...from, ...(before ? { lte: new Date(before.getTime() + HOUR) } : {}) } },
      orderBy: { createdAt: "desc" },
      take,
      select: REFUSAL_SELECT,
    }),
    // Every other refusal still open (a thesis edit, a thesis save, the Writer's research). A refusal the analyst
    // answered (the same tool landed on the stock) is the app working; a gate that refuses a field writes no row now.
    prisma.gateRejection.findMany({
      where: {
        // complete_run: the morning run's finish tool, gone (expert review 5.3-5); its old rows aren't a stock's.
        tool: { notIn: [...TRADE_TOOLS, "complete_run"] },
        analystId: { in: analystIds },
        resolvedAt: null,
        createdAt: { gte: new Date(Date.now() - 14 * DAY), ...upTo },
        OR: [{ gateCode: null }, { gateCode: { notIn: [...NO_LONGER_OWED] } }],
      },
      orderBy: { createdAt: "desc" },
      take,
      select: { id: true, tool: true, ticker: true, summary: true, detail: true, createdAt: true },
    }),
  ]);
  const triggerRunIds = new Set(triggerRuns.map((r) => r.id));
  const refusedRunIds = Array.from(new Set(refusals.flatMap((r) => (r.runId && !triggerRunIds.has(r.runId) ? [r.runId] : []))));
  const refusedRuns = refusedRunIds.length > 0 ? await prisma.researchRun.findMany({ where: { id: { in: refusedRunIds }, environment: book.environment }, select: RUN_SELECT }) : [];
  const attempts = await attemptsOf(book, [...triggerRuns, ...refusedRuns], refusals, before);
  // Each attempt opens its stock's sheet: the book's newest thesis on the ticker.
  const tickers = [...new Set([...attempts.map((a) => a.ticker), ...blocked.flatMap((b) => (b.ticker ? [b.ticker] : []))])];
  const theses = tickers.length > 0 ? await prisma.thesis.findMany({ where: { accountId: book.accountId, ticker: { in: tickers }, ...inBook(book.environment) }, orderBy: { createdAt: "desc" }, select: { id: true, ticker: true, status: true } }) : [];
  const thesisOf = new Map<string, string>();
  const ended = new Set<string>();
  for (const t of theses) {
    if (thesisOf.has(t.ticker)) continue;
    thesisOf.set(t.ticker, t.id);
    if (ENDED.has(t.status)) ended.add(t.ticker);
  }
  return {
    lines: [
      ...attempts.map((a) => attemptActivityLine({ ...a, thesisId: thesisOf.get(a.ticker) ?? null })),
      // A refusal on a stock since closed or passed can't be answered there any more: it is owed no more.
      ...blocked.flatMap((b) =>
        b.ticker && !ended.has(b.ticker)
          ? [attemptActivityLine({ id: `blocked-${b.id}`, kind: "BLOCKED", ticker: b.ticker, label: `${describeRefusalTool(b.tool)} blocked`, reason: refusalReason(b), at: b.createdAt, runId: null, action: tradeOfTool(b.tool), thesisId: thesisOf.get(b.ticker) ?? null })]
          : [],
      ),
    ],
    floor: latest(
      triggerRuns.length === take * 2 ? triggerRuns[take * 2 - 1].startedAt : null,
      refusals.length === take ? refusals[take - 1].createdAt : null,
      blocked.length === take ? blocked[take - 1].createdAt : null,
    ),
  };
}

/** What these runs' attempts came to (`attemptOutcomes`): the runs, their refusals, the orders around them and the lines they wrote. */
async function attemptsOf(book: Book, runs: RunRow[], refusals: AttemptRefusal[], before: Date | null): Promise<AttemptLine[]> {
  // Every order still live once the first of these runs began: a proposal written days before a run can still have been waiting in it.
  const earliest = Math.min(Date.now(), ...runs.map((r) => r.startedAt.getTime()), ...refusals.map((r) => r.createdAt.getTime() - HOUR));
  const [orders, lines] = await Promise.all([
    prisma.order.findMany({
      where: { position: { accountId: book.accountId, environment: book.environment }, OR: [{ updatedAt: { gte: new Date(earliest - HOUR) } }, { status: "AWAITING_APPROVAL" }], ...(before ? { createdAt: { lte: new Date(before.getTime() + HOUR) } } : {}) },
      select: { symbol: true, intent: true, status: true, createdAt: true, updatedAt: true },
    }),
    prisma.thesisUpdate.findMany({
      where: { runId: { in: runs.map((r) => r.id) }, run: { mode: "INTRADAY_TACTICAL" } },
      select: { runId: true, type: true, triggerId: true, triggerCondition: true, rationale: true, timestamp: true, fieldChanges: true, thesis: { select: { ticker: true } } },
    }),
  ]);

  const notes = lines.filter((l) => l.type !== "TRIGGER_FIRED");
  return attemptOutcomes({
    runs: runs.map((r) => {
      const p = (r.parameters ?? {}) as Record<string, unknown>;
      return {
        id: r.id, mode: r.mode, status: r.status, startedAt: r.startedAt, completedAt: r.completedAt, analystId: r.agentConfigId,
        ticker: typeof p.ticker === "string" ? p.ticker : null,
        action: typeof p.action === "string" ? p.action : null,
        triggerCondition: lines.find((l) => l.type === "TRIGGER_FIRED" && l.runId === r.id && l.triggerId === p.triggerId)?.triggerCondition,
        error: typeof p.error === "string" ? p.error : null,
      };
    }),
    orders: orders.map((o) => ({ ...o, intent: String(o.intent), status: String(o.status) })),
    refusals,
    notes: notes.filter((n) => n.runId != null).map((n) => ({ runId: n.runId!, ticker: n.thesis.ticker, rationale: n.rationale, timestamp: n.timestamp, changedStatus: changesWatch(n) })),
  });
}

/**
 * Source 3: each run's review of a stock, its newest line with a verdict, when it ended with no trade and no change of
 * watch status. A review whose trade is a line of its own (a proposal's note, an attempt) is that line, not this one.
 */
async function loadReviews(book: Book, before: Date | null, take: number): Promise<ActivitySource> {
  const reviews = await prisma.thesisUpdate.findMany({
    where: { verdict: { not: null }, type: { not: "TRIGGER_FIRED" }, thesis: { accountId: book.accountId }, run: { environment: book.environment, status: { not: "RUNNING" } }, ...(before ? { timestamp: { lte: before } } : {}) },
    orderBy: { timestamp: "desc" },
    take,
    select: { ...FEED_LINE_SELECT, thesisId: true, thesis: { select: { ticker: true } } },
  });
  const runIds = [...new Set(reviews.flatMap((r) => (r.runId ? [r.runId] : [])))];
  if (runIds.length === 0) return { lines: [], floor: null };
  const [lines, runs, refusals] = await Promise.all([
    prisma.thesisUpdate.findMany({ where: { runId: { in: runIds }, thesisId: { in: [...new Set(reviews.map((r) => r.thesisId))] } }, orderBy: { timestamp: "desc" }, select: { ...FEED_LINE_SELECT, thesisId: true } }),
    prisma.researchRun.findMany({ where: { id: { in: runIds } }, select: RUN_SELECT }),
    prisma.gateRejection.findMany({ where: { tool: { in: TRADE_TOOLS }, runId: { in: runIds } }, select: REFUSAL_SELECT }),
  ]);
  const attempted = new Set((await attemptsOf(book, runs, refusals, before)).map((a) => `${a.runId}|${a.ticker}`));
  return {
    lines: reviews.flatMap((r) => {
      const ofRun = lines.filter((l) => l.runId === r.runId && l.thesisId === r.thesisId);
      const fires = ofRun.filter((l) => l.type === "TRIGGER_FIRED");
      const written = ofRun.filter((l) => l.type !== "TRIGGER_FIRED");
      const newest = written.find((l) => l.verdict != null)?.id === r.id;
      const acted = written.some((l) => l.tradeId != null || changesWatch(l)) || (r.decision != null && !STAYED.has(r.decision));
      if (!newest || acted || attempted.has(`${r.runId}|${r.thesis.ticker}`)) return [];
      return [reviewActivityLine(toFeedItem(r), fires.map(toFeedItem), r.thesis.ticker, r.thesisId)];
    }),
    floor: reviews.length === take ? reviews[take - 1].timestamp : null,
  };
}

/** The decisions that leave the book and the watchlist as they were. */
const STAYED: ReadonlySet<string> = new Set<ReviewDecision>(["HOLD", "KEEP_WATCHING"]);

/** The run's line changed the stock's watch status: a line of its own on the homepage, under Watch status. */
function changesWatch(n: { type: string; fieldChanges: unknown }): boolean {
  const kind = accountActivityKind(n);
  return kind != null && inActivityFilter(kind, "watch");
}

/** The line opened or closed a position. */
function movesPosition(fieldChanges: unknown): boolean {
  const status = (fieldChanges as { status?: { from?: unknown; to?: unknown } } | null)?.status;
  return status?.to === "HOLDING" || status?.from === "HOLDING";
}

/** A stock that is closed or passed: it takes no notes or edits (`terminal_status`). */
const ENDED: ReadonlySet<string> = new Set(["RETIRED", "PASSED"]);

const RUN_SELECT = { id: true, mode: true, status: true, startedAt: true, completedAt: true, agentConfigId: true, parameters: true } as const;
type RunRow = Prisma.ResearchRunGetPayload<{ select: typeof RUN_SELECT }>;
const REFUSAL_SELECT = { runId: true, tool: true, ticker: true, summary: true, detail: true, createdAt: true } as const;

/** The most recent of the times a source read everything back to; null when it read everything there is. */
function latest(...times: Array<Date | null>): Date | null {
  const known = times.filter((t): t is Date => t != null);
  return known.length > 0 ? new Date(Math.max(...known.map((t) => t.getTime()))) : null;
}
