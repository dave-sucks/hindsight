/**
 * The Performance page's data, as plain rows: one per run, trigger fire, look
 * (a run considering a stock), proposal, refusal and closed trade, each
 * carrying everything it can be grouped or filtered by. Loaded once per date
 * range; ./slice does the counting in the browser, so a filter or a group-by
 * click fetches nothing. Read-only; nothing here reaches an agent.
 *
 * The rules that turn saved rows into these (what a run did with a stock, how
 * a fire was handled, where a morning run's list is read from) are ./agent-work's.
 */
import { prisma } from "@/lib/prisma";
import { AGENTS } from "@/lib/agent/engine/agents";
import { SITUATIONS, type SituationCode } from "@/lib/agent/situations";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { END_REASON_LABEL, leftOpen, type EndReason } from "@/lib/runs/ending";
import {
  ACTION_WORDS, COMPLETED, MERGED_CODE, MODE_LABEL, NO_REASON, fireAction, fireModeOf, indexOf, levelOf, loadRaw, measureLabel, outcomeOf, triggerRunCode,
  type FireMode, type GateRow, type Outcome, type OrderRow, type RangeDays, type Raw, type RunRow,
} from "@/lib/performance/agent-work";
import { loadClosedTrades } from "@/lib/performance/load-setup-scorecard";
import { giveBackPts, setupName, tradeR, type ClosedTrade } from "@/lib/performance/setup-scorecard";
import { getStockGics, type StockGics } from "@/lib/universe/stock-gics";

// ── The rows ─────────────────────────────────────────────────────────────

/** An agent's run that owes an output. A chat is a conversation with no ending (lib/agent/run-end.ts), so it is not one. */
export interface RunFact {
  id: string; date: string; type: string; analystId: string | null; analyst: string;
  /** "Completed", or why not, in the words the run page uses. */
  end: string; failed: boolean; note: string | null;
  seconds: number | null; steps: number | null; stepLimit: number | null;
  tokens: number | null; inputTokens: number | null; cachedTokens: number | null; outputTokens: number | null; model: string | null;
}

/** A trigger that became true on a stock, and what came of it. */
export interface FireFact {
  id: string; date: string; thesisId: string; ticker: string; analystId: string | null; analyst: string;
  /** The trigger, as one key across its fires. */
  trigger: string; sentence: string;
  action: string; onFire: FireMode; measure: string; level: string;
  /** A run took it up: its own trigger run, or, flagged for review, the first run to write on the stock by the stock's next morning run. */
  looked: boolean; outcome: Outcome | "pending";
  /** The proposals that run made on the stock. */
  orders: string[];
}

/** A run considering a stock: one on a morning run's list, or a trigger run's stock. */
export interface LookFact {
  runId: string; date: string; thesisId: string; ticker: string; analystId: string | null; analyst: string;
  by: "Morning run" | "Trigger run";
  /** What the review was about: Sell, Trim, Buy, Add or Review. */
  kind: string; situations: string[]; outcome: Outcome;
  /** How its run ended. */
  runEnd: string; orders: string[];
}

/** A trade put in front of the owner, or sent to the broker. */
export interface ProposalFact {
  id: string; date: string; thesisId: string; ticker: string; analystId: string | null; analyst: string;
  kind: string; end: string;
  /** It went through the approval switch as a proposal. */
  proposed: boolean; from: "Trigger" | "Morning run" | "Other";
}

/** A tool that refused a call, or threw. */
export interface RefusalFact {
  id: string; date: string; runId: string; tool: string; reason: string; thrown: boolean;
  runType: string; analystId: string | null; analyst: string; ticker: string | null;
  /** The same tool later landed on the stock for this analyst. */
  answered: boolean;
}

export interface TradeFact {
  id: string; symbol: string; thesisId: string | null; analystId: string | null; analyst: string; playbook: string;
  closedOn: string; endedBy: string;
  /** The stock's GICS sector and industry, from its saved place (expert review 1.14-7); "Not classified" until it has one. */
  sector: string; industry: string;
  gainPct: number; bestPct: number | null; giveBackPts: number | null; r: number | null; days: number; realizedPnl: number | null; trimmed: boolean;
}

// ── Reading a row ────────────────────────────────────────────────────────

/** The agent whose step limit a run of this type runs under. A run type not here (a chat, a seed) is not counted as a run. */
const AGENT_OF_MODE: Readonly<Record<string, string>> = {
  MORNING_PLAN: "morning_run", INTRADAY_TACTICAL: "trigger_run", THESIS_WRITER: "writer", PORTFOLIO_DIGEST: "portfolio_digest",
  MARKET_REVIEWER: "market_reviewer", PORTFOLIO_MANAGER: "portfolio_manager", LOOK_BACK: "look_back", AFTER_BUY: "after_buy", DISCOVERY: "discovery_earnings_winners",
};
const stepLimitOf = (mode: string): number | null => AGENTS.find((a) => a.id === AGENT_OF_MODE[mode])?.maxSteps ?? null;

export { COMPLETED, NO_REASON };

/** How a run ended, in the run page's words; one left open past its time limit reads as timed out, as it does there. */
export function runEndOf(r: Pick<RunRow, "status" | "startedAt" | "createdAt" | "endReason">, now: Date): { end: string; failed: boolean } {
  if (r.status === "COMPLETE") return { end: COMPLETED, failed: false };
  if (leftOpen({ status: r.status, startedAt: r.startedAt ?? r.createdAt }, now.getTime())) return { end: END_REASON_LABEL.timeout, failed: true };
  if (r.status === "FAILED") return { end: END_REASON_LABEL[r.endReason as EndReason] ?? NO_REASON, failed: true };
  return { end: r.status === "PENDING" ? "Waiting to start" : "Running", failed: false };
}

/** What a morning review was about, from its situations: a fired sale, buy or add, else a review. */
export function lookKind(codes: readonly string[]): string {
  if (codes.includes("SALE_FIRED")) return "Sell";
  if (codes.includes("BUY_FIRED")) return "Buy";
  return codes.includes("ADD_FIRED") ? "Add" : "Review";
}

const KIND_OF_INTENT: Readonly<Record<string, string>> = { OPEN: "Buy", ADD: "Add", PARTIAL_CLOSE: "Trim", CLOSE: "Sell" };
const END_OF_STATUS: Readonly<Record<string, string>> = {
  FILLED: "Filled", EXPIRED: "Expired", WITHDRAWN: "Withdrawn", AWAITING_APPROVAL: "Waiting", PENDING: "Sent", CANCELLED: "Cancelled",
};
/** How a proposal stands or ended. A refusal of an order that was never a proposal is the broker's, not the owner's. */
export function proposalEnd(o: Pick<OrderRow, "status" | "proposed">): string {
  if (o.status === "REJECTED") return o.proposed === false ? "Refused by the broker" : "Declined";
  return END_OF_STATUS[o.status] ?? o.status;
}

/**
 * Why a tool refused, as one short group name: its code in words, or, for a
 * refusal with no code, its summary without the stock and the count ("Trade
 * blocked: $CRWD — the sale breaks its playbook's rule" is "the sale breaks
 * its playbook's rule").
 */
export function refusalReason(g: Pick<GateRow, "gateCode" | "summary">): { reason: string; thrown: boolean } {
  const code = g.gateCode?.trim() ?? "";
  if (code === "__exception__") return { reason: "The tool threw an error", thrown: true };
  if (code && !/\s/.test(code)) return { reason: code.replace(/_/g, " "), thrown: false };
  const tail = g.summary.split(" — ").pop() as string;
  const said = tail.includes(": ") ? tail.slice(tail.indexOf(": ") + 2) : tail;
  const plain = said.replace(/^\d+\s+/, "").replace(/\bstocks\b/, "stock").replace(/\.$/, "").trim();
  return { reason: plain.length > 70 ? `${plain.slice(0, 67)}…` : plain || "No reason given", thrown: false };
}

/** A closed trade's result, in % of what we paid. */
export const gainPct = (t: ClosedTrade) => ((t.direction === "SHORT" ? t.entry - t.close : t.close - t.entry) / t.entry) * 100;
/** The best the trade was up while held, from the tracked high (low for a short). */
export const peakGainPct = (t: ClosedTrade) =>
  t.peak == null ? null : Math.max(0, ((t.direction === "SHORT" ? t.entry - t.peak : t.peak - t.entry) / t.entry) * 100);
export const daysHeld = (t: ClosedTrade) => Math.max(0, Math.round((t.closedAt.getTime() - t.openedAt.getTime()) / 86_400_000));

const REASONS: Record<string, string> = { STOP: "Stop", TARGET: "Target", MANUAL: "Manual", TIME: "Time", PROMOTED: "Promoted" };
/** How a trade ended, from its close reason. */
export const reasonName = (r: string | null | undefined) =>
  !r ? "Unknown" : REASONS[r] ?? r.charAt(0) + r.slice(1).toLowerCase().replace(/_/g, " ");

/** A stock with no saved GICS place, as the Group by lists it. */
export const NOT_CLASSIFIED = "Not classified";

export function toTradeFact(t: ClosedTrade, gics?: Map<string, StockGics>): TradeFact {
  const place = gics?.get((t.symbol ?? "").toUpperCase())?.place;
  return {
    sector: place?.sector.name ?? NOT_CLASSIFIED, industry: place?.industry.name ?? NOT_CLASSIFIED,
    id: t.id ?? `${t.symbol}-${t.closedAt.toISOString()}`, symbol: t.symbol ?? "?", thesisId: t.thesisId ?? null,
    analystId: t.analystId ?? null, analyst: t.analyst, playbook: setupName(t.setupId),
    closedOn: etDateOf(t.closedAt), endedBy: reasonName(t.closeReason),
    gainPct: gainPct(t), bestPct: peakGainPct(t), giveBackPts: giveBackPts(t), r: tradeR(t), days: daysHeld(t),
    realizedPnl: t.realizedPnl ?? null, trimmed: !!t.trimmed,
  };
}

// ── The rows from what the queries return ────────────────────────────────

export function buildFacts(raw: Raw, opts: { days: RangeDays; since: Date; now: Date }) {
  const ix = indexOf(raw);
  const name = new Map(raw.analysts.map((x) => [x.id, x.name]));
  const analystOf = (id: string | null | undefined) => ({ analystId: id ?? null, analyst: name.get(id ?? "") ?? "Account" });
  const stockOf = (thesisId: string) => {
    const t = ix.thesis.get(thesisId);
    return { thesisId, ticker: t?.ticker ?? "?", ...analystOf(t?.analystId) };
  };
  const endOf = new Map(raw.runs.map((r) => [r.id, runEndOf(r, opts.now)]));

  const runs: RunFact[] = raw.runs.filter((r) => r.mode in AGENT_OF_MODE).map((r) => ({
    id: r.id, date: etDateOf(r.createdAt), type: MODE_LABEL[r.mode] ?? r.mode, ...analystOf(r.analystId),
    ...(endOf.get(r.id) as { end: string; failed: boolean }), note: r.endNote ?? null,
    seconds: r.completedAt ? Math.max(0, Math.round((r.completedAt.getTime() - (r.startedAt ?? r.createdAt).getTime()) / 1000)) : null,
    steps: r.steps ?? null, stepLimit: stepLimitOf(r.mode),
    tokens: r.tokens ?? null, inputTokens: r.inputTokens ?? null, cachedTokens: r.cachedTokens ?? null, outputTokens: r.outputTokens ?? null, model: r.model ?? null,
  }));

  // A fire is answered by its own trigger run. One flagged for review is answered by the first run to write on the
  // stock after it, whichever analyst's, up to the stock's next morning run: the first morning run with the stock on
  // its list (its analyst's, where no saved list names the stock). So a trigger run that reviewed the stock the same
  // day answers it, and so does the morning run of the analyst the stock was with before it moved to another.
  const inOrder = [...raw.runs].sort((x, y) => +x.createdAt - +y.createdAt);
  const morning = inOrder.filter((r) => r.mode === "MORNING_PLAN");
  const listed = new Set(raw.reads.filter((x) => x.thesisId).map((x) => `${x.runId}|${x.thesisId}`));
  /** An analyst's run about the stock: its trigger run, or a morning run that listed it or has a line or a refusal on it. The account's own runs (the Market Reviewer's note, the digest) answer nothing. */
  const isOn = (r: RunRow, thesisId: string) =>
    r.mode === "INTRADAY_TACTICAL" ? r.thesisId === thesisId
      : r.mode === "MORNING_PLAN" && (listed.has(`${r.id}|${thesisId}`) || ix.updates.has(`${r.id}|${thesisId}`) || ix.refused.has(`${r.id}|${thesisId}`));
  const answerTo = (thesisId: string, analystId: string | null, at: Date): string | undefined => {
    const later = inOrder.filter((r) => r.createdAt > at);
    const due = later.find((r) => r.mode === "MORNING_PLAN" && listed.has(`${r.id}|${thesisId}`)) ?? later.find((r) => r.mode === "MORNING_PLAN" && r.analystId === analystId);
    const wrote = later.find((r) => (!due || r.createdAt <= due.createdAt) && isOn(r, thesisId) && outcomeOf(r.id, thesisId, ix).outcome !== "nothing");
    return (wrote ?? due)?.id;
  };
  const fires: FireFact[] = raw.updates.filter((u) => u.type === "TRIGGER_FIRED").map((u) => {
    const t = ix.thesis.get(u.thesisId);
    const answer = u.runId ?? answerTo(u.thesisId, t?.analystId ?? null, u.at);
    const res = answer ? outcomeOf(answer, u.thesisId, ix) : null;
    const action = fireAction(u);
    return {
      id: u.id, date: etDateOf(u.at), ...stockOf(u.thesisId),
      trigger: `${u.thesisId}|${u.triggerId ?? u.id}`, sentence: (u.summary ?? "").replace(/ — folded into.*$/, ""),
      action: action === "STOP_WATCHING" ? "Stop watching" : ACTION_WORDS[action] ?? action,
      onFire: fireModeOf(u, u.runId ? ix.run.get(u.runId) : undefined), measure: measureLabel(u.condition, u.summary), level: levelOf(u, t, raw.levels),
      looked: u.runId != null || (res != null && res.outcome !== "nothing"), outcome: res?.outcome ?? "pending", orders: res?.orders.map((o) => o.id) ?? [],
    };
  });

  // A thread saved before a merge carries the old codes; each counts as the one it is now, and a code deleted since is not a situation.
  const morningLooks: LookFact[] = raw.reads.filter((x) => (x.list === "work" || x.list === "sold") && x.thesisId).map((x) => {
    const codes = [...new Set(x.codes.map((c) => MERGED_CODE[c] ?? c))].filter((c): c is SituationCode => c in SITUATIONS);
    const run = ix.run.get(x.runId);
    const res = outcomeOf(x.runId, x.thesisId as string, ix);
    return {
      runId: x.runId, date: run ? etDateOf(run.createdAt) : "", ...stockOf(x.thesisId as string), ticker: ix.thesis.get(x.thesisId as string)?.ticker ?? x.ticker ?? "?",
      ...analystOf(run?.analystId), by: "Morning run" as const, kind: lookKind(codes), situations: codes.map((c) => SITUATIONS[c].name),
      outcome: res.outcome, runEnd: endOf.get(x.runId)?.end ?? COMPLETED, orders: res.orders.map((o) => o.id),
    };
  });
  const triggerLooks: LookFact[] = raw.runs.filter((r) => r.mode === "INTRADAY_TACTICAL" && r.thesisId).map((r) => {
    const res = outcomeOf(r.id, r.thesisId as string, ix);
    return {
      runId: r.id, date: etDateOf(r.createdAt), ...stockOf(r.thesisId as string), ...analystOf(r.analystId), by: "Trigger run" as const,
      kind: ACTION_WORDS[r.action ?? ""] ?? "Review", situations: [SITUATIONS[triggerRunCode(r)].name],
      outcome: res.outcome, runEnd: (endOf.get(r.id) as { end: string }).end, orders: res.orders.map((o) => o.id),
    };
  });
  const looks = [...morningLooks, ...triggerLooks];

  const fromFire = new Set(fires.flatMap((f) => f.orders));
  const fromLook = new Set(looks.flatMap((l) => l.orders));
  const proposals: ProposalFact[] = raw.orders.map((o) => ({
    id: o.id, date: etDateOf(o.createdAt), ...stockOf(o.thesisId), ticker: ix.thesis.get(o.thesisId)?.ticker ?? o.symbol,
    kind: KIND_OF_INTENT[o.intent] ?? o.intent, end: proposalEnd(o), proposed: o.proposed !== false,
    from: fromFire.has(o.id) ? "Trigger" : fromLook.has(o.id) ? "Morning run" : "Other",
  }));

  const refusals: RefusalFact[] = (raw.gates ?? []).map((g) => {
    const run = ix.run.get(g.runId);
    return {
      id: g.id, date: etDateOf(g.at), runId: g.runId, tool: g.tool, ...refusalReason(g),
      runType: MODE_LABEL[run?.mode ?? ""] ?? run?.mode ?? "", ...analystOf(g.analystId ?? run?.analystId),
      ticker: g.ticker?.toUpperCase() ?? (g.thesisId ? ix.thesis.get(g.thesisId)?.ticker ?? null : null), answered: g.resolvedAt != null,
    };
  });

  return {
    range: { days: opts.days, since: etDateOf(opts.since), until: etDateOf(opts.now) },
    analysts: raw.analysts,
    /** Morning runs that completed, and those whose saved list could be read: fewer read means the situation counts are short. */
    reads: { morningRuns: morning.filter((r) => r.status === "COMPLETE").length, read: raw.reads.filter((x) => x.list === "read").length },
    runs, fires, looks, proposals, refusals,
  };
}
export type Facts = ReturnType<typeof buildFacts>;

export async function loadFacts(opts: { accountId: string; days: RangeDays; now?: Date }): Promise<Facts> {
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - opts.days * 86_400_000);
  return buildFacts(await loadRaw(opts.accountId, since), { days: opts.days, since, now });
}

/** Every closed trade on the book the app is set to, for the Trading tab; its date range is counted back from `asOf` in the browser. */
export async function loadTrades(opts: { accountId: string; environment: string; now?: Date }) {
  const [analysts, all] = await Promise.all([
    prisma.agentConfig.findMany({ where: { accountId: opts.accountId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    loadClosedTrades({ accountId: opts.accountId, environment: opts.environment }),
  ]);
  // Each stock's saved GICS place, for By sector and By industry (expert review 1.14-7); the page is whole without it.
  const gics = await getStockGics(all.map((t) => t.symbol ?? "").filter(Boolean)).catch(() => new Map<string, StockGics>());
  return {
    environment: opts.environment, asOf: etDateOf(opts.now ?? new Date()), analysts,
    trades: all.map((t) => toTradeFact(t, gics)).sort((a, b) => a.closedOn.localeCompare(b.closedOn)),
  };
}
export type Trades = Awaited<ReturnType<typeof loadTrades>>;
