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
 *   the database says as of the case's moment added. A proposal: filtered
 *   from the run's read of every proposal, its facts in today's shape
 *   (./todays-words.ts) with its prices as of the moment
 *   (`proposalPrices`), through the tool's own hook, so the model reads the
 *   line the live tool writes (lib/agent/proposal-line.ts); the price now is
 *   the last close at the moment. A sold position (recorded as a closed
 *   trade, `read_trade_results` or get_trades at CLOSED, before get_positions
 *   took them): the S&P over its days (`spMove`), its row get_positions' in
 *   the position writer's words (lib/agent/position-line.ts). A stock passed on or dropped by the
 *   moment: when, why, the last close before it and the moves since, as
 *   facts through the tool's own hook, so the model reads the line the live
 *   tool writes (lib/agent/passed-line.ts).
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
import { etDateOf } from "@/lib/market-data/intraday-window";
import { dayBound, proposalPrices, proposalsHeader, proposedOn, type PriceNow, type ProposalFacts } from "@/lib/agent/proposal-line";
import { passedPrices, type PassedFacts } from "@/lib/agent/passed-line";
import { getThesesDataToday, listProposalsToday, proposalsToday } from "./todays-words";
import { rowText } from "@/lib/agent/row-for-model";
import type { PositionRowFacts } from "@/lib/agent/position-line";
import { reasonName } from "@/lib/performance/setup-scorecard";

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
  retiredReason: string | null;
  analyst: string | null;
}

/** One status change on a stock, as its Activity keeps it (ThesisUpdate). */
export interface StatusChange {
  thesisId: string;
  ticker: string;
  at: Date;
  to: string;
  why: string | null;
  /** A retirement's reason (SOLD, REPLACED, DROPPED), when the change kept it. */
  retiredReason?: string | null;
  /** The stock's analyst, by name. */
  analyst?: string | null;
}

/** The database, read for the case's account as of its moment (./frozen-reads-load.ts). */
export interface AsOf {
  /** Each order's facts the line reads that an old reply didn't keep, by its id: its proposal price (none before Nov 14), when it was proposed and answered, and its fill. */
  orders(orderIds: string[]): Promise<Map<string, OrderAsOf>>;
  /** Each ticker's stored daily bars from a New York date on, ascending. */
  bars(tickers: string[], from: string): Promise<Map<string, DayBar[]>>;
  /** Every status change on the account's stocks up to the moment, oldest first. */
  statusChanges(): Promise<StatusChange[]>;
}

/** An order's facts as the database keeps them (`answeredAt` from lib/thesis/activity-feed.ts). */
export type OrderAsOf = Pick<ProposalFacts, "proposedPrice" | "proposedAt" | "answeredAt" | "filledPrice" | "filledAt">;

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
  /** The run's own analyst, by name; null on a run with none (the account's, the chat's). Its reads are its own stocks, as the live tool's. */
  analyst: string | null;
}

/** What the model reads of a tool's reply. */
export interface ModelOutput {
  type: string;
  value: unknown;
}

/** A tool's model hook (`forModel`, as the SDK calls it). */
export type ModelHook = ((o: { toolCallId: string; input: unknown; output: unknown }) => unknown) | undefined;

/**
 * The reads a replay answers from the frozen state. Every other tool is a write or acts, and gets the stub.
 * get_earnings_data was merged into get_stock_data on Dec 10 (docs/plans/TOOLS.md §2): a run's recorded read of
 * it is kept, and answers get_stock_data for its stock beside the run's read of the stock's data. get_stock_data,
 * the screen, the movers and the calendar are get_stocks since ER-150: a read of named stocks is answered from the
 * run's reads of each stock's data, any other from the same call.
 */
export const FROZEN_READS: ReadonlySet<string> = new Set([
  "get_theses", "get_stocks", "get_stock_data", "web_search", "get_sec_filings", "get_earnings_data", "get_trades", "list_proposals", "read_trade_results", "get_positions",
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

/**
 * The rows a first message sent as text (rowText, lib/agent/row-for-model.ts): each "### " heading with an "id: "
 * line under it, to the next heading. Each is kept as it was sent: its stock line, its id and its text.
 */
function textRowsIn(text: string): Row[] {
  const out: Row[] = [];
  for (const block of text.split(/\n(?=#{2,3} )/)) {
    if (!block.startsWith("### ")) continue;
    const id = /^id: (\S+)$/m.exec(block)?.[1];
    if (!id) continue;
    out.push({ stock: block.slice(4, block.indexOf("\n") < 0 ? undefined : block.indexOf("\n")).trim(), id, text: block.trimEnd() });
  }
  return out;
}

/** The rows a fact sent in a first message holds (a book read, or one stock's row), as the model was sent them. */
export function rowsSentIn(text: string): Row[] {
  const asText = textRowsIn(text);
  if (asText.length) return asText;
  // A first message recorded before rows were text: the JSON starts a line after the fact's heading and summary, and runs to its end.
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
export function frozenState(o: { at: Date; reads: RecordedRead[]; sent?: ReadonlyArray<string | null | undefined>; asOf?: AsOf | null; analyst?: string | null }): FrozenState {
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
  return { at: o.at, reads: o.reads, rows, sentRows, asOf: o.asOf ?? null, analyst: o.analyst ?? null };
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
    // A recorded read of a stock's data is kept as its run read it: today's hook writes get_stocks' text, not that.
    case "get_stocks":
      return tickersOf(input).length ? stockData(input, state, undefined, toolCallId) : sameCall(toolName, input, state, hook, toolCallId);
    case "web_search":
      return search(input, state, hook, toolCallId);
    // ER-150: list_proposals is get_trades; a case recorded under it still answers it.
    case "get_trades":
      return proposals(input, state, hook, toolCallId);
    // Positions design, PR 4: the closed trades (read_trade_results, get_trades at CLOSED) are get_positions' sold ones.
    case "get_positions":
      return (await sameCall(toolName, input, state, hook, toolCallId)) ?? (input.status === "open" || input.group ? null : soldPositions(input, state, hook, toolCallId));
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

/** Rows added to a reply after its hook: as JSON beside its rows, or as text after it (each as it was sent, or rowText). */
function withRows(out: ModelOutput, extra: { theses?: Row[]; notRecorded?: string[] }): ModelOutput {
  const add = Object.fromEntries(Object.entries(extra).filter(([, v]) => v?.length)) as Row;
  if (!Object.keys(add).length) return out;
  // As text, the rows; the stocks not recorded are the reply's summary's.
  if (typeof out.value === "string") {
    const rows = (extra.theses ?? []).map((r) => (typeof r.text === "string" ? r.text : rowText(r)));
    return rows.length ? { ...out, value: `${out.value}\n\n${rows.join("\n\n")}` } : out;
  }
  const value = (out.value ?? {}) as Row;
  const data = (value.data ?? {}) as Row;
  return { ...out, value: { ...value, data: { ...data, ...add, theses: [...((data.theses as Row[] | undefined) ?? []), ...((add.theses as Row[] | undefined) ?? [])] } } };
}

async function theses(input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const asked = [...listOf(input.tickers).map((t) => t.toUpperCase()), ...listOf(input.ids)];
  const statuses = listOf(input.status).map((s) => s.toUpperCase());
  const passedAsked = statuses.some((s) => s === "PASSED" || s === "RETIRED");
  const passed = passedAsked ? await passedFacts(state, asked, statuses, input) : null;
  if (!asked.length && !passed) return sameCall("get_theses", input, state, hook, toolCallId);
  const read = asked.filter((k) => state.rows.has(k));
  const sent = asked.filter((k) => !state.rows.has(k) && state.sentRows.has(k));
  const passedKeys = new Set((passed?.lines ?? []).flatMap((p) => [p.ticker, p.thesisId]));
  const notRecorded = asked.filter((k) => !state.rows.has(k) && !state.sentRows.has(k) && !passedKeys.has(k));
  const raw = [...new Set(read.map((k) => state.rows.get(k)!))];
  const summary = [
    raw.length + sent.length ? `${raw.length + sent.length} stock${raw.length + sent.length === 1 ? "" : "s"} with its row, as the run had it.` : "",
    notRecorded.length ? `${notRecorded.join(", ")}: no row of ${notRecorded.length === 1 ? "it" : "them"} was recorded in this case.` : "",
  ].filter(Boolean).join(" ");
  const data = { count: raw.length, theses: raw, ...(passed ? { passed: passed.lines, passed_more: passed.more } : {}) };
  const out = await shaped(hook, { ok: true, ui: "thesis-card", summary, data, sources: [] }, input, toolCallId);
  return withRows(out, { theses: [...new Set(sent.map((k) => state.sentRows.get(k)!))], notRecorded });
}

/**
 * Each stock passed on or dropped by the moment (its last status change then, the date the live read keeps too:
 * `endedOn`, lib/agent/passed-line.ts), the facts its line is written from: the last close it knew, and the last
 * close at the moment as the price now. The run's own analyst's, or the one the read names; newest first, at the
 * read's limit (as the live tool's: 25 on one analyst's list, else 50), with how many more.
 */
async function passedFacts(state: FrozenState, tickers: string[], statuses: string[], input: Record<string, unknown>): Promise<{ lines: PassedFacts[]; more: number } | null> {
  if (!state.asOf) return null;
  const since = dayBound(typeof input.since === "string" ? input.since : undefined, false);
  const analyst = typeof input.analyst === "string" ? input.analyst : state.analyst;
  const all = passedAsOf(await state.asOf.statusChanges(), state.at).filter(
    (p) =>
      statuses.includes(p.status) &&
      (!tickers.length || tickers.includes(p.ticker) || tickers.includes(p.thesisId)) &&
      (!since || p.on >= since) &&
      (!analyst || p.analyst?.toLowerCase() === analyst.toLowerCase()),
  );
  const list = all.slice(0, Math.min(typeof input.limit === "number" ? input.limit : analyst ? 25 : 50, 50));
  if (!list.length) return { lines: [], more: all.length };
  const from = etDateOf(list.reduce((a, p) => (p.on < a ? p.on : a), state.at));
  const bars = await state.asOf.bars([...new Set(list.map((p) => p.ticker)), SPY], shiftDays(from, -7));
  const spy = bars.get(SPY) ?? [];
  // The price now is the last close the moment knew.
  const nowOf = (b: readonly DayBar[]): PriceNow | null => { const c = lastCloseAt(b, state.at); return c ? { price: c.close, close: c.date } : null; };
  const spyNow = nowOf(spy)?.price ?? null;
  const lines = list.map((p): PassedFacts => {
    const b = bars.get(p.ticker) ?? [];
    return { thesisId: p.thesisId, ticker: p.ticker, status: p.status, retiredReason: p.retiredReason, on: p.on.toISOString(), why: p.why, analyst: p.analyst, ...passedPrices(p.on, b, spy, nowOf(b), spyNow) };
  });
  return { lines, more: all.length - lines.length };
}

/** The stocks whose last status change by the moment passed on or dropped them. */
export function passedAsOf(changes: readonly StatusChange[], at: Date): Passed[] {
  const last = new Map<string, StatusChange>();
  for (const c of [...changes].sort((a, b) => a.at.getTime() - b.at.getTime())) if (c.at <= at) last.set(c.thesisId, c);
  return [...last.values()]
    .filter((c): c is StatusChange & { to: "PASSED" | "RETIRED" } => c.to === "PASSED" || c.to === "RETIRED")
    .map((c) => ({ thesisId: c.thesisId, ticker: c.ticker.toUpperCase(), status: c.to, on: c.at, why: c.why, retiredReason: c.retiredReason ?? null, analyst: c.analyst ?? null }))
    .sort((a, b) => b.on.getTime() - a.on.getTime());
}

// ── get_stock_data and web_search: cuts ───────────────────────────────────────

const tickersOf = (input: Record<string, unknown>): string[] => [...listOf(input.tickers), ...listOf(input.ticker), ...listOf(input.symbol)].map((t) => t.toUpperCase());

/** One stock's part of a get_stock_data text reply: from its heading ("# $MU (…") to the next stock's. */
function stockBlock(text: string, ticker: string): string | null {
  const blocks = text.split(/\n\n(?=# \$)/);
  return blocks.find((b) => b.startsWith(`# $${ticker} (`) || b.startsWith(`# $${ticker}\n`)) ?? null;
}

/**
 * A stock's data from the run's own replies on it: its newest read of the stock's data (its part of a read of
 * several, from a text reply), and its read of the reports when the run made one before they were merged.
 */
async function repliesOn(t: string, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput[]> {
  const reads = [...state.reads].reverse();
  const out: ModelOutput[] = [];
  for (const r of reads) {
    if ((r.toolName !== "get_stock_data" && r.toolName !== "get_stocks") || !tickersOf(r.input).includes(t)) continue;
    if (typeof r.output === "string") {
      const block = tickersOf(r.input).length === 1 ? r.output : stockBlock(r.output, t);
      if (block) {
        out.push({ type: "text", value: block });
        break;
      }
    } else if (tickersOf(r.input).length === 1) {
      out.push(await shaped(hook, r.output, r.input, toolCallId));
      break;
    }
  }
  const reports = reads.find((r) => r.toolName === "get_earnings_data" && tickersOf(r.input)[0] === t);
  if (reports) out.push(JSON.parse(JSON.stringify({ type: typeof reports.output === "string" ? "text" : "json", value: reports.output })) as ModelOutput);
  return out;
}

/** Each ticker's data from the run's own replies on it, joined: text one after another, JSON as a list. */
async function stockData(input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const asked = [...new Set(tickersOf(input))];
  if (!asked.length) return null;
  const replies = await Promise.all(asked.map(async (t) => ({ ticker: t, outs: await repliesOn(t, state, hook, toolCallId) })));
  const found = replies.flatMap((r) => r.outs.map((out) => ({ ticker: r.ticker, out })));
  const notRecorded = replies.filter((r) => r.outs.length === 0).map((r) => r.ticker);
  if (!found.length) return null;
  if (found.length === 1 && !notRecorded.length) return found[0].out;
  const missing = notRecorded.length ? `${notRecorded.join(", ")}: no data on ${notRecorded.length === 1 ? "it" : "them"} was recorded in this case.` : "";
  if (found.every((r) => r.out.type === "text")) return { type: "text", value: [...found.map((r) => String(r.out.value)), missing].filter(Boolean).join("\n\n") };
  return { type: "json", value: { ok: true, summary: [`${replies.length - notRecorded.length} stocks' data, as the run read each.`, missing].filter(Boolean).join(" "), data: { stocks: found.map((r) => r.out.value), ...(notRecorded.length ? { notRecorded } : {}) } } };
}

const queryOf = (input: Record<string, unknown>) => String(input.query ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** The run's reply to the same search, else its newest search on the same stock. */
async function search(input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const searches = state.reads.filter((r) => r.toolName === "web_search").reverse();
  const ticker = tickersOf(input)[0];
  const read = searches.find((r) => queryOf(r.input) === queryOf(input)) ?? (ticker ? searches.find((r) => tickersOf(r.input)[0] === ticker) : undefined);
  return read ? shaped(hook, read.output, read.input, toolCallId) : null;
}

// ── get_trades (recorded as list_proposals and read_trade_results): gains ──────

/** A recorded read of proposals: list_proposals, or get_trades at any stage but CLOSED. */
const isProposalsRead = (r: RecordedRead) => r.toolName === "list_proposals" || (r.toolName === "get_trades" && r.input.stage !== "CLOSED");
/** A recorded read of the closed trades, before get_positions: read_trade_results, or get_trades at CLOSED. */
const isClosedRead = (r: RecordedRead) => r.toolName === "read_trade_results" || (r.toolName === "get_trades" && r.input.stage === "CLOSED");
/** Where a recorded or today's call asks to stand: get_trades' stage, list_proposals' status. */
const stageOf = (input: Record<string, unknown>): string | null => (typeof input.stage === "string" ? input.stage : typeof input.status === "string" ? input.status : null);

const SPY = "SPY";
const shiftDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dateOf = (v: unknown): Date | null => {
  const d = v instanceof Date ? v : typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

/**
 * Proposals filtered from the run's read of every proposal by the call's
 * filters, each with its price then (`Order.proposedPrice`, else the last
 * close before it), when it was answered and its fill (none after the
 * moment), the last close at the moment, and the S&P since, from the
 * database as of the moment, written by the tool's own hook. A cancel order
 * is no proposal.
 */
async function proposals(input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const reads = [...state.reads].reverse().filter(isProposalsRead);
  const base = reads.find((r) => stageOf(r.input) === "all");
  if (!base || !state.asOf) {
    // The run's reply to the same call, in today's shape.
    const same = reads.find((r) => sameInput(r.input, input));
    const out = (same?.output ?? null) as Row | null;
    return same && out ? shaped(hook, listProposalsToday(out), input, toolCallId) : null;
  }
  const all = proposalsToday(((base.output as { data?: Row } | null)?.data ?? {}) as Row).filter((p) => p.intent !== "CANCEL" && (dateOf(p.createdAt) ?? state.at) <= state.at)
    // Newest first, as the tool lists them.
    .sort((x, y) => (dateOf(y.createdAt)?.getTime() ?? 0) - (dateOf(x.createdAt)?.getTime() ?? 0));
  const status = stageOf(input) ?? "AWAITING_APPROVAL";
  // An analyst by id (list_proposals' analyst_id) or, today, by its name or id.
  const analyst = typeof input.analyst === "string" ? input.analyst.toLowerCase() : null;
  const since = dayBound(typeof input.since === "string" ? input.since : undefined, false);
  const until = dayBound(typeof input.until === "string" ? input.until : undefined, true);
  const kept = all.filter((p) => {
    const at = dateOf(proposedOn(p));
    return (
      (status === "all" || p.status === status) &&
      (input.intent == null || p.intent === input.intent) &&
      (input.ticker == null || p.symbol === String(input.ticker).toUpperCase()) &&
      (input.analyst_id == null || p.analystId === input.analyst_id) &&
      (analyst == null || String(p.analystId ?? "").toLowerCase() === analyst || String(p.analyst ?? "").toLowerCase() === analyst) &&
      (!since || (at != null && at >= since)) &&
      (!until || (at != null && at <= until))
    );
  });
  const limit = typeof input.limit === "number" ? input.limit : 50;
  const shown = kept.slice(0, limit);
  const db = await state.asOf.orders(shown.map((p) => p.id));
  // Nothing after the moment: an answer or a fill that came later is not read.
  const known = (iso: string | null | undefined) => (iso && (dateOf(iso) ?? state.at) <= state.at ? iso : null);
  const oldest = shown.reduce((a, p) => { const d = dateOf(proposedOn(p)); return d && d < a ? d : a; }, state.at);
  const bars = await state.asOf.bars([...new Set(shown.map((p) => p.symbol)), SPY], shiftDays(etDateOf(oldest), -7));
  const spy = bars.get(SPY) ?? [];
  // The price now is the last close the moment knew.
  const nowOf = (b: readonly DayBar[]): PriceNow | null => { const c = lastCloseAt(b, state.at); return c ? { price: c.close, close: c.date } : null; };
  const spyNow = nowOf(spy)?.price ?? null;
  const facts: ProposalFacts[] = shown.map((p) => {
    const b = bars.get(p.symbol) ?? [];
    const o = db.get(p.id);
    // Its status is the run's read, as of the moment: only a filled one has a fill, only an answered one an answer.
    const filled = p.status === "FILLED";
    const q: ProposalFacts = {
      ...p,
      proposedPrice: o?.proposedPrice ?? p.proposedPrice,
      proposedAt: o?.proposedAt ?? p.proposedAt ?? null,
      answeredAt: p.status === "AWAITING_APPROVAL" ? null : known(o?.answeredAt ?? p.answeredAt),
      filledPrice: filled ? (o?.filledPrice ?? p.filledPrice) : null,
      filledAt: filled ? known(o?.filledAt ?? p.filledAt) : null,
    };
    const at = dateOf(proposedOn(q)) ?? state.at;
    // The S&P over the same days as the move: from the fill once filled.
    return { ...q, ...proposalPrices(at, b, spy, nowOf(b), spyNow, (q.filledPrice != null ? dateOf(q.filledAt) : null) ?? at) };
  });
  const more = kept.length - shown.length;
  return shaped(hook, { ok: true, ui: "tool-ui", summary: proposalsHeader(facts.length, status, more), data: { status, proposals: facts, more }, sources: [] }, input, toolCallId);
}

/** A recorded closed trade as get_positions' sold row: what the old read kept (no shares, no id), in today's facts. */
function soldRowOf(t: Row, opened: Date, spMove: number | null): PositionRowFacts {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    id: "",
    symbol: String(t.symbol ?? "?"),
    status: "sold",
    analyst: String(t.analyst ?? ""),
    playbook: String(t.setup ?? "none"),
    direction: String(t.direction ?? "LONG"),
    quantity: null,
    avgCost: num(t.entry) ?? 0,
    openedAt: opened,
    closedAt: dateOf(t.closedAt),
    price: null,
    dayPct: null,
    equity: null,
    peakPrice: null,
    closePrice: num(t.close),
    realizedPnl: num(t.realizedPnl),
    cost: null,
    r: num(t.r),
    spMove,
    giveBackPts: null,
    closeReason: typeof t.closeReason === "string" ? reasonName(t.closeReason) : null,
  };
}

/**
 * get_positions' sold ones from the run's read of the closed trades (the same call's, else its newest): its trades
 * filtered by the call's, each with the S&P over its days, as get_positions' rows through its hook.
 */
async function soldPositions(input: Record<string, unknown>, state: FrozenState, hook: ModelHook, toolCallId: string): Promise<ModelOutput | null> {
  const reads = [...state.reads].reverse().filter(isClosedRead);
  const base = reads[0];
  if (!base) return null;
  const out = (base.output ?? {}) as { summary?: string; data?: { results?: Row } };
  const results = (out.data?.results ?? {}) as Row & { recent?: Row[] };
  const since = dayBound(typeof input.since === "string" ? input.since : undefined, false);
  const recent = (results.recent ?? [])
    .filter((t) => (input.analyst == null || String(t.analyst).toLowerCase() === String(input.analyst).toLowerCase()) && (!since || (dateOf(t.closedAt) ?? state.at) >= since))
    .slice(0, typeof input.limit === "number" ? input.limit : undefined);
  // A trade read before Dec 10 kept no buy date: its close less its days held.
  const opened = (t: Row) => dateOf(t.openedAt) ?? new Date((dateOf(t.closedAt) ?? state.at).getTime() - Number(t.daysHeld ?? 0) * 86_400_000);
  const oldest = recent.reduce((a, t) => (opened(t) < a ? opened(t) : a), state.at);
  const spy = state.asOf ? ((await state.asOf.bars([SPY], shiftDays(etDateOf(oldest), -7))).get(SPY) ?? []) : [];
  const rows = recent.map((t) => soldRowOf(t, opened(t), spy.length ? moveBetween(spy, opened(t), dateOf(t.closedAt) ?? state.at) : null));
  // The run's totals are of every trade it read: kept only when the call's filters kept every one, so the two agree.
  const header =
    rows.length === (results.recent ?? []).length && out.summary
      ? out.summary
      : `${rows.length} position${rows.length === 1 ? "" : "s"} sold${input.analyst ? ` by ${input.analyst}` : ""}${since ? ` since ${input.since}` : ""}, from the run's read of ${(results.recent ?? []).length}.`;
  const data = { items: [], header, rows, groups: [], detail: "line", asOf: state.at.toISOString() };
  return shaped(hook, { ok: true, ui: "tool-ui", summary: header, data, sources: [] }, input, toolCallId);
}
