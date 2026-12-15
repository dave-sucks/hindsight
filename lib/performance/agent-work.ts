/**
 * The rows behind the Performance page's Agent work and Health tabs, as the
 * queries return them, and the rules that read them: what a run did with a
 * stock, how a fire was handled, what a trigger measured, where it lives.
 * ./facts turns these into the page's rows. Read-only; nothing here reaches an
 * agent.
 *
 * Situations are not stored. They are read back from what each morning run
 * was given: the book its first message carried, saved on the run as one
 * event (EVENT_SHAPE, lib/agent/book-card.ts); a run from before that event
 * has the first get_theses result in its saved thread (THREAD_SHAPE). A read
 * since Dec 14 has one list, its stock table's rows, each with its situation
 * codes; one before it, its work, quiet and sold lists.
 * A trigger run saves no codes; its situation is worked out from what fired.
 * The words both sides use (ranges, outcomes, run types) are in
 * ./agent-work-terms, which the browser can import.
 */
import { prisma } from "@/lib/prisma";
import type { SituationCode } from "@/lib/agent/situations";
import type { Outcome } from "@/lib/performance/agent-work-terms";
import { conditionsOf, shapeOf } from "@/lib/agent/triggers/condition";
import { SHOWN_EVENT } from "@/lib/agent/book-card";

export * from "@/lib/performance/agent-work-terms";

/**
 * Where a saved morning thread keeps the read's codes: tool-result → output.value.data, then each row of its stock
 * table (`rows`, its codes `rowCodes`; a stock with none is quiet), or, on a read saved before Dec 14,
 * <list>[].situations.
 */
export const THREAD_SHAPE = {
  part: "tool-result",
  tool: "get_theses",
  data: ["output", "value", "data"],
  rows: ["stocks", "rows"],
  rowCodes: "situationCodes",
  lists: { work: "theses", quiet: "quiet_theses", sold: "sold_to_review" },
  codes: "situations",
} as const;

/** Where a run's saved book keeps the same rows (lib/agent/book-card.ts, shownPayload): RunEvent book_shown → payload.data. */
export const EVENT_SHAPE = {
  type: SHOWN_EVENT,
  data: ["data"],
  rows: THREAD_SHAPE.rows,
  rowCodes: THREAD_SHAPE.rowCodes,
  lists: THREAD_SHAPE.lists,
  codes: THREAD_SHAPE.codes,
} as const;

export type FireMode = "Auto" | "Send to Agent" | "Flag for Review" | "Stopped watching";
// close_position and manage_position until 2026-11-18.
const TRADE_TOOLS = ["place_trade", "sell", "add", "close_position", "manage_position"];
// The three level keys are on audit rows written before the level columns went (2026-11-16).
const PLAN_KEYS = ["entryPrice", "stopLoss", "targetPrice", "status", "direction", "retiredReason", "catalystDate"];
// `snapshot` and `scoring` are on audit rows written before their columns went (2026-12).
const RESEARCH_KEYS = ["researchData", "bullCase", "bearCase", "fundamentals", "coreBelief", "kpis", "outlookReason", "snapshot", "scoring"];

// ── Rows as the queries return them ──────────────────────────────────────

export interface RunRow {
  id: string; mode: string; analystId: string | null; status: string; createdAt: Date; completedAt: Date | null; parentRunId: string | null; thesisId: string | null; action: string | null; auto: boolean;
  /** How it ended and what it used (./facts): absent on rows built by older tests. */
  startedAt?: Date; endReason?: string | null; endNote?: string | null;
  tokens?: number | null; inputTokens?: number | null; cachedTokens?: number | null; outputTokens?: number | null; steps?: number | null; model?: string | null;
  /** Each model request's tokens (read plus written), in order. */
  stepTokens?: number[] | null;
}
export interface ReadRow { runId: string; list: "read" | "work" | "quiet" | "sold"; thesisId: string | null; ticker: string | null; codes: string[] }
export interface UpdateRow { id: string; thesisId: string; at: Date; type: string; runId: string | null; tradeId: string | null; triggerId: string | null; triggerAction: string | null; condition: unknown; summary: string | null; keys: string[]; realOps: boolean }
export interface OrderRow { id: string; thesisId: string; symbol: string; intent: string; status: string; createdAt: Date; /** It went through the approval seam (wasProposed, lib/proposals/staged.ts). */ proposed?: boolean }
export interface ThesisRow { id: string; ticker: string; status: string; analystId: string | null; triggerIds: string[]; inheritedIds: string[] }
export interface RefusalRow { runId: string; thesisId: string | null; ticker: string | null }
/** A tool's refusal or thrown error, any tool (the GateRejection row). */
export interface GateRow extends RefusalRow { id: string; tool: string; gateCode: string | null; summary: string; at: Date; resolvedAt: Date | null; analystId: string | null }
export interface Raw {
  analysts: Array<{ id: string; name: string }>;
  levels: { analyst: string[]; account: string[] };
  runs: RunRow[]; reads: ReadRow[]; updates: UpdateRow[]; orders: OrderRow[]; theses: ThesisRow[]; refusals: RefusalRow[];
  /** Every refusal in the range's runs; `refusals` is the trade tools' among them. */
  gates?: GateRow[];
}

// ── The outcome rules ────────────────────────────────────────────────────

export interface Index {
  run: Map<string, RunRow>;
  updates: Map<string, UpdateRow[]>;
  orders: Map<string, OrderRow[]>;
  orderById: Map<string, OrderRow>;
  refused: Set<string>;
  thesis: Map<string, ThesisRow>;
}

/** The run a Writer was dispatched from: its writes count for that run. */
export function rootOf(runId: string, run: Map<string, RunRow>): string {
  let id = runId;
  for (let i = 0; i < 5; i++) {
    const parent = run.get(id)?.parentRunId;
    if (!parent || !run.has(parent)) break;
    id = parent;
  }
  return id;
}

export function indexOf(raw: Raw): Index {
  const run = new Map(raw.runs.map((r) => [r.id, r]));
  const updates = new Map<string, UpdateRow[]>();
  for (const u of raw.updates) {
    if (!u.runId || u.type === "TRIGGER_FIRED" || u.type.startsWith("PROPOSAL")) continue;
    const key = `${rootOf(u.runId, run)}|${u.thesisId}`;
    updates.set(key, [...(updates.get(key) ?? []), u]);
  }
  const orders = new Map<string, OrderRow[]>();
  for (const o of raw.orders) orders.set(o.thesisId, [...(orders.get(o.thesisId) ?? []), o]);
  const thesis = new Map(raw.theses.map((t) => [t.id, t]));
  const refused = new Set<string>();
  for (const g of raw.refusals) {
    if (g.thesisId) refused.add(`${g.runId}|${g.thesisId}`);
    if (g.ticker) refused.add(`${g.runId}|${g.ticker.toUpperCase()}`);
  }
  return { run, updates, orders, orderById: new Map(raw.orders.map((o) => [o.id, o])), refused, thesis };
}

/**
 * What a run did with a stock, first match wins: a proposal or trade (an
 * order on the stock while the run ran, or one its note was stamped with); a
 * trade tool the gates refused; a research rewrite (a Writer it dispatched); a
 * price, trigger or status change ("wording updated" edits don't count); a
 * note only; nothing.
 */
export function outcomeOf(runId: string, thesisId: string, ix: Index): { outcome: Outcome; orders: OrderRow[] } {
  const r = ix.run.get(runId);
  if (!r) return { outcome: "nothing", orders: [] };
  const from = r.createdAt.getTime() - 30_000;
  const to = (r.completedAt ?? new Date(r.createdAt.getTime() + 15 * 60_000)).getTime() + 3 * 60_000;
  const us = ix.updates.get(`${runId}|${thesisId}`) ?? [];
  const stamped = new Set(us.map((u) => u.tradeId).filter((x): x is string => !!x));
  const orders = (ix.orders.get(thesisId) ?? []).filter((o) => stamped.has(o.id) || (o.createdAt.getTime() >= from && o.createdAt.getTime() <= to));
  if (orders.length) return { outcome: "trade", orders };
  const ticker = ix.thesis.get(thesisId)?.ticker;
  if (ix.refused.has(`${runId}|${thesisId}`) || (ticker && ix.refused.has(`${runId}|${ticker}`))) return { outcome: "refused", orders };
  if (us.some((u) => u.keys.some((k) => RESEARCH_KEYS.includes(k)))) return { outcome: "research", orders };
  const plan = (u: UpdateRow) =>
    ["STATUS_CHANGED", "INVALIDATED", "CLOSED"].includes(u.type) || u.keys.some((k) => PLAN_KEYS.includes(k)) || (u.keys.includes("triggerOps") && u.realOps);
  if (us.some(plan)) return { outcome: "plan", orders };
  return { outcome: us.length ? "note" : "nothing", orders };
}

// ── Reading a fire ───────────────────────────────────────────────────────

export const ACTION_WORDS: Record<string, string> = { EXIT: "Sell", TRIM: "Trim", ADD: "Add", ENTER: "Buy", REVIEW: "Review" };

/** A fire's action; lines written before the rule was kept on them are read from their sentence. */
export function fireAction(u: Pick<UpdateRow, "triggerAction" | "summary">): string {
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
  const one = (c: { watch: string; variable?: string }) => {
    const v = c.variable ?? "";
    if (c.watch === "price") return /^sma\d+$/.test(v) ? "Price vs an average" : v.startsWith("street") ? "Price vs the Street target" : "Price vs a set price";
    if (c.watch === "move") return v === "entry" ? "Move from what we paid" : v === "peak" ? "Give-back off the high" : v === "prev_close" ? "Move from yesterday's close" : "Move vs an average or high";
    return { report: "Before a report", filing: "A filing", insiders: "Insider buying", note: "A high news note", repeat: "Review every N days", from_date: "Days from a date", strength: "Strength vs the S&P", volume: "Volume", gap: "A gap", higher_low: "A higher low" }[c.watch] ?? c.watch;
  };
  return [...new Set(conditionsOf(w).map(one))].join(" + ");
}

export function levelOf(u: Pick<UpdateRow, "triggerId">, t: ThesisRow | undefined, levels: Raw["levels"]): string {
  const id = u.triggerId ?? "";
  if (t?.triggerIds.includes(id)) return "Stock";
  if (levels.analyst.includes(id)) return "Analyst";
  if (levels.account.includes(id)) return "Account";
  return t?.inheritedIds.includes(id) ? "Analyst or account (removed)" : "Stock (removed)";
}

export function fireModeOf(u: Pick<UpdateRow, "runId" | "summary">, run: RunRow | undefined): FireMode {
  // A sale line on a watch retires it with no run (before 2026-11-16 it took the buy off: "plan set down").
  const s = u.summary ?? "";
  if (!u.runId && (s.startsWith("Stop watching") || s.includes("plan set down"))) return "Stopped watching";
  if (!u.runId) return "Flag for Review";
  return run?.auto ? "Auto" : "Send to Agent";
}

/** A trigger run's situation, by what fired: its action's (an Auto trade's write-up too). */
export function triggerRunCode(run: Pick<RunRow, "action">): SituationCode {
  if (run.action === "EXIT" || run.action === "TRIM") return "SALE_FIRED";
  if (run.action === "ENTER") return "BUY_FIRED";
  if (run.action === "ADD") return "ADD_FIRED";
  return "REVIEW_DUE";
}

// ── The queries ──────────────────────────────────────────────────────────

export async function loadRaw(accountId: string, since: Date): Promise<Raw> {
  const [analysts, levelRows, runs, reads, theses] = await Promise.all([
    prisma.agentConfig.findMany({ where: { accountId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.$queryRaw<Array<{ level: string; ids: string[] }>>`
      select 'analyst' as level, coalesce(array_agg(x->>'id'), '{}') as ids from "AgentConfig" c, jsonb_array_elements(case when jsonb_typeof(c.triggers) = 'array' then c.triggers else '[]' end) x where c."accountId" = ${accountId}
      union all select 'account', coalesce(array_agg(x->>'id'), '{}') from "Account" c, jsonb_array_elements(case when jsonb_typeof(c.triggers) = 'array' then c.triggers else '[]' end) x where c.id = ${accountId}`,
    prisma.$queryRaw<RunRow[]>`
      select r.id, r.mode, r."agentConfigId" as "analystId", r.status, r."createdAt", r."completedAt", r."parentRunId",
        r.parameters->>'thesisId' as "thesisId", r.parameters->>'action' as action, coalesce(r.parameters->>'autoTrade', '') = 'true' as auto,
        r."startedAt", r."endReason", r."endNote", r.parameters->'tokenUsage'->>'model' as model,
        (r.parameters->'tokenUsage'->>'total')::float8 as tokens, (r.parameters->'tokenUsage'->>'input')::float8 as "inputTokens",
        (r.parameters->'tokenUsage'->>'cachedInput')::float8 as "cachedTokens", (r.parameters->'tokenUsage'->>'output')::float8 as "outputTokens",
        (r.parameters->'tokenUsage'->>'requests')::float8 as steps,
        array(select coalesce((s->>'input')::float8, 0) + coalesce((s->>'output')::float8, 0)
          from jsonb_array_elements(case when jsonb_typeof(r.parameters->'tokenUsage'->'steps') = 'array' then r.parameters->'tokenUsage'->'steps' else '[]'::jsonb end) with ordinality t(s, n) order by n) as "stepTokens"
      from "ResearchRun" r where r."accountId" = ${accountId} and r."createdAt" >= ${since}`,
    prisma.$queryRaw<ReadRow[]>`
      with given as (
        select distinct on (e."runId") e."runId" as run_id, e.payload #> ${[...EVENT_SHAPE.data]}::text[] as d
        from "RunEvent" e join "ResearchRun" r on r.id = e."runId"
        where e.type = ${EVENT_SHAPE.type}::text and r.mode = 'MORNING_PLAN' and r."accountId" = ${accountId} and r."createdAt" >= ${since}
        order by e."runId", e."createdAt"
      ), th as (
        select r.id, m.content::jsonb as j from "RunMessage" m join "ResearchRun" r on r.id = m."runId"
        where m.role = 'thread' and r.mode = 'MORNING_PLAN' and r."accountId" = ${accountId} and r."createdAt" >= ${since}
          and not exists (select 1 from given g where g.run_id = r.id)
      ), threads as (
        select distinct on (th.id) th.id as run_id, p #> ${[...THREAD_SHAPE.data]}::text[] as d
        from th, jsonb_array_elements(case when jsonb_typeof(th.j) = 'array' then th.j else '[]' end) with ordinality msg(m, mi),
          jsonb_array_elements(case when jsonb_typeof(m->'content') = 'array' then m->'content' else '[]' end) with ordinality pp(p, pi)
        where p->>'type' = ${THREAD_SHAPE.part}::text and p->>'toolName' = ${THREAD_SHAPE.tool}::text
        order by th.id, mi, pi
      ), firsts as (
        select run_id, d from given union all select run_id, d from threads
      )
      select run_id as "runId", 'read' as list, null as "thesisId", null as ticker, '{}'::text[] as codes from firsts
      union all
      select f.run_id, l.list, coalesce(x->>'id', x->>'thesis_id'), x->>'ticker',
        array(select jsonb_array_elements_text(case when jsonb_typeof(x->(${THREAD_SHAPE.codes}::text)) = 'array' then x->(${THREAD_SHAPE.codes}::text) else '[]' end))
      from firsts f,
        (values ('work', ${THREAD_SHAPE.lists.work}::text), ('quiet', ${THREAD_SHAPE.lists.quiet}::text), ('sold', ${THREAD_SHAPE.lists.sold}::text)) l(list, key),
        jsonb_array_elements(case when jsonb_typeof(f.d->l.key) = 'array' then f.d->l.key else '[]' end) x
      union all
      select f.run_id, case when jsonb_array_length(x->(${THREAD_SHAPE.rowCodes}::text)) > 0 then 'work' else 'quiet' end, x->>'id', x->>'ticker',
        array(select jsonb_array_elements_text(x->(${THREAD_SHAPE.rowCodes}::text)))
      from firsts f,
        jsonb_array_elements(case when jsonb_typeof(f.d #> ${[...THREAD_SHAPE.rows]}::text[]) = 'array' then f.d #> ${[...THREAD_SHAPE.rows]}::text[] else '[]' end) x
      where jsonb_typeof(x->(${THREAD_SHAPE.rowCodes}::text)) = 'array'`,
    prisma.$queryRaw<ThesisRow[]>`
      select t.id, t.ticker, t.status::text as status, r."agentConfigId" as "analystId",
        array(select x->>'id' from jsonb_array_elements(case when jsonb_typeof(t.triggers) = 'array' then t.triggers else '[]' end) x) as "triggerIds",
        array(select jsonb_object_keys(case when jsonb_typeof(t."triggerState") = 'object' then t."triggerState" else '{}' end)) as "inheritedIds"
      from "Thesis" t left join "ResearchRun" r on r.id = t."researchRunId"
      where t."accountId" = ${accountId}
        and (t.status::text in ('WATCHING', 'HOLDING', 'PROMOTED')
          or exists (select 1 from "ThesisUpdate" u where u."thesisId" = t.id and u.timestamp >= ${since})
          or exists (select 1 from "Order" o where o."thesisId" = t.id and o."createdAt" >= ${since}))`,
  ]);
  const ids = theses.map((t) => t.id);
  const runIds = runs.map((r) => r.id);
  const [updates, orders, gates] = await Promise.all([
    prisma.$queryRaw<UpdateRow[]>`
      select u.id, u."thesisId", u.timestamp as at, u.type, u."runId", u."tradeId", u."triggerId", u."triggerAction", u."triggerCondition" as condition,
        case when u.type = 'TRIGGER_FIRED' then u.summary end as summary,
        array(select jsonb_object_keys(case when jsonb_typeof(u."fieldChanges") = 'object' then u."fieldChanges" else '{}' end)) as keys,
        exists(select 1 from jsonb_array_elements(case when jsonb_typeof(u."fieldChanges"->'triggerOps'->'to') = 'array' then u."fieldChanges"->'triggerOps'->'to' else '[]' end) e
          where coalesce(e->>'text', '') not like '%wording updated') as "realOps"
      from "ThesisUpdate" u where u."thesisId" = any(${ids}) and u.timestamp >= ${since} order by u.timestamp, u.id`,
    prisma.$queryRaw<OrderRow[]>`
      select o.id, o."thesisId", o.symbol, o.intent, o.status, o."createdAt",
        (o."proposedAt" is not null or o."expiresAt" is not null or cardinality(o."triggerIds") > 0) as proposed
      from "Order" o where o."thesisId" = any(${ids}) and o."createdAt" >= ${since}`,
    prisma.$queryRaw<GateRow[]>`
      select g.id, g."runId", g."thesisId", g.ticker, g.tool, g."gateCode", g.summary, g."createdAt" as at, g."resolvedAt", g."analystId"
      from "GateRejection" g where g."runId" = any(${runIds}) order by g."createdAt", g.id`,
  ]);
  return {
    analysts,
    levels: { analyst: levelRows.find((l) => l.level === "analyst")?.ids ?? [], account: levelRows.find((l) => l.level === "account")?.ids ?? [] },
    runs, reads, updates, orders, theses, gates, refusals: gates.filter((g) => TRADE_TOOLS.includes(g.tool)),
  };
}
