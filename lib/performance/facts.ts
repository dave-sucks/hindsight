/**
 * The Performance page's rows, one per closed trade, decision, proposal,
 * trigger fire, thesis written, run and refusal, each carrying everything it
 * can be grouped or filtered by. One load per tab, on the book the app is set
 * to, whole; the date range, the analyst, a filter and a group-by are counted
 * in the browser (./slice). Read-only; nothing here reaches an agent.
 */
import { prisma } from "@/lib/prisma";
import { DECISION_OF_INTENT } from "@/lib/agent/review-decision";
import { conditionsOf, measureOf, shapeOf, type Condition } from "@/lib/agent/triggers/condition";
import { BENCHMARK, loadDailyBars } from "@/lib/discovery/pick-grades-load";
import type { DayBar } from "@/lib/discovery/pick-grades";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { COMPLETED, MODE_LABEL, NO_REASON } from "@/lib/performance/agent-work-terms";
import { DECISION_WORDS } from "@/lib/performance/decision-terms";
import { buildDecisions, loadDecisionsRaw, type Bars, type OrderRow } from "@/lib/performance/decisions";
import { loadClosedTrades } from "@/lib/performance/load-setup-scorecard";
import { gainPct, reasonName, setupName, type ClosedTrade } from "@/lib/performance/setup-scorecard";
import { resultsAfter } from "@/lib/performance/slice";
import { loadTheses } from "@/lib/performance/theses";
import { END_REASON_LABEL, leftOpen, type EndReason } from "@/lib/runs/ending";
import { getStockGics, type StockGics } from "@/lib/universe/stock-gics";

// ── The rows ─────────────────────────────────────────────────────────────

/** An agent's run that owes an output. A chat is a conversation with no ending (lib/agent/run-end.ts), so it is not one. */
export interface RunFact {
  id: string; date: string; type: string; analystId: string | null; analyst: string;
  /** "Completed", or why not, in the words the run page uses. */
  end: string; failed: boolean; note: string | null;
  seconds: number | null; tokens: number | null;
}

/** A trigger that became true on a stock. */
export interface FireFact {
  id: string; date: string; thesisId: string; ticker: string; analystId: string | null; analyst: string;
  sentence: string; action: string; measure: string;
}

/** A trade put in front of the owner. */
export interface ProposalFact {
  id: string; date: string; thesisId: string | null; ticker: string; analystId: string | null; analyst: string;
  action: string; end: string;
  /** The stock against the S&P after it (`resultsAfter`); all empty on the same proposal made again, so it is scored once. */
  after: Array<number | null>;
}

/** A tool that refused a call, or threw. */
export interface RefusalFact {
  id: string; date: string; runId: string; tool: string; reason: string;
  runType: string; analystId: string | null; analyst: string; ticker: string | null;
}

export interface TradeFact {
  id: string; date: string; ticker: string; thesisId: string | null; analystId: string | null; analyst: string; playbook: string;
  endedBy: string;
  /** The stock's GICS sector, from its saved place; "Not classified" until it has one. */
  sector: string;
  gainPct: number | null; realizedPnl: number | null; outcome: string | null;
}

/** What a stock is, for the groupings. */
interface StockFacts { playbook: string; sector: string }

// ── What the queries return ──────────────────────────────────────────────

export interface RunRow {
  id: string; mode: string; analystId: string | null; status: string; createdAt: Date; startedAt: Date | null; completedAt: Date | null;
  endReason: string | null; endNote: string | null; tokens: number | null;
}
export interface FireRow {
  id: string; thesisId: string; ticker: string; analystId: string | null; at: Date; triggerAction: string | null; condition: unknown; summary: string | null;
}
export interface GateRow {
  id: string; runId: string; mode: string; ticker: string | null; tool: string; gateCode: string | null; summary: string; at: Date; analystId: string | null;
}
type Names = ReadonlyArray<{ id: string; name: string }>;

// ── Reading a row ────────────────────────────────────────────────────────

/** The runs that owe an output: every kind but a chat. */
const RUN_MODES = Object.keys(MODE_LABEL).filter((m) => m !== "PRINCIPAL_CHAT");

/** How a run ended, in the run page's words; one left open past its time limit reads as timed out, as it does there. */
export function runEndOf(r: Pick<RunRow, "status" | "startedAt" | "createdAt" | "endReason">, now: Date): { end: string; failed: boolean } {
  if (r.status === "COMPLETE") return { end: COMPLETED, failed: false };
  if (leftOpen({ status: r.status, startedAt: r.startedAt ?? r.createdAt }, now.getTime())) return { end: END_REASON_LABEL.timeout, failed: true };
  if (r.status === "FAILED") return { end: END_REASON_LABEL[r.endReason as EndReason] ?? NO_REASON, failed: true };
  return { end: r.status === "PENDING" ? "Waiting to start" : "Running", failed: false };
}

export const ACTION_WORDS: Record<string, string> = { EXIT: "Sell", TRIM: "Trim", ADD: "Add", ENTER: "Buy", REVIEW: "Review" };

/** A fire's action; lines written before the rule was kept on them are read from their sentence. */
export function fireAction(u: Pick<FireRow, "triggerAction" | "summary">): string {
  if (u.triggerAction) return u.triggerAction;
  const s = u.summary ?? "";
  if (s.startsWith("Sell") || s.startsWith("Stop watching") || s.includes("plan set down")) return "EXIT";
  const hit = Object.entries(ACTION_WORDS).find(([, w]) => s.startsWith(w));
  return hit?.[0] ?? "REVIEW";
}

/** What a fire's condition watched, in a few words. */
export function measureLabel(condition: unknown, summary: string | null): string {
  const w = shapeOf(condition);
  if (!w) {
    const s = summary ?? "";
    if (s.includes("from the high")) return "Give-back off the high";
    if (s.includes("yesterday")) return "Move from yesterday's close";
    if (s.includes("every")) return "Review every N days";
    return s.includes("average") ? "Price vs an average" : "Price vs a set price";
  }
  const one = (c: Condition) => {
    const v = c.variable ?? "";
    if (c.watch === "price") return /^sma\d+$/.test(v) ? "Price vs an average" : v.startsWith("street") ? "Price vs the Street target" : "Price vs a set price";
    if (c.watch === "move") return v === "entry" ? "Move from what we paid" : v === "peak" ? "Give-back off the high" : v === "prev_close" ? "Move from yesterday's close" : "Move vs an average or high";
    return { report: "Before a report", filing: "A filing", insiders: "Insider buying", note: "A high news note", repeat: "Review every N days", from_date: "Days from a date", strength: "Strength vs the S&P", volume: "Volume", gap: "A gap", higher_low: "A higher low" }[c.watch as string] ?? measureOf(c)?.label ?? c.watch;
  };
  return [...new Set(conditionsOf(w).map(one))].join(" + ");
}

const END_OF_STATUS: Readonly<Record<string, string>> = {
  FILLED: "Filled", EXPIRED: "Expired", WITHDRAWN: "Withdrawn", REJECTED: "Declined", AWAITING_APPROVAL: "Waiting", PENDING: "Sent", CANCELLED: "Cancelled",
};

/**
 * Why a tool refused, as one short group name: its code in words, or, for a
 * refusal with no code, its summary without the stock and the count ("Trade
 * blocked: $CRWD — the sale breaks its playbook's rule" is "the sale breaks
 * its playbook's rule").
 */
export function refusalReason(g: { gateCode: string | null; summary: string }): string {
  const code = g.gateCode?.trim() ?? "";
  if (code === "__exception__") return "The tool threw an error";
  if (code && !/\s/.test(code)) return code.replace(/_/g, " ");
  const tail = g.summary.split(" — ").pop() as string;
  const said = tail.includes(": ") ? tail.slice(tail.indexOf(": ") + 2) : tail;
  const plain = said.replace(/^\d+\s+/, "").replace(/\bstocks\b/, "stock").replace(/\.$/, "").trim();
  return plain.length > 70 ? `${plain.slice(0, 67)}…` : plain || "No reason given";
}

/** A stock with no saved GICS place, as the Group by lists it. */
export const NOT_CLASSIFIED = "Not classified";

/** An analyst's name; a row that is no analyst's is the account's own (the Market Reviewer, the digest). */
function namer(analysts: Names) {
  const name = new Map(analysts.map((a) => [a.id, a.name]));
  return (id: string | null | undefined) => ({ analystId: id ?? null, analyst: name.get(id ?? "") ?? "Account" });
}

export function toTradeFact(t: ClosedTrade, gics?: ReadonlyMap<string, StockGics>): TradeFact {
  const ticker = (t.symbol ?? "?").toUpperCase();
  return {
    id: t.id ?? `${ticker}-${t.closedAt.toISOString()}`, date: etDateOf(t.closedAt), ticker, thesisId: t.thesisId ?? null,
    analystId: t.analystId ?? null, analyst: t.analyst, playbook: setupName(t.setupId), endedBy: reasonName(t.closeReason),
    sector: gics?.get(ticker)?.place?.sector.name ?? NOT_CLASSIFIED,
    gainPct: gainPct(t), realizedPnl: t.realizedPnl ?? null, outcome: t.outcome ?? null,
  };
}

export function toRunFact(r: RunRow, analysts: Names, now: Date): RunFact {
  return {
    id: r.id, date: etDateOf(r.createdAt), type: MODE_LABEL[r.mode] ?? r.mode, ...namer(analysts)(r.analystId), ...runEndOf(r, now), note: r.endNote,
    seconds: r.completedAt ? Math.max(0, Math.round((r.completedAt.getTime() - (r.startedAt ?? r.createdAt).getTime()) / 1000)) : null, tokens: r.tokens,
  };
}

export function toFireFact(f: FireRow, analysts: Names): FireFact {
  const action = fireAction({ triggerAction: f.triggerAction, summary: f.summary });
  return {
    id: f.id, date: etDateOf(f.at), thesisId: f.thesisId, ticker: f.ticker.toUpperCase(), ...namer(analysts)(f.analystId),
    sentence: (f.summary ?? "").replace(/ — folded into.*$/, ""), action: action === "STOP_WATCHING" ? "Stop watching" : ACTION_WORDS[action] ?? action,
    measure: measureLabel(f.condition, f.summary),
  };
}

export function toRefusalFact(g: GateRow, analysts: Names): RefusalFact {
  return {
    id: g.id, date: etDateOf(g.at), runId: g.runId, tool: g.tool, reason: refusalReason(g),
    runType: MODE_LABEL[g.mode] ?? g.mode, ...namer(analysts)(g.analystId), ticker: g.ticker?.toUpperCase() ?? null,
  };
}

/**
 * The proposals, oldest first. One made again on the same stock (the same
 * trade, ended the same way, next in line for that analyst) is still a row,
 * but only the first is scored: five expired sells of one stock are one call.
 */
export function buildProposals(orders: readonly OrderRow[], analysts: Names, bars: Bars): ProposalFact[] {
  const last = new Map<string, string>();
  return orders.filter((o) => o.proposed).sort((a, b) => +a.createdAt - +b.createdAt).map((o) => {
    const ticker = o.symbol.toUpperCase(), action = DECISION_WORDS[DECISION_OF_INTENT[o.intent]], end = END_OF_STATUS[o.status] ?? o.status;
    const stock = `${o.analystId ?? ""}|${ticker}`, again = last.get(stock) === `${action}|${end}`;
    last.set(stock, `${action}|${end}`);
    return {
      id: o.id, date: etDateOf(o.createdAt), thesisId: o.thesisId, ticker, ...namer(analysts)(o.analystId), action, end,
      after: resultsAfter(o.createdAt, again ? [] : bars.byTicker.get(ticker) ?? [], bars.spy),
    };
  });
}

// ── The loads ────────────────────────────────────────────────────────────

type Book = { accountId: string; environment: string; now?: Date };
const namesOf = (accountId: string) => prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true } });
/** Each stock's saved GICS place; the page is whole without it. */
const placesOf = (tickers: string[]) => getStockGics([...new Set(tickers)]).catch(() => new Map<string, StockGics>());

/** Every closed trade, by the day it closed. */
export async function loadTrades({ accountId, environment, now = new Date() }: Book) {
  const all = await loadClosedTrades({ accountId, environment });
  const gics = await placesOf(all.flatMap((t) => (t.symbol ? [t.symbol.toUpperCase()] : [])));
  return { asOf: etDateOf(now), trades: all.map((t) => toTradeFact(t, gics)) };
}
export type Trades = Awaited<ReturnType<typeof loadTrades>>;

/** Every trigger fire on the book's stocks. */
const loadFires = (accountId: string, environment: string) => prisma.$queryRaw<FireRow[]>`
  select u.id, u."thesisId", t.ticker, r."agentConfigId" as "analystId", u.timestamp as at, u."triggerAction", u."triggerCondition" as condition, u.summary
  from "ThesisUpdate" u join "Thesis" t on t.id = u."thesisId" join "ResearchRun" r on r.id = t."researchRunId"
  where u.type = 'TRIGGER_FIRED' and t."accountId" = ${accountId} and r.environment = ${environment}`;

/** Every decision, proposal, trigger fire and thesis written. */
export async function loadWork({ accountId, environment, now = new Date() }: Book) {
  const [raw, fires, theses, setups] = await Promise.all([
    loadDecisionsRaw({ accountId, environment }), loadFires(accountId, environment), loadTheses({ accountId, environment }),
    prisma.thesis.findMany({ where: { accountId }, select: { id: true, setupId: true } }),
  ]);
  const decided = [...raw.lines.map((l) => ({ ticker: l.ticker, at: l.at })), ...raw.orders.map((o) => ({ ticker: o.symbol, at: o.createdAt }))];
  const from = etDateOf(decided.reduce((min, x) => (x.at < min ? x.at : min), now));
  // The page is whole without the prices: with no bars, every result against the S&P is empty.
  const [byTicker, gics] = await Promise.all([
    loadDailyBars([...decided.map((x) => x.ticker.toUpperCase()), BENCHMARK], from).catch((err) => {
      console.error("[performance] stored bars failed:", err);
      return new Map<string, DayBar[]>();
    }),
    placesOf([...decided.map((x) => x.ticker.toUpperCase()), ...theses.map((t) => t.ticker)]),
  ]);
  const bars: Bars = { byTicker, spy: byTicker.get(BENCHMARK) ?? [] };
  const setup = new Map(setups.map((t) => [t.id, t.setupId]));
  const withStock = <T extends { thesisId: string | null; ticker: string }>(row: T): T & StockFacts => ({
    ...row, playbook: setupName(setup.get(row.thesisId ?? "") ?? null), sector: gics.get(row.ticker)?.place?.sector.name ?? NOT_CLASSIFIED,
  });
  return {
    asOf: etDateOf(now),
    decisions: buildDecisions(raw, bars).map(withStock),
    proposals: buildProposals(raw.orders, raw.analysts, bars).map(withStock),
    fires: fires.map((f) => withStock(toFireFact(f, raw.analysts))),
    research: theses.map(withStock),
  };
}
export type Work = Awaited<ReturnType<typeof loadWork>>;

/** Every run that owes an output, and every call a tool refused in one. */
export async function loadHealth({ accountId, environment, now = new Date() }: Book) {
  const [analysts, runs, refusals] = await Promise.all([
    namesOf(accountId),
    prisma.$queryRaw<RunRow[]>`
      select id, mode::text as mode, "agentConfigId" as "analystId", status::text as status, "createdAt", "startedAt", "completedAt", "endReason", "endNote",
        (parameters->'tokenUsage'->>'total')::float8 as tokens
      from "ResearchRun" where "accountId" = ${accountId} and environment = ${environment} and mode::text = any(${RUN_MODES})`,
    prisma.$queryRaw<GateRow[]>`
      select g.id, g."runId", r.mode::text as mode, g.ticker, g.tool, g."gateCode", g.summary, g."createdAt" as at, coalesce(g."analystId", r."agentConfigId") as "analystId"
      from "GateRejection" g join "ResearchRun" r on r.id = g."runId" where r."accountId" = ${accountId} and r.environment = ${environment}`,
  ]);
  return { asOf: etDateOf(now), runs: runs.map((r) => toRunFact(r, analysts, now)), refusals: refusals.map((g) => toRefusalFact(g, analysts)) };
}
export type Health = Awaited<ReturnType<typeof loadHealth>>;
