/**
 * frozen-reads.ts — what a replayed case reads when its model asks for
 * something its recorded run didn't read, or reads it in a new shape
 * (docs/plans/TOOLS.md, PR 0). Each read is answered from the case's own
 * frozen state, never from today's account:
 *
 * - **A cut** (a new shape that sends less) is cut again from what the run
 *   recorded. A stock's row: the row the run read (`get_theses`), through
 *   the tool's own hook with the call's input, so a depth reaches it; or the
 *   row the run was sent in its first message (the book, the trigger run's
 *   stock), which is already the model's, the full row of its day, and comes
 *   back as it was sent. A stock's data for several tickers: the run's own
 *   reply on each, joined. A search: the run's reply to the same search, or
 *   its newest on the same stock.
 * - **A gain** (a new shape that says more) is the recorded reply with what
 *   the database says as of the case's moment added. A proposal: its price
 *   then (`Order.proposedPrice`, else the last close before it), the last
 *   close at the moment, the move since and the S&P since, filtered from the
 *   run's read of every proposal. A closed trade: the S&P over its days. A
 *   stock passed on or dropped by the moment: when, why, the last close
 *   before it and the moves since. These lines are the replay's stand-ins
 *   (`proposalLine`, `tradeLine`) for the ones PR 1 of the tools plan gives
 *   the tools, swapped for them when PR 1 builds them.
 *   Prices are the stored daily bars (`DailyPrice`, SPY for the S&P), read
 *   up to the last close the moment knew (`lastCloseAt`).
 * - **Any other read** gets the run's reply to the same call.
 *
 * Writes are never answered here: the replay's stub counts them as made. A
 * read with nothing frozen to answer it gets the stub too. Pure but for the
 * database reads it is handed (`AsOf`, ./frozen-reads-load.ts).
 */
import type { ModelMessage } from "ai";
import { lastCloseAt, moveBetween, type DayBar } from "@/lib/discovery/pick-grades";
import { etDateOf, etInstant } from "@/lib/market-data/intraday-window";
import { getThesesDataToday } from "./todays-words";

type Row = Record<string, unknown>;

/** One read the recorded run made: its input and its reply as the tool returned it. */
export interface RecordedRead {
  toolName: string;
  input: Record<string, unknown>;
  output: unknown;
}

/** A stock passed on or dropped by a moment: its last status change before it. */
export interface Passed {
  thesisId: string;
  ticker: string;
  status: "PASSED" | "RETIRED";
  on: Date;
  /** The change's own words (its Activity line), when it kept them. */
  why: string | null;
}

/** One status change on a stock, as its Activity keeps it (ThesisUpdate). */
export interface StatusChange {
  thesisId: string;
  ticker: string;
  at: Date;
  to: string;
  why: string | null;
}

/** The database, read for the case's account as of its moment (./frozen-reads-load.ts). */
export interface AsOf {
  /** Each order's proposal price, by its id; an order saved before Nov 14 has none. */
  proposedPrices(orderIds: string[]): Promise<Map<string, number>>;
  /** Each ticker's stored daily bars from a New York date on, ascending. */
  bars(tickers: string[], from: string): Promise<Map<string, DayBar[]>>;
  /** Every status change on the account's stocks up to the moment, oldest first. */
  statusChanges(): Promise<StatusChange[]>;
}

export interface FrozenState {
  /** The case's moment: nothing after it is read. */
  at: Date;
  /** Every read the run recorded, oldest first. */
  reads: RecordedRead[];
  /** Each stock's newest row as a read recorded it, by ticker and by thesis id. */
  rows: Map<string, Row>;
  /** Each stock's row as the run was sent it, already the model's, by ticker and by thesis id. */
  sentRows: Map<string, Row>;
  /** The database as of the moment; null when the replay has none (a gain is then not answered). */
  asOf: AsOf | null;
}

/** What the model reads of a tool's reply. */
export interface ModelOutput {
  type: string;
  value: unknown;
}

/** A tool's model hook (`forModel`, as the SDK calls it). */
export type ModelHook = ((o: { toolCallId: string; input: unknown; output: unknown }) => unknown) | undefined;

/** The reads a replay answers from the frozen state. Every other tool is a write or acts, and gets the stub. */
export const FROZEN_READS: ReadonlySet<string> = new Set([
  "get_theses", "get_stock_data", "web_search", "get_sec_filings", "get_earnings_data", "list_proposals", "read_trade_results",
  "list_analysts", "read_analyst_config", "get_market_context", "get_portfolio_context", "read_knowledge_library",
]);

type Part = { type?: string; toolName?: string; toolCallId?: string; input?: unknown; output?: unknown };

/** Every read in a recorded conversation, each call paired with its result, in order. */
export function readsIn(messages: ReadonlyArray<ModelMessage | { role: string; content: unknown }>): RecordedRead[] {
  const calls = new Map<string, { toolName: string; input: Record<string, unknown> }>();
  const out: RecordedRead[] = [];
  for (const m of messages) {
    for (const p of (Array.isArray(m.content) ? m.content : []) as Part[]) {
      if (p.type === "tool-call" && p.toolCallId && p.toolName && FROZEN_READS.has(p.toolName)) calls.set(p.toolCallId, { toolName: p.toolName, input: (p.input ?? {}) as Record<string, unknown> });
      if (p.type !== "tool-result" || !p.toolCallId) continue;
      const call = calls.get(p.toolCallId);
      if (!call) continue;
      const output = p.output && typeof p.output === "object" && "value" in p.output ? (p.output as { value: unknown }).value : p.output;
      out.push({ ...call, output });
    }
  }
  return out;
}

const tickerOfModelRow = (r: Row): string | null => (typeof r.stock === "string" ? r.stock.split(" ")[0].replace(/^\$/, "").toUpperCase() : typeof r.ticker === "string" ? r.ticker.toUpperCase() : null);

/** The rows a fact sent in a first message holds (a book read, or one stock's row), as the model was sent them. */
export function rowsSentIn(text: string): Row[] {
  // The JSON starts a line after the fact's heading and summary, and runs to its end.
  for (let at = text.startsWith("{") ? 0 : text.indexOf("\n{"); at >= 0; at = text.indexOf("\n{", at + 1)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text.slice(at));
    } catch {
      continue;
    }
    const o = (parsed ?? {}) as Row;
    if (Array.isArray(o.theses)) return o.theses as Row[];
    return tickerOfModelRow(o) ? [o] : [];
  }
  return [];
}

/**
 * A case's frozen state: the reads its run recorded (in its conversation, and
 * those the cut kept from the whole run), its rows, and the rows it was sent.
 */
export function frozenState(o: { at: Date; reads: RecordedRead[]; sent?: ReadonlyArray<string | null | undefined>; asOf?: AsOf | null }): FrozenState {
  const rows = new Map<string, Row>();
  for (const r of o.reads) {
    if (r.toolName !== "get_theses") continue;
    const data = (r.output as { data?: Row } | null)?.data;
    if (!data) continue;
    // Its situations by today's codes, as every recorded read (./todays-words.ts).
    for (const row of (getThesesDataToday(data).theses ?? []) as Row[]) {
      if (typeof row.ticker === "string") rows.set(row.ticker.toUpperCase(), row);
      if (typeof row.id === "string") rows.set(row.id, row);
    }
  }
  const sentRows = new Map<string, Row>();
  for (const text of o.sent ?? []) {
    for (const row of text ? rowsSentIn(text) : []) {
      const t = tickerOfModelRow(row);
      if (t) sentRows.set(t, row);
      if (typeof row.id === "string") sentRows.set(row.id, row);
    }
  }
  return { at: o.at, reads: o.reads, rows, sentRows, asOf: o.asOf ?? null };
}

/** The same input, key order and empty fields aside. */
function sameInput(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const norm = (x: Record<string, unknown>) => JSON.stringify(Object.keys(x).filter((k) => x[k] !== undefined && x[k] !== null).sort().map((k) => [k, x[k]]));
  return norm(a) === norm(b);
}

/** A reply through the tool's hook with the call's input, as the wire carries it (plain JSON). */
async function shaped(hook: ModelHook, raw: unknown, input: unknown, toolCallId: string): Promise<ModelOutput> {
  const out = hook ? await hook({ toolCallId, input, output: raw }) : { type: "json", value: raw };
  return JSON.parse(JSON.stringify(out)) as ModelOutput;
}

const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? [v] : []);

/**
 * The answer to a read, from the case's frozen state, as the model reads it;
 * null when nothing frozen answers it (the replay's stub then does).
 */
export async function answerRead(toolName: string, input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  if (!FROZEN_READS.has(toolName)) return null;
  switch (toolName) {
    case "get_theses":
      return theses(input, state, hook, toolCallId);
    case "get_stock_data":
      return stockData(input, state, hook, toolCallId);
    case "web_search":
      return search(input, state, hook, toolCallId);
    case "list_proposals":
      return proposals(input, state, hook, toolCallId);
    case "read_trade_results":
      return tradeResults(input, state, hook, toolCallId);
    default:
      return sameCall(toolName, input, state, hook, toolCallId);
  }
}

/** The run's reply to the same call. */
async function sameCall(toolName: string, input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const read = [...state.reads].reverse().find((r) => r.toolName === toolName && sameInput(r.input, input));
  return read ? shaped(hook, read.output, input, toolCallId) : null;
}

// ── get_theses: a cut, and the passed stocks a gain ───────────────────────────

/** Rows added to a reply after its hook: as JSON beside its rows, or as text after it. */
function withRows(out: ModelOutput, extra: { theses?: Row[]; passed?: Row[]; notRecorded?: string[] }): ModelOutput {
  const add = Object.fromEntries(Object.entries(extra).filter(([, v]) => v?.length)) as Row;
  if (!Object.keys(add).length) return out;
  if (typeof out.value === "string") return { ...out, value: `${out.value}\n\n${JSON.stringify(add)}` };
  const value = (out.value ?? {}) as Row;
  const data = (value.data ?? {}) as Row;
  return { ...out, value: { ...value, data: { ...data, ...add, theses: [...((data.theses as Row[] | undefined) ?? []), ...((add.theses as Row[] | undefined) ?? [])] } } };
}

async function theses(input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const asked = [...listOf(input.tickers).map((t) => t.toUpperCase()), ...listOf(input.ids)];
  const statuses = listOf(input.status).map((s) => s.toUpperCase());
  const passedAsked = statuses.some((s) => s === "PASSED" || s === "RETIRED");
  const passed = passedAsked ? await passedLines(state, asked, statuses) : null;
  if (!asked.length && !passed) return sameCall("get_theses", input, state, hook, toolCallId);
  const read = asked.filter((k) => state.rows.has(k));
  const sent = asked.filter((k) => !state.rows.has(k) && state.sentRows.has(k));
  const passedTickers = new Set((passed ?? []).map((p) => String(p.ticker)));
  const notRecorded = asked.filter((k) => !state.rows.has(k) && !state.sentRows.has(k) && !passedTickers.has(k));
  const raw = [...new Set(read.map((k) => state.rows.get(k)!))];
  const summary = [
    raw.length + sent.length ? `${raw.length + sent.length} stock${raw.length + sent.length === 1 ? "" : "s"} with its row, as the run had it.` : "",
    passed ? `${passed.length} stock${passed.length === 1 ? "" : "s"} passed on or dropped.` : "",
    notRecorded.length ? `${notRecorded.join(", ")}: no row of ${notRecorded.length === 1 ? "it" : "them"} was recorded in this case.` : "",
  ].filter(Boolean).join(" ");
  const out = await shaped(hook, { ok: true, ui: "thesis-card", summary, data: { count: raw.length, theses: raw }, sources: [] }, input, toolCallId);
  return withRows(out, { theses: [...new Set(sent.map((k) => state.sentRows.get(k)!))], ...(passed ? { passed } : {}), notRecorded });
}

/** Each stock passed on or dropped by the moment (its last status change then), with the last close it knew and the moves since. */
async function passedLines(state: FrozenState, tickers: string[], statuses: string[]): Promise<Row[] | null> {
  if (!state.asOf) return null;
  const list = passedAsOf(await state.asOf.statusChanges(), state.at).filter((p) => statuses.includes(p.status) && (!tickers.length || tickers.includes(p.ticker) || tickers.includes(p.thesisId)));
  if (!list.length) return [];
  const from = etDateOf(list.reduce((a, p) => (p.on < a ? p.on : a), state.at));
  const bars = await state.asOf.bars([...new Set(list.map((p) => p.ticker)), SPY], shiftDays(from, -7));
  const spy = bars.get(SPY) ?? [];
  return list.map((p) => {
    const b = bars.get(p.ticker) ?? [];
    const then = lastCloseAt(b, p.on);
    const now = lastCloseAt(b, state.at);
    return {
      ticker: p.ticker,
      thesis_id: p.thesisId,
      status: p.status,
      on: etDateOf(p.on),
      why: firstSentence(p.why),
      closeThen: then?.close ?? null,
      priceNow: now?.close ?? null,
      moveSince: then && now ? pct(now.close / then.close - 1) : null,
      spSince: pct(moveBetween(spy, p.on, state.at)),
    };
  });
}

/** The stocks whose last status change by the moment passed on or dropped them. */
export function passedAsOf(changes: readonly StatusChange[], at: Date): Passed[] {
  const last = new Map<string, StatusChange>();
  for (const c of [...changes].sort((a, b) => a.at.getTime() - b.at.getTime())) if (c.at <= at) last.set(c.thesisId, c);
  return [...last.values()]
    .filter((c): c is StatusChange & { to: "PASSED" | "RETIRED" } => c.to === "PASSED" || c.to === "RETIRED")
    .map((c) => ({ thesisId: c.thesisId, ticker: c.ticker.toUpperCase(), status: c.to, on: c.at, why: c.why }))
    .sort((a, b) => b.on.getTime() - a.on.getTime());
}

// ── get_stock_data and web_search: cuts ───────────────────────────────────────

const tickersOf = (input: Record<string, unknown>): string[] => [...listOf(input.tickers), ...listOf(input.ticker), ...listOf(input.symbol)].map((t) => t.toUpperCase());

/** Each ticker's data from the run's own reply on it, joined: text one after another, JSON as a list. */
async function stockData(input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const asked = [...new Set(tickersOf(input))];
  if (!asked.length) return null;
  const replies = await Promise.all(
    asked.map(async (t) => {
      const read = [...state.reads].reverse().find((r) => r.toolName === "get_stock_data" && tickersOf(r.input).length === 1 && tickersOf(r.input)[0] === t);
      return read ? { ticker: t, out: await shaped(hook, read.output, read.input, toolCallId) } : { ticker: t, out: null };
    }),
  );
  const found = replies.filter((r): r is { ticker: string; out: ModelOutput } => r.out != null);
  const notRecorded = replies.filter((r) => r.out == null).map((r) => r.ticker);
  if (!found.length) return null;
  if (found.length === 1 && !notRecorded.length) return found[0].out;
  const missing = notRecorded.length ? `${notRecorded.join(", ")}: no data on ${notRecorded.length === 1 ? "it" : "them"} was recorded in this case.` : "";
  if (found.every((r) => r.out.type === "text")) return { type: "text", value: [...found.map((r) => String(r.out.value)), missing].filter(Boolean).join("\n\n") };
  return { type: "json", value: { ok: true, summary: [`${found.length} stocks' data, as the run read each.`, missing].filter(Boolean).join(" "), data: { stocks: found.map((r) => r.out.value), ...(notRecorded.length ? { notRecorded } : {}) } } };
}

const queryOf = (input: Record<string, unknown>) => String(input.query ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** The run's reply to the same search, else its newest search on the same stock. */
async function search(input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const searches = state.reads.filter((r) => r.toolName === "web_search").reverse();
  const ticker = tickersOf(input)[0];
  const read = searches.find((r) => queryOf(r.input) === queryOf(input)) ?? (ticker ? searches.find((r) => tickersOf(r.input)[0] === ticker) : undefined);
  return read ? shaped(hook, read.output, read.input, toolCallId) : null;
}

// ── list_proposals and read_trade_results: gains ─────────────────────────────

const SPY = "SPY";
const pct = (x: number | null) => (x == null ? null : Math.round(x * 1000) / 10);
const shiftDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const firstSentence = (s: string | null) => (s ? (s.trim().match(/^.*?[.!?](?=\s|$)/)?.[0] ?? s.trim()) : null);
const dateOf = (v: unknown): Date | null => {
  const d = v instanceof Date ? v : typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
/** A `since`/`until` bound: a New York date (the whole day) or a moment. */
const bound = (v: unknown, end: boolean): Date | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? etInstant(v, end ? 24 * 60 - 1 : 0) : dateOf(v));

/** What the replay adds to a proposal: its price then, the last close at the moment, and the moves since. */
export interface PriceFacts {
  priceThen: number | null;
  priceThenIs: string | null;
  priceNow: number | null;
  priceNowOn: string | null;
  moveSince: number | null;
  spSince: number | null;
}

/** What a recorded proposal said as of its recording, not the case's moment: the line's price now stands for it. */
const STALE_POSITION = ["currentPrice", "priceIsLive", "unrealizedPnl", "unrealizedPnlPct"];

/**
 * A proposal's line as the replay gives it: the recorded proposal, its stale
 * prices dropped, with the facts the database gives as of the moment.
 * The replay's stand-in for the line PR 1 of the tools plan gives
 * `list_proposals` (docs/plans/TOOLS.md): when PR 1 builds the real line and
 * its S&P helper, this function becomes a call to them, so a case is never
 * scored against a shape the live tool doesn't send.
 */
export function proposalLine(p: Row, facts: PriceFacts): Row {
  const { wouldRealizePnl: _stale, ...rest } = p;
  const position = rest.position && typeof rest.position === "object" ? Object.fromEntries(Object.entries(rest.position as Row).filter(([k]) => !STALE_POSITION.includes(k))) : rest.position;
  return { ...rest, ...(position !== undefined ? { position } : {}), ...facts };
}

/** A closed trade's line as the replay gives it, with the S&P over its days: the stand-in for PR 1's, as `proposalLine`. */
export function tradeLine(t: Row, spOver: number | null): Row {
  return { ...t, spOver };
}

/**
 * Proposals filtered from the run's read of every proposal by the call's
 * filters, each with its price then, the last close at the moment, the move
 * since and the S&P since, from the database as of the moment.
 */
async function proposals(input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const base = [...state.reads].reverse().find((r) => r.toolName === "list_proposals" && r.input.status === "all");
  if (!base || !state.asOf) return sameCall("list_proposals", input, state, hook, toolCallId);
  const recorded = ((base.output as { data?: { proposals?: Row[]; more?: unknown } })?.data ?? {}) as { proposals?: Row[]; more?: unknown };
  // The run's read stopped at its own limit: there may be proposals it never saw.
  const capped = (typeof recorded.more === "number" && recorded.more > 0) || (typeof base.input.limit === "number" && (recorded.proposals?.length ?? 0) >= base.input.limit);
  const all = (recorded.proposals ?? []).filter((p) => (dateOf(p.proposedAt) ?? state.at) <= state.at);
  const status = typeof input.status === "string" ? input.status : "AWAITING_APPROVAL";
  const since = bound(input.since, false);
  const until = bound(input.until, true);
  const kept = all.filter((p) => {
    const at = dateOf(p.proposedAt);
    const pos = (p.position ?? {}) as Row;
    return (
      (status === "all" || p.status === status) &&
      (input.intent == null || p.intent === input.intent) &&
      (input.ticker == null || p.symbol === String(input.ticker).toUpperCase()) &&
      (input.analyst_id == null || pos.analystId === input.analyst_id) &&
      (input.environment == null || p.environment === input.environment) &&
      (!since || (at != null && at >= since)) &&
      (!until || (at != null && at <= until))
    );
  });
  const limit = typeof input.limit === "number" ? input.limit : 50;
  const shown = kept.slice(0, limit);
  const prices = await state.asOf.proposedPrices(shown.map((p) => String(p.orderId)));
  const oldest = shown.reduce((a, p) => { const d = dateOf(p.proposedAt); return d && d < a ? d : a; }, state.at);
  const bars = await state.asOf.bars([...new Set(shown.map((p) => String(p.symbol))), SPY], shiftDays(etDateOf(oldest), -7));
  const spy = bars.get(SPY) ?? [];
  const lines = shown.map((p) => {
    const at = dateOf(p.proposedAt) ?? state.at;
    const b = bars.get(String(p.symbol)) ?? [];
    const proposed = prices.get(String(p.orderId)) ?? null;
    // The last close the proposal could have known, the S&P's own rule, when its price wasn't saved.
    const knew = lastCloseAt(b, at);
    const priceThen = proposed ?? knew?.close ?? null;
    const now = lastCloseAt(b, state.at);
    return proposalLine(p, {
      priceThen,
      priceThenIs: proposed != null ? "the proposal price" : priceThen != null ? "the last close before it; the proposal price wasn't saved" : null,
      priceNow: now?.close ?? null,
      priceNowOn: now?.date ?? null,
      moveSince: priceThen && now ? pct(now.close / priceThen - 1) : null,
      spSince: pct(moveBetween(spy, at, state.at)),
    });
  });
  const more = kept.length - shown.length;
  const tail = more > 0 ? `; ${more}${capped ? " or more" : ""} more` : capped ? `; the run's read stopped at ${recorded.proposals?.length}, so there may be more` : "";
  const summary = `${lines.length} proposal${lines.length === 1 ? "" : "s"} (${status})${tail}.`;
  return shaped(hook, { ok: true, ui: "tool-ui", summary, data: { status, proposals: lines, ...(more > 0 ? { more } : {}) }, sources: [] }, input, toolCallId);
}

/** The run's read of the closed trades (the same call's, else its newest), its trades filtered by the call's, each with the S&P over its days. */
async function tradeResults(input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const reads = [...state.reads].reverse().filter((r) => r.toolName === "read_trade_results");
  const base = reads.find((r) => sameInput(r.input, input)) ?? reads[0];
  if (!base) return null;
  if (!state.asOf) return sameInput(base.input, input) ? shaped(hook, base.output, input, toolCallId) : null;
  const out = (base.output ?? {}) as { summary?: string; data?: { items?: Array<Row>; results?: Row } };
  const results = (out.data?.results ?? {}) as Row & { recent?: Row[] };
  const since = typeof input.days === "number" ? new Date(state.at.getTime() - input.days * 86_400_000) : null;
  const recent = (results.recent ?? [])
    .filter((t) => (input.analyst == null || String(t.analyst).toLowerCase() === String(input.analyst).toLowerCase()) && (!since || (dateOf(t.closedAt) ?? state.at) >= since))
    .slice(0, typeof input.limit === "number" ? input.limit : undefined);
  const opened = (t: Row) => new Date((dateOf(t.closedAt) ?? state.at).getTime() - Number(t.daysHeld ?? 0) * 86_400_000);
  const oldest = recent.reduce((a, t) => (opened(t) < a ? opened(t) : a), state.at);
  const spy = (await state.asOf.bars([SPY], shiftDays(etDateOf(oldest), -7))).get(SPY) ?? [];
  const lines: Row[] = recent.map((t) => tradeLine(t, pct(moveBetween(spy, opened(t), dateOf(t.closedAt) ?? state.at))));
  const symbols = new Set(lines.map((t) => String(t.symbol)));
  const items = (out.data?.items ?? []).filter((i) => i.kind !== "ticker" || symbols.has(String(i.ticker)));
  // The run's totals are of every trade it read: kept only when the call's filters kept every one, so the two agree.
  if (lines.length === (results.recent ?? []).length) return shaped(hook, { ...out, data: { ...out.data, items, results: { ...results, recent: lines } } }, input, toolCallId);
  const summary = `${lines.length} closed trade${lines.length === 1 ? "" : "s"}${input.analyst ? ` by ${input.analyst}` : ""}${since ? ` in the last ${input.days} days` : ""}, from the run's read of ${(results.recent ?? []).length}.`;
  return shaped(hook, { ...out, summary, data: { ...out.data, items, results: { recent: lines } } }, input, toolCallId);
}
