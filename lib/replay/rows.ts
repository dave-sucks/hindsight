/**
 * rows.ts — production-shaped rows for the replay harness (DAV-311).
 *
 * Every builder returns a row the tools can actually read: the columns they
 * select, with the relations they join nested inline (the prisma double does
 * not join — see prisma-double.ts). Override anything; the defaults exist so
 * a test names only the three or four fields its case is about.
 *
 * Defaults are a healthy, boring row. If a test passes without overriding
 * anything, it is testing the boring case — which is usually a sign the case
 * has not been written yet.
 */

import type { Row } from "@/lib/replay/prisma-double";
import { sentenceOf } from "@/lib/agent/triggers/condition/describe";
import type { Trigger } from "@/lib/agent/triggers/types";

export const REPLAY_USER_ID = "user_replay";
export const REPLAY_ACCOUNT_ID = "account_replay";
export const REPLAY_ANALYST_ID = "analyst_replay";
export const REPLAY_RUN_ID = "run_replay";

/** Days before `now`, as a Date — keeps fixtures off the wall clock. */
export const daysAgo = (n: number, now = new Date()) =>
  new Date(now.getTime() - n * 86_400_000);

export interface ThesisRowOverrides extends Row {
  id?: string;
  ticker?: string;
  status?: string;
  direction?: string | null;
  analystId?: string;
}

/**
 * A Thesis as `update_thesis` / `get_stocks` select it, with `researchRun`
 * nested so an analyst-scoped `where` and a `select: { researchRun: … }`
 * both resolve.
 */
export function thesisRow(over: ThesisRowOverrides = {}): Row {
  const analystId = (over.analystId as string) ?? REPLAY_ANALYST_ID;
  const { analystId: _drop, ...rest } = over;
  void _drop;
  // A row read before the thesis fields (2026-11-24): its KPIs are its assumptions and what would prove it wrong, as the migration copied them.
  const old = [...((over.keyAssumptions as string[] | undefined) ?? []), ...((over.invalidationConds as string[] | undefined) ?? [])];
  if (over.kpis === undefined && old.length) rest.kpis = old;
  return {
    id: "thesis_replay",
    userId: REPLAY_USER_ID,
    accountId: REPLAY_ACCOUNT_ID,
    ticker: "AAA",
    status: "WATCHING",
    direction: "LONG",
    setupId: "BASE_BREAKOUT",
    coreBelief: "A falsifiable one-sentence claim.",
    kpis: ["kpi one: on track at 10%+, broken under 5%, read at each report", "kpi two: on track at 20%+, broken under 15%, read at each report"],
    bullCase: { bullets: [{ text: "bull" }], citations: [] },
    bearCase: { bullets: [{ text: "bear" }], citations: [] },
    triggers: [],
    triggerState: {},
    // A thesis with a view has been rated (a row with none says so itself: outlook: null).
    outlook: "BULLISH",
    outlookReason: "rated",
    conviction: "MEDIUM",
    convictionRationale: "reasonable",
    catalystDate: null,
    retiredReason: null,
    closedAt: null,
    closeReason: null,
    invalidatedAt: null,
    invalidReason: null,
    parentThesisId: null,
    promotedAt: null,
    paperTenureDays: null,
    paperRealizedPnl: null,
    paperReviewCount: null,
    sourceKind: "WEB_SEARCH",
    sourceSignalIds: [],
    lastReviewedAt: null,
    researchUpdatedAt: daysAgo(3),
    createdAt: daysAgo(30),
    updatedAt: daysAgo(1),
    // Joined inline: the double projects relations off the row.
    researchRun: { agentConfigId: analystId, agentConfig: { name: "Replay Analyst", setupIds: [], tradingEnvironment: "PAPER" } },
    /**
     * The audit log, inline. Without it `project` returns null for a
     * `select: { updates: {...} }` and `complete_run`'s preflight throws on
     * `t.updates[0]` — which it did in every complete_run replay test, each
     * one passing anyway because that tool catches its own crash. Seeding
     * the `thesisUpdate` store does NOT populate this: the double joins
     * nothing, rows carry their relations (see the module header).
     */
    updates: [],
    ...rest,
  };
}

export function positionRow(over: Row = {}): Row {
  return {
    id: "position_replay",
    userId: REPLAY_USER_ID,
    accountId: REPLAY_ACCOUNT_ID,
    analystId: REPLAY_ANALYST_ID,
    symbol: "AAA",
    direction: "LONG",
    status: "OPEN",
    quantity: 100,
    initialQty: 100,
    avgCost: 100,
    peakPrice: null,
    environment: "PAPER",
    openedAt: daysAgo(10),
    closedAt: null,
    closePrice: null,
    realizedPnl: null,
    outcome: null,
    closeReason: null,
    closeSource: null,
    agentEvaluation: null,
    orders: [],
    events: [],
    ...over,
  };
}

/**
 * A position's opening order, naming its thesis: the one link from a position to its thesis
 * (lib/trading/position-thesis.ts). Seed it beside a position that a test reads through its thesis.
 */
export function openingOrderRow(position: Row, thesisId: string, over: Row = {}): Row {
  return {
    id: `order_${position.id}`,
    positionId: position.id,
    thesisId,
    userId: position.userId,
    symbol: position.symbol,
    side: position.direction === "SHORT" ? "SELL" : "BUY",
    intent: "OPEN",
    status: "FILLED",
    quantity: position.initialQty ?? position.quantity,
    filledPrice: position.avgCost,
    filledAt: position.openedAt,
    createdAt: position.openedAt,
    environment: position.environment,
    triggerIds: [],
    ...over,
  };
}

export function thesisUpdateRow(over: Row = {}): Row {
  return {
    id: "thesis_update_replay",
    thesisId: "thesis_replay",
    type: "UPDATED",
    summary: "Updated AAA thesis",
    rationale: null,
    fieldChanges: {},
    priceAtTime: null,
    triggerId: null,
    runId: REPLAY_RUN_ID,
    tradeId: null,
    signalIds: [],
    timestamp: daysAgo(1),
    ...over,
  };
}

export function agentConfigRow(over: Row = {}): Row {
  return {
    id: REPLAY_ANALYST_ID,
    accountId: REPLAY_ACCOUNT_ID,
    userId: REPLAY_USER_ID,
    name: "Replay Analyst",
    enabled: true,
    tradingEnvironment: "PAPER",
    tradeSize: 14000,
    // Twice the trade size, written out: 0 no longer stands for a multiple (g-sizing-ways).
    maxPositionTotal: 28000,
    maxOpenPositions: 6,
    setupIds: [],
    triggers: [],
    watchlist: [],
    exclusionList: [],
    ...over,
  };
}

export function accountRow(over: Row = {}): Row {
  return {
    id: REPLAY_ACCOUNT_ID,
    name: "Replay Account",
    triggers: [],
    setupOverrides: null,
    playbooks: {},
    playbooksSeededAt: null,
    ...over,
  };
}

/**
 * A watch as the row stores it: a buy, an upside review and a Stop watching
 * line at these prices. A buy names its own sale (place_trade's
 * sell_if_below); these are the stock's own lines.
 */
export function planTriggers(p: { entry: number; target: number; stop: number; direction?: "LONG" | "SHORT" }): Row[] {
  const long = p.direction !== "SHORT";
  return [
    { id: "plan_buy", action: "ENTER", source: "AGENT", predicate: { watch: "price", is: long ? "above" : "below", value: p.entry }, rationale: "The buy." },
    { id: "plan_target", action: "REVIEW", source: "AGENT", predicate: { watch: "price", is: long ? "above" : "below", value: p.target }, rationale: "The target." },
    // A watch's floor is its Stop watching line, on the close (2026-11-16): it ends the watch and never sells.
    { id: "plan_floor", action: "STOP_WATCHING", source: "AGENT", predicate: { watch: "price", is: long ? "below" : "above", value: p.stop, settings: { close: true } }, rationale: "The floor." },
  ];
}

/** A holding's floor as its own trigger: "Sell if below $X" (expert review 4.1: the floor is read from the triggers, never Position.stopLoss). */
export function heldFloor(stop: number, direction: "LONG" | "SHORT" = "LONG"): Row {
  return { id: "held_floor", action: "EXIT", source: "AGENT", predicate: { watch: "price", is: direction === "SHORT" ? "above" : "below", value: stop }, rationale: "The floor." };
}

/** A stored thesis row's triggers, each as its sentence: what every reader shows (nothing stores a level). */
export function triggerSentences(row: Row): string[] {
  return ((row.triggers as Trigger[] | undefined) ?? []).map((t) => sentenceOf(t));
}
