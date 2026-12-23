/**
 * The Performance page's Decisions tab: every decision made on a stock (Buy,
 * Add, Trim, Sell, Hold, Keep watching, Pass, Stop watching), who made it, and
 * what the stock did 21 and 42 trading days after against the S&P, graded the
 * way a discovery pick is (`gradePick`, lib/discovery/pick-grades.ts). Nothing
 * is stored for it: a trade is its order, a pass or a stop the change of
 * status, a hold or a watch the review's own Activity line. Read-only; nothing
 * here reaches an agent.
 *
 * A review saves its decision since 2026-12-22. An older one is read by the
 * same rule (`decisionOf`, lib/agent/review-decision.ts) from what its run did:
 * the position its line saved, the orders it made, the changes it wrote.
 *
 * A stock counts once a day for each analyst, and the same decision on the
 * next day it was looked at is the same decision, counted from its first day.
 */
import { prisma } from "@/lib/prisma";
import { DECISION_OF_INTENT, decisionOf, endedBy, type ReviewDecision } from "@/lib/agent/review-decision";
import { gradePick, type DayBar, type PickGrade } from "@/lib/discovery/pick-grades";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { DECISION_DAYS, DECISION_WORDS, type DecisionDays } from "@/lib/performance/decision-terms";
import { ASKED_BY, OTHER_SOURCE, type Bars } from "@/lib/performance/theses";
import { TRADE_TOOLS, refusalReason, tradeOfTool } from "@/lib/portfolio/attempt-outcomes";
import { TRADE_WITHDRAWN_EVENT } from "@/lib/proposals/run-orders";
import { wasProposed } from "@/lib/proposals/staged";
import { answeredAt } from "@/lib/thesis/activity-feed";
import { MANUAL_RATIONALE } from "@/lib/trading/manual-order-rules";

// ── What the queries return ──────────────────────────────────────────────

/** An Activity line: a review, or a change of status. */
export interface LineRow {
  id: string; thesisId: string; ticker: string; at: Date;
  type: string;
  runId: string | null; mode: string | null; runStarted: Date | null; runEnded: Date | null;
  /** The run's analyst, else the thesis's. */
  analystId: string | null;
  /** A position was held when it was written. */
  held: boolean;
  decision: string | null;
  statusTo: string | null; retiredReason: string | null;
  triggerId: string | null;
}
export interface OrderRow {
  id: string; thesisId: string | null; symbol: string; intent: string; status: string; createdAt: Date;
  /** When it stopped waiting; null while it waits. */
  answeredAt: Date | null;
  proposed: boolean; byOwner: boolean; analystId: string | null;
  /** An Auto sale: the trigger's own, no agent deciding (`closeSource`). */
  byRule: boolean;
  /** The run that made it, where one is saved: on the order, its trade decision, or the run's own event. */
  runId: string | null;
}
export interface DecisionsRaw {
  analysts: Array<{ id: string; name: string }>;
  lines: LineRow[];
  orders: OrderRow[];
  /** The kind of each run an order names. */
  modes: ReadonlyMap<string, string>;
  /** The runs that took each order back. */
  withdrawnBy: ReadonlyMap<string, ReadonlySet<string>>;
  refusals: Array<{ runId: string; ticker: string; tool: string; reason: string }>;
}

// ── The row ──────────────────────────────────────────────────────────────

export interface DecisionFact {
  id: string; thesisId: string | null; ticker: string; analystId: string | null; analyst: string;
  /** The day (ET) it was first made, and the last day it was repeated. */
  date: string; last: string;
  /** How many days it was made on, one after another. */
  days: number;
  decision: string;
  /** Who made it first. */
  by: string;
  grade: PickGrade<DecisionDays>;
}

export const BY_YOU = "You";
export const BY_RULE = "The trigger itself";
export const BY_UNKNOWN = "Not saved";
const byMode = (mode: string | null | undefined): string => (mode === "THESIS_WRITER" ? "Writer" : mode ? ASKED_BY[mode] ?? OTHER_SOURCE : BY_UNKNOWN);

/** The runs whose every stock is a review. */
const REVIEWS = new Set(["MORNING_PLAN", "INTRADAY_TACTICAL"]);
/** Doing nothing: any other decision the same day stands over it. */
const STAYED: ReadonlySet<ReviewDecision> = new Set(["HOLD", "KEEP_WATCHING"]);

interface Made { id: string; thesisId: string | null; ticker: string; analystId: string | null; at: Date; decision: ReviewDecision; by: string }

const stockRun = (runId: string, thesisId: string) => `${runId}|${thesisId}`;
function groupedBy<T>(rows: readonly T[], keyOf: (row: T) => string | null): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const k = keyOf(row);
    if (k == null) continue;
    const list = out.get(k);
    if (list) list.push(row); else out.set(k, [row]);
  }
  return out;
}

/** The run that made an order: the one saved, else the review of the stock that was open when it was made. */
function runOfOrder(o: OrderRow, linesOf: ReadonlyMap<string, LineRow[]>): string | null {
  // An Auto sale has no run behind it: one that found it waiting later names it too.
  if (o.byRule) return null;
  if (o.runId || !o.thesisId) return o.runId;
  const open = (linesOf.get(o.thesisId) ?? []).filter((l) => l.mode && REVIEWS.has(l.mode) && l.runStarted && l.runEnded && l.runStarted <= o.createdAt && l.runEnded >= o.createdAt);
  return open.sort((a, b) => +(b.runStarted as Date) - +(a.runStarted as Date))[0]?.runId ?? null;
}

/** Every decision made, repeats and all. */
function allMade(raw: DecisionsRaw): Made[] {
  const linesOf = groupedBy(raw.lines, (l) => l.thesisId);
  const modeOf = new Map([...raw.modes, ...raw.lines.flatMap((l) => (l.runId && l.mode ? [[l.runId, l.mode] as const] : []))]);
  const made: Made[] = [];

  const byRun = new Map<string, OrderRow[]>();
  for (const o of raw.orders) {
    // An order the broker refused before it was a proposal, or one its own run took back, decided nothing.
    if (!o.proposed && ["REJECTED", "CANCELLED"].includes(o.status)) continue;
    const runId = o.byOwner ? null : runOfOrder(o, linesOf);
    if (runId && raw.withdrawnBy.get(o.id)?.has(runId)) continue;
    if (runId && o.thesisId) byRun.set(stockRun(runId, o.thesisId), [...(byRun.get(stockRun(runId, o.thesisId)) ?? []), o]);
    made.push({
      id: o.id, thesisId: o.thesisId, ticker: o.symbol, analystId: o.analystId, at: o.createdAt, decision: DECISION_OF_INTENT[o.intent],
      by: o.byOwner ? BY_YOU : runId ? byMode(modeOf.get(runId)) : o.byRule ? BY_RULE : BY_UNKNOWN,
    });
  }

  const endOf = (l: LineRow) => endedBy({ status: { to: l.statusTo }, retiredReason: { to: l.retiredReason } });
  for (const l of raw.lines) {
    const ended = endOf(l);
    const by = l.mode === "MANUAL" || (!l.runId && !l.triggerId) ? BY_YOU : l.runId ? byMode(l.mode) : BY_RULE;
    if (ended) made.push({ ...l, decision: ended, by });
    else if (l.decision && l.decision in DECISION_WORDS) made.push({ ...l, decision: l.decision as ReviewDecision, by });
  }

  // The reviews from before the decision was saved: one per run and stock, from its newest line.
  const ordersOf = groupedBy(raw.orders, (o) => o.thesisId);
  const reviews = groupedBy(raw.lines, (l) => (l.runId && l.mode && REVIEWS.has(l.mode) && (l.type === "REVIEWED" || l.type === "UPDATED") ? stockRun(l.runId, l.thesisId) : null));
  const settled = new Set(raw.lines.flatMap((l) => (l.runId && (l.decision || endOf(l)) ? [stockRun(l.runId, l.thesisId)] : [])));
  for (const [key, lines] of reviews) {
    // Its trade, pass or stop is counted above.
    if (settled.has(key) || byRun.has(key)) continue;
    const l = lines.reduce((a, b) => (b.at > a.at ? b : a));
    const status = (linesOf.get(l.thesisId) ?? []).filter((x) => x.statusTo && x.at <= l.at).reduce<LineRow | null>((a, b) => (!a || b.at >= a.at ? b : a), null)?.statusTo;
    const refused = raw.refusals.find((r) => r.runId === l.runId && r.ticker === l.ticker);
    const trade = refused ? (tradeOfTool(refused.tool) as ReviewDecision | null) : null;
    const out = decisionOf({
      status: l.held ? "HOLDING" : status ?? "WATCHING", ended: null, traded: null,
      refused: refused && trade ? { decision: trade, reason: refused.reason } : null,
      waiting: (ordersOf.get(l.thesisId) ?? []).some((o) => o.proposed && o.createdAt < l.at && (!o.answeredAt || o.answeredAt > l.at)),
    });
    if (out) made.push({ ...l, decision: out.decision, by: byMode(l.mode) });
  }
  return made.map((m) => ({ ...m, ticker: m.ticker.toUpperCase() }));
}

/** One decision a day: the last trade, pass or stop, else the last hold or watch; made when that decision was first made that day. */
function ofTheDay(day: readonly Made[]): Made {
  const inOrder = [...day].sort((a, b) => +a.at - +b.at);
  const acted = inOrder.filter((m) => !STAYED.has(m.decision));
  const stands = (acted.length ? acted : inOrder).at(-1) as Made;
  return inOrder.find((m) => m.decision === stands.decision) as Made;
}

export function buildDecisions(raw: DecisionsRaw, bars: Bars): DecisionFact[] {
  const name = new Map(raw.analysts.map((a) => [a.id, a.name]));
  const out: DecisionFact[] = [];
  for (const rows of groupedBy(allMade(raw), (m) => `${m.analystId ?? ""}|${m.ticker}`).values()) {
    const days = [...groupedBy(rows, (m) => etDateOf(m.at))].sort((a, b) => a[0].localeCompare(b[0]));
    const mine: DecisionFact[] = [];
    for (const [date, made] of days) {
      const m = ofTheDay(made);
      const decision = DECISION_WORDS[m.decision];
      const last = mine.at(-1);
      if (last?.decision === decision) {
        last.last = date;
        last.days++;
        continue;
      }
      mine.push({
        id: m.id, thesisId: m.thesisId, ticker: m.ticker, analystId: m.analystId, analyst: name.get(m.analystId ?? "") ?? "No analyst",
        date, last: date, days: 1, decision, by: m.by, grade: gradePick(m.at, bars.byTicker.get(m.ticker) ?? [], bars.spy, DECISION_DAYS),
      });
    }
    out.push(...mine);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.ticker.localeCompare(b.ticker));
}

// ── The load ─────────────────────────────────────────────────────────────

/** The lines that are a review, or change a stock's status, on the account's book in one environment. */
const loadLines = (accountId: string, environment: string) => prisma.$queryRawUnsafe<LineRow[]>(
  `SELECT u."id", u."thesisId", t."ticker", u."timestamp" AS "at", u."type", u."runId", r."mode"::text AS "mode", r."startedAt" AS "runStarted", r."completedAt" AS "runEnded",
          COALESCE(r."agentConfigId", w."agentConfigId") AS "analystId", (u."positionAtTime"->>'qty') IS NOT NULL AS "held", u."decision",
          u."fieldChanges"#>>'{status,to}' AS "statusTo", u."fieldChanges"#>>'{retiredReason,to}' AS "retiredReason", u."triggerId"
     FROM "ThesisUpdate" u
     JOIN "Thesis" t ON t."id" = u."thesisId"
     JOIN "ResearchRun" w ON w."id" = t."researchRunId"
     LEFT JOIN "ResearchRun" r ON r."id" = u."runId"
    WHERE t."accountId" = $1 AND COALESCE(r."environment", w."environment") = $2
      AND (u."type" IN ('REVIEWED', 'UPDATED') OR u."decision" IS NOT NULL OR u."fieldChanges"#>>'{status,to}' IS NOT NULL)`,
  accountId, environment,
);

/** Every decision on the book the app is set to; the date range is counted back from `asOf` in the browser. */
export async function loadDecisions(opts: { accountId: string; environment: string; now?: Date }) {
  const { accountId, environment } = opts;
  const [analysts, lines, orders, events, refusals] = await Promise.all([
    prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true } }),
    loadLines(accountId, environment),
    prisma.order.findMany({
      where: { environment, position: { accountId }, intent: { in: Object.keys(DECISION_OF_INTENT) } },
      select: {
        id: true, thesisId: true, symbol: true, intent: true, status: true, createdAt: true, updatedAt: true, alpacaConfirmedAt: true, proposedAt: true, expiresAt: true,
        triggerIds: true, rationale: true, closeSource: true, runId: true, position: { select: { analystId: true } }, decision: { select: { runId: true } },
      },
    }),
    prisma.runEvent.findMany({
      where: { run: { accountId, environment }, type: { in: ["position_close_proposed", "position_modify_proposed", TRADE_WITHDRAWN_EVENT] } },
      select: { runId: true, type: true, payload: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.gateRejection.findMany({ where: { resolvedAt: null, tool: { in: TRADE_TOOLS } }, orderBy: { createdAt: "desc" }, select: { runId: true, ticker: true, tool: true, summary: true, detail: true } }),
  ]);

  const proposedIn = new Map<string, string>();
  const withdrawnBy = new Map<string, Set<string>>();
  for (const e of events) {
    const p = (e.payload ?? {}) as { orderId?: unknown; orderIds?: unknown };
    if (e.type === TRADE_WITHDRAWN_EVENT) {
      for (const id of Array.isArray(p.orderIds) ? p.orderIds : []) if (typeof id === "string") withdrawnBy.set(id, (withdrawnBy.get(id) ?? new Set()).add(e.runId));
    } else if (typeof p.orderId === "string" && !proposedIn.has(p.orderId)) proposedIn.set(p.orderId, e.runId);
  }
  const rows: OrderRow[] = orders.map((o) => ({
    id: o.id, thesisId: o.thesisId, symbol: o.symbol, intent: o.intent as string, status: o.status, createdAt: o.createdAt, answeredAt: answeredAt(o),
    proposed: wasProposed(o), byOwner: o.rationale === MANUAL_RATIONALE, byRule: o.closeSource === "price_monitor", analystId: o.position.analystId,
    runId: o.runId ?? o.decision?.runId ?? proposedIn.get(o.id) ?? null,
  }));
  const named = [...new Set(rows.flatMap((o) => (o.runId ? [o.runId] : [])))];
  const modes = new Map((await prisma.researchRun.findMany({ where: { id: { in: named } }, select: { id: true, mode: true } })).map((r) => [r.id, String(r.mode)]));

  const raw: DecisionsRaw = {
    analysts, lines, orders: rows, modes, withdrawnBy,
    refusals: refusals.flatMap((r) => (r.runId && r.ticker ? [{ runId: r.runId, ticker: r.ticker.toUpperCase(), tool: r.tool, reason: refusalReason(r) }] : [])),
  };
  // The page is whole without the grades: with no bars, every result reads "—".
  const at = [...lines.map((l) => l.at), ...rows.map((o) => o.createdAt)];
  const from = at.length ? etDateOf(at.reduce((a, b) => (b < a ? b : a))) : etDateOf(opts.now ?? new Date());
  const byTicker = await loadDailyBars([...lines.map((l) => l.ticker), ...rows.map((o) => o.symbol), BENCHMARK].map((t) => t.toUpperCase()), from).catch((err) => {
    console.error("[performance] stored bars failed:", err);
    return new Map<string, DayBar[]>();
  });
  const bars: Bars = { byTicker, spy: byTicker.get(BENCHMARK) ?? [] };
  return { environment, asOf: etDateOf(opts.now ?? new Date()), decisions: buildDecisions(raw, bars) };
}
export type Decisions = Awaited<ReturnType<typeof loadDecisions>>;
