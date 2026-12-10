/**
 * hero-case-from-run.ts — cut one decision out of a real run into a case
 * file for scripts/hero-case.ts (docs/plans/AGENT_ARCHITECTURE.md, step 2).
 *
 *   npx tsx --env-file=.env.local scripts/hero-case-from-run.ts <runId> <TICKER> <case-name> [--at <tool>]
 *
 * The recorded conversation is kept up to the model's first decision on the
 * stock: the first assistant turn that updates, trades or dispatches on it,
 * or with `--at`, the first such turn that calls that tool (a note after a sale).
 * That turn is what the replay asks the model for again. The system prompt
 * is NOT stored: hero-case.ts rebuilds it with today's code from the
 * `promptArgs` written here, so a text change shows up in the replay.
 *
 * For a morning run the prompt inputs are the analyst as it is today and the
 * account as it is today (the stock rows the run read are in the recorded
 * conversation, which is what the decision rests on). For a trigger run the
 * stock's details are read as they are today; the fired trigger is looked up
 * by the id the run recorded, and a trigger removed since is reported so the
 * case can be finished by hand. Both keep `sentFacts`: the facts the run was
 * sent in its first message, word for word from its saved request, which the
 * replay sends in place of today's (lib/agent/yardstick/day-facts.ts).
 * `what`, `lookFor` and `expect` are left for the person writing the case.
 *
 *   npx tsx --env-file=.env.local scripts/hero-case-from-run.ts --sent-facts <case-name>...
 *
 * puts `sentFacts` on cases cut before it was kept, from each one's
 * `source.runId`. Read-only on the database.
 *
 * A chat with no analyst selected has no stock decision to cut before: give
 * `-` for the ticker and the conversation is cut before the model's first
 * turn, so the case replays its answer to the opening question.
 *
 * A Portfolio Manager, look back or Market Reviewer run (give `-` for the
 * ticker) is cut at its start: the case is its whole run (accountRun, below).
 *
 * Every case keeps the reads its run made after the cut, each call's input
 * and its reply (`dayReads.replies`): with the reads in its conversation,
 * they are what the replay answers a read with (lib/agent/yardstick/frozen-reads.ts).
 * A morning case also keeps its book's read, raw (`promptArgs.book`, read at
 * the cut as the run's loader reads it), so a rebuild writes the book at
 * today's depths: from Dec 5 the book is in the first message, not a read.
 *
 * The repo is public: a case not named local-* is written with made-up
 * account figures and none of the owner's own words (caseToWrite,
 * lib/agent/yardstick/made-up-account.ts). Name a case local-* to keep the
 * account as it was; it is never committed.
 */
import { readFileSync, writeFileSync } from "fs";
import { prisma } from "@/lib/prisma";
import type { ModelMessage } from "ai";
import { buildRunInput } from "@/lib/agent/run-input";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getDailyBars } from "@/lib/alpaca";
import { sessionDay, watchedIn, type WatchMove } from "@/lib/agent/book";
import { getWatchlistSymbols } from "@/lib/agent/watchlist-symbols";
import { BRIEF_FIELDS } from "@/lib/agent/analyst-brief";
import { createResearchTools } from "@/lib/agent/tools";
import { loadLevelSources, resolveThesisLadder } from "@/lib/agent/triggers/load-levels";
import { loadExistingThesis, loadWriterAnalyst } from "@/lib/agent/run-thesis-writer";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { factsSentFirst, REQUEST_ROLE, type RequestRecord } from "@/lib/agent/run-requests";
import type { DayFacts } from "@/lib/agent/yardstick/day-facts";
import { caseToWrite } from "@/lib/agent/yardstick/made-up-account";
import { bookTickers, inTodaysNames, snapshotOf, weekAsOf, type AccountAgent, type Holding, type Waiting } from "@/lib/agent/yardstick/account-cases";
import { PORTFOLIO_MANAGER } from "@/lib/agent/engine/agents/portfolio-manager";
import { MARKET_REVIEWER } from "@/lib/agent/engine/agents/market-reviewer";
import { openingOf, PIECE_OF } from "@/lib/agent/engine/engine";
import type { ContextId, SentPartManifest } from "@/lib/agent/engine/types";
import { FACTS } from "@/lib/agent/context";
import { once, type ContextRun } from "@/lib/agent/context/fact";
import { analystRoomLines } from "@/lib/agent/analyst-scope";
import { analystsText } from "@/lib/agent/system-prompts/chat";
import { LOOK_BACK } from "@/lib/agent/engine/agents/look-back";
import { readsIn } from "@/lib/agent/yardstick/frozen-reads";
import { BOOK_READ } from "@/lib/agent/context/the-book";
import { BOOK_CALL_ID } from "@/lib/agent/book-card";
import type { SlotRow } from "@/lib/agent/slots";

// The one-job tools since 2026-11-18 decide too, beside the old ones a case recorded before.
const DECIDING = new Set([
  "update_thesis", "place_trade", "close_position", "manage_position", "dispatch_thesis_research",
  "write_note", "edit_triggers", "set_conviction", "set_catalyst_date", "sell", "add", "stop_watching", "watch_again", "pass_on_stock", "withdraw_trade",
]);

type Part = { type: string; toolName?: string; input?: Record<string, unknown>; text?: string };
type Msg = { role: string; content: Part[] | string };

function mentions(part: Part, ticker: string, thesisId: string | null, ownStock: boolean): boolean {
  const a = part.input ?? {};
  // A trigger run's calls are on its own stock: code fills the thesis and ticker.
  if (ownStock && a.thesis_id == null && a.ticker == null && a.symbol == null) return true;
  const t = String(a.ticker ?? a.symbol ?? "").toUpperCase();
  return t === ticker || (thesisId != null && a.thesis_id === thesisId);
}

/** The facts a run was sent in its first message, from its saved request; null for a run that kept no named parts. */
async function sentFactsOf(runId: string): Promise<DayFacts | null> {
  const rows = await prisma.runMessage.findMany({ where: { runId, role: REQUEST_ROLE }, orderBy: { createdAt: "asc" }, select: { content: true } });
  for (const row of rows) {
    const facts = factsSentFirst(JSON.parse(row.content) as RequestRecord);
    if (facts && Object.keys(facts).length) return facts;
  }
  return null;
}

/** `--sent-facts`: each named case gets the facts its run was sent, when the run kept them. */
async function addSentFacts(names: string[]) {
  for (const name of names) {
    const file = `scripts/hero-cases/${name}.json`;
    const c = JSON.parse(readFileSync(file, "utf8")) as { mode: string; source?: { runId?: string }; sentFacts?: DayFacts; accountFigures?: string };
    if (c.mode !== "tactical" && c.mode !== "research-run") { console.log(`${name}: a ${c.mode} case; only trigger and morning cases read the day's facts`); continue; }
    // Its figures were made up by a factor kept nowhere: the day's facts would be made up by another, and the case would disagree with itself.
    if (c.accountFigures) { console.log(`${name}: its account figures are made up; cut it again from its run instead`); continue; }
    if (!c.source?.runId) { console.log(`${name}: no source.runId`); continue; }
    const facts = await sentFactsOf(c.source.runId);
    if (!facts) { console.log(`${name}: its run kept no named parts; its facts stay as it was cut`); continue; }
    // Kept just before `source`, as a cut writes it.
    const out = Object.fromEntries(Object.entries(c).filter(([k]) => k !== "sentFacts").flatMap(([k, v]) => (k === "source" ? [["sentFacts", facts], [k, v]] : [[k, v]])));
    writeFileSync(file, caseJson(caseToWrite(name, out)));
    console.log(`${name}: ${Object.keys(facts).join(", ")}`);
  }
}

async function main() {
  if (process.argv[2] === "--sent-facts") return addSentFacts(process.argv.slice(3));
  const [runId, tickerArg, name, flag, atTool] = process.argv.slice(2);
  if (!runId || !tickerArg || !name || (flag && (flag !== "--at" || !atTool))) throw new Error("usage: hero-case-from-run.ts <runId> <TICKER|-> <case-name> [--at <tool>]");
  const ticker = tickerArg.toUpperCase();
  const run = await prisma.researchRun.findUniqueOrThrow({ where: { id: runId }, select: { mode: true, parameters: true, agentConfigId: true, userId: true, accountId: true, startedAt: true, environment: true } });
  if (run.mode === "PORTFOLIO_MANAGER" || run.mode === "MARKET_REVIEWER" || run.mode === "LOOK_BACK") return accountRun(runId, run, name);
  const thread = await prisma.runMessage.findFirst({ where: { runId, role: "thread" }, select: { content: true } });
  if (!thread) throw new Error("no saved conversation on this run");
  const messages = JSON.parse(thread.content) as Msg[];
  if (run.mode === "PRINCIPAL_CHAT" && run.agentConfigId == null) return unscopedChat(runId, run, messages, name);
  if (run.mode === "THESIS_WRITER") return writerRun(runId, run, name);
  const analyst = await prisma.agentConfig.findUniqueOrThrow({ where: { id: run.agentConfigId! } });
  const thesis = await prisma.thesis.findFirst({
    where: { ticker, researchRun: { agentConfigId: analyst.id }, status: { in: ["WATCHING", "HOLDING"] } },
    include: { researchRun: { select: { agentConfigId: true } } },
  });
  // A stock retired since the run is found by the id its own read carried.
  const readId = (() => {
    for (const m of messages) for (const p of Array.isArray(m.content) ? m.content : []) {
      const out = (p as { type: string; toolName?: string; output?: { value?: { data?: { theses?: Array<{ id: string; ticker: string }> } } } });
      const row = out.type === "tool-result" && out.toolName === "get_theses" ? out.output?.value?.data?.theses?.find((t) => t.ticker === ticker) : undefined;
      if (row) return row.id;
    }
    return null;
  })();
  const thesisId = thesis?.id ?? readId ?? ((run.parameters as { thesisId?: string })?.thesisId ?? null);

  // Cut before the first deciding turn on this stock.
  let cut = messages.length;
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role !== "assistant" || !Array.isArray(m.content)) continue;
    const ownStock = run.mode === "INTRADAY_TACTICAL";
    if (m.content.some((p) => p.type === "tool-call" && DECIDING.has(p.toolName ?? "") && (!atTool || p.toolName === atTool) && mentions(p, ticker, thesisId, ownStock))) { cut = i; break; }
  }
  if (cut === messages.length) throw new Error(`no deciding call${atTool ? ` to ${atTool}` : ""} on ${ticker} in this run`);
  const kept = messages.slice(0, cut) as ModelMessage[];
  const decided = (messages[cut].content as Part[]).filter((p) => p.type === "tool-call").map((p) => `${p.toolName} ${JSON.stringify(p.input).slice(0, 160)}`);

  const env = ((analyst as { tradingEnvironment?: string }).tradingEnvironment as "PAPER" | "LIVE") ?? "PAPER";
  const watch = await getWatchlistSymbols(analyst.id);
  const toolCtx = {
    analystId: analyst.id, watchlist: watch,
    tradeSize: Number(analyst.tradeSize),
    maxPositionTotal: Number((analyst as { maxPositionTotal?: unknown }).maxPositionTotal), maxOpenPositions: analyst.maxOpenPositions, minConfidence: analyst.minConfidence,
  };

  let mode: string; let runMode: string; let promptArgs: Record<string, unknown>; const notes: string[] = [];
  if (run.mode === "MORNING_PLAN") {
    mode = "research-run"; runMode = "MORNING_PLAN";
    const creds = (await resolveAlpacaCredentials(analyst.userId, env)) ?? undefined;
    promptArgs = { config: briefOf(analyst), runInput: await buildRunInput(analyst.id, analyst.userId, creds) };
    notes.push("promptArgs.runInput is the account as it is today, not on the run's day; the book the run was given is its first message, in sentFacts when the run kept it (a run from before Dec 5 read it with get_theses, and that read is in messages); the stocks it read after are in messages.");
    // The book's read as the run's loader makes it (lib/agent/context/the-book.ts), saved raw so a rebuild (--rebuilt-facts) writes it at today's depths.
    const tools = createResearchTools({ runId, userId: analyst.userId, accountId: analyst.accountId, analystId: analyst.id, runMode: "MORNING_PLAN", runEnvironment: env, alpacaCreds: creds, watchlist: watch, minConfidence: analyst.minConfidence, maxOpenPositions: analyst.maxOpenPositions } as never) as unknown as Record<string, { execute: (a: unknown, o: unknown) => Promise<{ ok: boolean; data?: Record<string, unknown> }> }>;
    const book = await tools.get_theses.execute(BOOK_READ, { toolCallId: BOOK_CALL_ID, messages: [] });
    if (book.ok) {
      // The screen's cards are the rows again; the model never reads them.
      promptArgs.book = { ...book, data: { ...book.data, cards: [] } };
      notes.push("promptArgs.book is the analyst's book as get_theses read it at the cut (detail: row), not on the run's day: a rebuild (--rebuilt-facts) writes the book from it; the facts as sent are sentFacts.the_book");
    }
  } else if (run.mode === "INTRADAY_TACTICAL") {
    mode = "tactical"; runMode = "INTRADAY_TACTICAL";
    if (!thesis) throw new Error(`no live thesis on ${ticker} for ${analyst.name}`);
    const ladder = resolveThesisLadder(thesis as never, (await loadLevelSources([analyst.id])).get(analyst.id), `thesis=${thesis.id}`);
    const triggerId = (run.parameters as { triggerId?: string })?.triggerId;
    const trigger = ladder.find((t: { id: string }) => t.id === triggerId) ?? null;
    if (!trigger) notes.push(`the fired trigger ${triggerId} is no longer on the stock — put it back by hand in promptArgs.trigger and promptArgs.savedRow.triggers`);
    const position = await prisma.position.findFirst({ where: { analystId: analyst.id, symbol: ticker, status: "OPEN" }, select: { peakPrice: true } });
    const firedPrice = (() => { const u = messages[0]; const text = Array.isArray(u?.content) ? u.content.map((p) => p.text ?? "").join(" ") : String(u?.content ?? ""); const m = text.match(/fired at \$([\d.]+)/); return m ? Number(m[1]) : null; })();
    // The stock as the trigger run reads it (step 10): get_theses on the ticker, saved as the tool saves it.
    const tools = createResearchTools({ runId, userId: analyst.userId, accountId: analyst.accountId, analystId: analyst.id, runMode: "INTRADAY_TACTICAL", runEnvironment: env, minConfidence: analyst.minConfidence, maxOpenPositions: analyst.maxOpenPositions } as never) as unknown as Record<string, { execute: (a: unknown, o: unknown) => Promise<{ ok: boolean; data?: { theses?: Array<Record<string, unknown>> } }> }>;
    const read = await tools.get_theses.execute({ tickers: [ticker] }, { toolCallId: "case", messages: [] });
    const savedRow = (read.data?.theses ?? []).find((r) => r.id === thesis.id) ?? null;
    if (!savedRow) notes.push("get_theses returned no row for the stock; fill promptArgs.savedRow by hand");
    promptArgs = {
      analyst: briefOf(analyst),
      savedRow,
      trigger,
      position: position ? { peakPrice: position.peakPrice != null ? Number(position.peakPrice) : null } : null,
      fired: { price: firedPrice },
      capacity: null,
    };
    notes.push("promptArgs.savedRow is the stock as it is today: the playbook and situations are built from it; the stock's row the model reads is sentFacts.the_stock_row (the_stock before Dec 10), the run's own, when the run kept it.");
  } else if (run.mode === "PRINCIPAL_CHAT") {
    mode = "principal"; runMode = "PRINCIPAL_CHAT";
    promptArgs = {
      scopedAnalyst: {
        id: analyst.id, ...briefOf(analyst), watchlist: watch,
        sectors: analyst.sectors, exclusionList: analyst.exclusionList,
        marketCapMin: analyst.marketCapMin != null ? Number(analyst.marketCapMin) : null, marketCapMax: analyst.marketCapMax != null ? Number(analyst.marketCapMax) : null,
      },
    };
  } else {
    throw new Error(`run mode ${run.mode} is not supported`);
  }

  // The facts its first message was sent, word for word; a chat's ride on each message instead.
  const sentFacts = mode === "principal" ? null : await sentFactsOf(runId);
  if (mode !== "principal" && !sentFacts) notes.push("the run kept no named parts (before 2026-11-18): its facts are as the case was cut, not the run's day");
  // The reads the run made from the cut on: a replay's read is answered from them too.
  const replies = readsIn(messages.slice(cut) as ModelMessage[]);
  if (replies.length) notes.push(`dayReads.replies: the ${replies.length} reads the run made from the cut on, each with its reply as recorded`);
  const out = {
    what: `${ticker} ${etDateOf(run.startedAt)}, ${run.mode} run ${runId} for ${analyst.name}. FILL IN: what the decision point is.`,
    lookFor: "FILL IN: the question the replay answers.",
    ...(sentFacts ? { sentFacts } : {}),
    source: { runId, ticker, thesisId, cutBeforeMessage: cut, theRunDid: decided, notes },
    expect: { call: [{ tool: "update_thesis" }], never: [] },
    mode, runMode, promptArgs, toolCtx, messages: kept,
    ...(replies.length ? { dayReads: { replies } } : {}),
  };
  const file = `scripts/hero-cases/${name}.json`;
  writeFileSync(file, caseJson(caseToWrite(name, out)));
  console.log(`${file}: ${kept.length} messages kept of ${messages.length}, ${JSON.stringify(kept).length.toLocaleString("en-US")} characters`);
  console.log(`the run then did: ${decided.join(" | ")}`);
  for (const n of notes) console.log(`note: ${n}`);
}

/** A case file's text; a BigInt column (a market-cap bound) is written as a number. */
const caseJson = (o: unknown) => JSON.stringify(o, (_k, v) => (typeof v === "bigint" ? Number(v) : v), 1);

/** The analyst as the brief reads it (lib/agent/analyst-brief.ts), money columns as numbers. */
function briefOf(analyst: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(BRIEF_FIELDS.map((k) => [k, ["tradeSize", "maxPositionTotal"].includes(k) ? Number(analyst[k] ?? 0) : analyst[k] ?? null]));
}

/**
 * A Writer run: its one decision is the research call. The first message is
 * the one the run sent, word for word (its Research request); the inputs the
 * instructions are built from are the run's own (reason, notes, idea, mode)
 * and, for the analyst and a refresh's thesis, as they are today.
 */
async function writerRun(runId: string, run: { startedAt: Date; parameters: unknown; agentConfigId: string | null }, name: string) {
  const p = (run.parameters ?? {}) as Record<string, unknown>;
  const rows = await prisma.runMessage.findMany({ where: { runId, role: "request" }, select: { content: true } });
  const record = rows.map((r) => JSON.parse(r.content) as { call: string; requests: Array<{ messages?: Array<{ role: string; content: unknown }> }> })
    // The engine's Writer saves its call as "Main"; runs before it, as "Research".
    .find((r) => r.call === "Main" || r.call === "Research");
  const first = record?.requests[0]?.messages?.find((m) => m.role === "user");
  if (!first) throw new Error("no Research request saved on this run");
  const text = typeof first.content === "string" ? first.content : (first.content as Array<{ text?: string }>).map((x) => x.text ?? "").join("\n\n");
  const analyst = await loadWriterAnalyst(run.agentConfigId!);
  if (!analyst) throw new Error("the run's analyst is gone");
  const existingThesis = p.mode === "refresh" && p.existingThesisId ? await loadExistingThesis(String(p.existingThesisId)) : null;
  const promptArgs = {
    ticker: p.ticker, mode: p.mode, analyst: briefOf(analyst as never), existingThesis,
    reason: p.reason ?? "", researchNotes: p.researchNotes ?? null, ideaSource: p.ideaSource ?? null,
    promotionContext: p.promotionContext ?? null, runDate: etDateOf(run.startedAt),
  };
  const out = {
    what: `${p.ticker} ${etDateOf(run.startedAt)}, a Writer ${p.mode} run ${runId}${existingThesis ? ` on a ${existingThesis.status} thesis` : ""}. FILL IN: what the decision point is.`,
    lookFor: "FILL IN: the question the replay answers.",
    source: { runId, ticker: p.ticker, notes: ["promptArgs.existingThesis and the analyst are as they are today; the first message is the run's own."] },
    expect: { call: [{ tool: "submit_thesis" }], never: [] },
    mode: "thesis-writer", runMode: "THESIS_WRITER", promptArgs, toolCtx: {},
    messages: [{ role: "user", content: text }],
  };
  const file = `scripts/hero-cases/${name}.json`;
  writeFileSync(file, caseJson(caseToWrite(name, out)));
  console.log(`${file}: the run's first message, ${text.length.toLocaleString("en-US")} characters`);
}

type Book = "PAPER" | "LIVE";

/**
 * A run of an agent of the whole account (the Portfolio Manager, the look
 * back, the Market Reviewer), cut at its start: the case is the whole run. Its facts are the
 * run's own, word for word, in today's names (`sentFacts`, inTodaysNames in
 * lib/agent/yardstick/account-cases.ts). A fact its record reads today that
 * the run wasn't sent (one added since) is written now by today's loader as
 * of the run's moment, on the day's stocks (`cutFacts`): the industries, the
 * headlines and the week read the vendors by date; each analyst's room is
 * counted from the day's snapshot, for the analysts with a morning run that
 * week, with their settings as they are today. A Portfolio Manager or look back case keeps the day's stock rows (`dayReads`):
 * every get_theses row read on the book that day up to and in its run, and
 * for each other stock a line with its thesis id, so its replay's reads,
 * trades and notes have the day's rows and real ids; and every other read its
 * run made, with its reply (`dayReads.replies`). The grade (`account`) is
 * left for the person writing the case.
 */
async function accountRun(runId: string, run: { mode: string; startedAt: Date; environment: string; accountId: string | null; userId: string }, name: string) {
  const agent: AccountAgent = run.mode === "PORTFOLIO_MANAGER" ? "portfolio_manager" : run.mode === "LOOK_BACK" ? "look_back" : "market_reviewer";
  const record = agent === "portfolio_manager" ? PORTFOLIO_MANAGER : agent === "look_back" ? LOOK_BACK : MARKET_REVIEWER;
  // The Portfolio Manager and the look back read the book's rows (get_theses) and more.
  const reader = agent !== "market_reviewer";
  const env: Book = run.environment === "LIVE" ? "LIVE" : "PAPER";
  if (!run.accountId) throw new Error("the run has no account");
  const book = { accountId: run.accountId, environment: env };
  const row = await prisma.runMessage.findFirst({ where: { runId, role: REQUEST_ROLE }, orderBy: { createdAt: "asc" }, select: { content: true } });
  if (!row) throw new Error("no request saved on this run");
  const request = JSON.parse(row.content) as RequestRecord;
  const raw = factsSentFirst(request);
  if (!raw || !Object.keys(raw).length) throw new Error("the run kept no named parts (before 2026-11-18): its facts can't be read back");
  const { facts: sentFacts, notes } = inTodaysNames(agent, raw as Record<string, string>);
  const body = (request.requests[0] ?? {}) as { input?: Msg[]; messages?: Msg[]; text?: { format?: { schema?: unknown } } };
  const first = [...(body.input ?? []), ...(body.messages ?? [])].find((m) => m.role !== "system" && m.role !== "developer");
  const firstText = typeof first?.content === "string" ? first.content : (first?.content ?? []).map((p) => p.text ?? "").join("\n\n");
  const message = openingOf({ agent: record.id, instructions: "", message: firstText, parts: (request.parts ?? []) as SentPartManifest[], tools: [] });
  // The Market Reviewer's notes may name only the day's stocks: its reply's schema listed them.
  const schemaTickers = (body.text?.format?.schema as { properties?: { notes?: { items?: { properties?: { tickers?: { items?: { enum?: string[] } } } } } } } | undefined)?.properties?.notes?.items?.properties?.tickers?.items?.enum ?? [];
  const snap = snapshotOf(sentFacts.portfolio ?? "");
  const held = [...new Set(snap.held.map((h) => h.ticker))].sort();
  const tickers = schemaTickers.length ? [...schemaTickers] : [...new Set([...held, ...bookTickers(sentFacts.the_book ?? sentFacts.the_cases ?? "")])].sort();

  // The facts the run wasn't sent, written now as of its moment, on the day's stocks.
  const ctxRun: ContextRun = { subject: { kind: "account", userId: run.userId, ...book }, now: run.startedAt, toolset: {} };
  void once(ctxRun, `account-stocks:${book.accountId}:${env}`, async () => ({ held, theses: tickers, tickers, analystIds: [] as string[] }));
  const cutFacts: DayFacts = {};
  for (const e of record.context) {
    const id = e as ContextId;
    if (e === "message" || sentFacts[id] != null || PIECE_OF[id]) continue;
    let text = id === "the_analyst" ? await dayRooms(book, run.startedAt, snap.held, snap.waiting, notes) : await (FACTS as Record<string, { account?: (r: ContextRun) => Promise<string | null> }>)[id]?.account?.(ctxRun);
    // The vendors now carry what came after the run: a report or filing from after its moment is taken out.
    if (text && id === "this_week") {
      const asOf = weekAsOf(text, run.startedAt);
      text = asOf.text;
      if (asOf.dropped.length) notes.push(`cutFacts.this_week: taken out as after the run (a report after its moment; a filing dated its day, since EDGAR gives no time): ${asOf.dropped.join(", ")}`);
    }
    if (text && /couldn't be read|rate limited/.test(text)) console.warn(`WARNING: cutFacts.${id} has a failed read in it; cut the case again later: ${text.split("\n").find((l) => /couldn't be read|rate limited/.test(l))}`);
    if (text) cutFacts[id] = text;
    if (id !== "the_analyst") notes.push(`cutFacts.${id}: written at the cut by today's loader as of the run's moment, on the day's ${tickers.length} stocks${text ? "" : " (it had nothing to say)"}`);
  }

  const thread = await prisma.runMessage.findFirst({ where: { runId, role: "thread" }, select: { content: true } });
  const did = threadCalls(thread?.content ?? "[]");
  const dayReads = reader ? await dayRows(runId, run.startedAt, book, tickers, new Set(held)) : null;
  if (dayReads) notes.push(`dayReads.get_theses: ${Object.values(dayReads).filter((r) => !r.notRecorded).length} of the day's ${tickers.length} stocks have the day's row; the rest have their thesis id and status only`);
  // Its own reads besides the rows, each with its reply.
  const replies = reader ? readsIn(JSON.parse(thread?.content ?? "[]") as ModelMessage[]).filter((r) => r.toolName !== "get_theses") : [];
  if (replies.length) notes.push(`dayReads.replies: the run's ${replies.length} other reads (${[...new Set(replies.map((r) => r.toolName))].join(", ")}), each with its reply as recorded`);

  // A watch's move, for a day whose cases were sent without it (gap g-reviewer-watch-moves): as its quote stood then.
  const watchMoves = agent === "market_reviewer" && sentFacts.the_cases ? await movesAt(watchedIn(sentFacts.the_cases), run.startedAt, run.userId, env, notes) : null;

  const day = etDateOf(run.startedAt);
  const waitingTickers = [...new Set(snap.waiting.map((w) => w.ticker))];
  // A case graded before keeps its grade (account-grades.json): the cases are local, their grades are committed.
  const graded = (JSON.parse(readFileSync("scripts/hero-cases/account-grades.json", "utf8")) as Record<string, { what: string; lookFor: string; account: Record<string, unknown> } | string>)[name];
  const grade = typeof graded === "object" ? graded : null;
  const out = {
    what: grade?.what ?? `${day}, a ${record.name} run ${runId} on the ${env} book${message ? `, woken by: ${message.replace(/\s+/g, " ").slice(0, 160)}` : ""}. FILL IN: what a desk head would have done that day.`,
    lookFor: grade?.lookFor ?? "FILL IN: the question the replay answers.",
    sentFacts,
    cutFacts,
    source: { runId, at: run.startedAt.toISOString(), theRunDid: did, notes },
    account:
      agent === "portfolio_manager"
        ? { leaders: [] as string[], why: "FILL IN: the leaders a desk head would name that day (expert review 5.7).", ...grade?.account, queue: waitingTickers }
        : agent === "look_back"
          ? (grade?.account ?? { expect: { call: [], never: [] }, why: "FILL IN: what a desk head's weekly review must say (expert review 12.1)." })
          : (grade?.account ?? { mustNote: [] as string[], bigDays: [] as unknown[], read: {}, why: "FILL IN: the big moves on our stocks known before the run, and the S&P that day (expert review 5.8)." }),
    mode: agent === "portfolio_manager" ? "portfolio-manager" : agent === "look_back" ? "look-back" : "market-reviewer",
    runMode: run.mode,
    promptArgs: { environment: env, message, ...(agent === "market_reviewer" ? { stocks: tickers } : {}) },
    toolCtx: {},
    messages: [],
    ...(dayReads ? { dayReads: { get_theses: dayReads, ...(replies.length ? { replies } : {}) } } : {}),
    ...(watchMoves ? { watchMoves } : {}),
  };
  const file = `scripts/hero-cases/${name}.json`;
  writeFileSync(file, caseJson(caseToWrite(name, out)));
  console.log(`${file}: ${record.name}, ${day}; the day's facts ${Object.keys(sentFacts).join(", ")}; written at the cut ${Object.keys(cutFacts).join(", ") || "none"}`);
  console.log(`the run then did: ${did.join(" | ") || "(no calls)"}`);
  for (const n of notes) console.log(`note: ${n}`);
}

/**
 * Each watch's move as its live quote stood at a moment: its last finished session against the close before
 * (getDailyBars drops a session until 4:20 PM ET), on that session's day. The morning's reviewer runs before the
 * open, when the quote is the last close; a run in the session would have had the move so far, which this does
 * not have.
 */
async function movesAt(tickers: string[], at: Date, userId: string, env: Book, notes: string[]): Promise<Record<string, WatchMove>> {
  const creds = (await resolveAlpacaCredentials(userId, env).catch(() => null)) ?? undefined;
  const out: Record<string, WatchMove> = {};
  for (const t of tickers) {
    const bars = (await getDailyBars(t, 3, creds, at).catch(() => null))?.bars ?? [];
    const [prev, last] = bars.slice(-2);
    if (prev && last && prev.close > 0) out[t] = { pct: (last.close / prev.close - 1) * 100, on: sessionDay(Date.parse(`${last.date}T16:00:00-05:00`) / 1000) };
  }
  notes.push(`watchMoves: each watch's last finished session as of the run's moment, from Alpaca's daily bars, ${Object.keys(out).length} of ${tickers.length} watches`);
  return out;
}

/** Each analyst's room as the day's snapshot had it: its holdings and its buys waiting take its slots; its trade size and limits are as they are today. */
async function dayRooms(book: { accountId: string; environment: Book }, at: Date, held: Holding[], waiting: Waiting[], notes: string[]): Promise<string | null> {
  // The analysts on in this book that day: those with a morning run on it in the week up to the run (a paused analyst has none).
  const morning = await prisma.researchRun.findMany({
    where: { accountId: book.accountId, environment: book.environment, mode: "MORNING_PLAN", startedAt: { gte: new Date(at.getTime() - 7 * 86_400_000), lte: at } },
    select: { agentConfigId: true },
  });
  const on = [...new Set(morning.map((r) => r.agentConfigId).filter((id): id is string => !!id))];
  const analysts = await prisma.agentConfig.findMany({ where: { accountId: book.accountId }, select: { id: true, name: true } });
  const idOf = new Map(analysts.sort((a, b) => Number(on.includes(a.id)) - Number(on.includes(b.id))).map((a) => [a.name, a.id]));
  const rows: SlotRow[] = [
    ...held.map((h) => ({ analystId: idOf.get(h.analyst) ?? "", symbol: h.ticker, status: "OPEN" })),
    ...waiting.filter((w) => w.side === "buy").map((w) => ({ analystId: idOf.get(w.analyst) ?? "", symbol: w.ticker, status: "PENDING_APPROVAL" })),
  ];
  const unknown = [...new Set([...held, ...waiting].map((x) => x.analyst).filter((a) => !idOf.has(a)))];
  if (unknown.length) notes.push(`cutFacts.the_analyst: no analyst named ${unknown.join(", ")} today; its stocks take no slot`);
  notes.push(`cutFacts.the_analyst: the analysts on that day are those with a morning run on the book in the week before (${analysts.filter((a) => on.includes(a.id)).map((a) => a.name).join(", ") || "none"}); each one's room is counted from the day's snapshot (its holdings and its buys waiting), with its trade size and limits as they are today`);
  return analystsText(await analystRoomLines(book, [...new Set(rows.map((r) => r.analystId).filter(Boolean))], { rows: rows.filter((r) => r.analystId), on }));
}

/**
 * The day's stock rows for a Portfolio Manager case: every get_theses row read
 * on the book from the day's earlier runs and the run itself (the newest
 * wins), and for each other stock of the day its thesis id, status and
 * analyst, marked not recorded.
 */
async function dayRows(runId: string, at: Date, book: { accountId: string; environment: Book }, tickers: string[], held: Set<string>): Promise<Record<string, Record<string, unknown>>> {
  const day = etDateOf(at);
  const runs = await prisma.researchRun.findMany({
    where: { ...book, startedAt: { gte: new Date(at.getTime() - 16 * 3_600_000), lte: at } },
    orderBy: { startedAt: "asc" },
    select: { id: true, startedAt: true },
  });
  const ids = [...runs.filter((r) => r.id !== runId && etDateOf(r.startedAt) === day).map((r) => r.id), runId];
  const rows: Record<string, Record<string, unknown>> = {};
  for (const id of ids) {
    const t = await prisma.runMessage.findFirst({ where: { runId: id, role: "thread" }, select: { content: true } });
    for (const m of JSON.parse(t?.content ?? "[]") as Msg[]) {
      for (const p of Array.isArray(m.content) ? m.content : []) {
        const out = p as { type: string; toolName?: string; output?: { value?: { data?: { theses?: Array<Record<string, unknown>> } } } };
        if (out.type !== "tool-result" || out.toolName !== "get_theses") continue;
        for (const r of out.output?.value?.data?.theses ?? []) if (typeof r.ticker === "string") rows[r.ticker.toUpperCase()] = r;
      }
    }
  }
  const missing = tickers.filter((t) => !rows[t]);
  const theses = await prisma.thesis.findMany({
    where: { accountId: book.accountId, ticker: { in: missing }, createdAt: { lte: at }, researchRun: { agentConfig: { tradingEnvironment: book.environment } } },
    orderBy: { createdAt: "asc" },
    select: { id: true, ticker: true, researchRun: { select: { agentConfig: { select: { name: true } } } } },
  });
  for (const t of theses) {
    const ticker = t.ticker.toUpperCase();
    rows[ticker] = { id: t.id, ticker, status: held.has(ticker) ? "HOLDING" : "WATCHING", analyst: t.researchRun?.agentConfig?.name ?? null, notRecorded: true };
  }
  return rows;
}

/** What a recorded run called, in order, in a line each. */
function threadCalls(content: string): string[] {
  const out: string[] = [];
  for (const m of JSON.parse(content) as Msg[]) for (const p of Array.isArray(m.content) ? m.content : []) if (p.type === "tool-call") out.push(`${p.toolName} ${JSON.stringify(p.input).slice(0, 160)}`);
  return out;
}

/** A chat with no analyst selected: cut before the model's first turn. */
function unscopedChat(runId: string, run: { startedAt: Date; environment: string }, messages: Msg[], name: string) {
  const cut = messages.findIndex((m) => m.role === "assistant");
  if (cut <= 0) throw new Error("no assistant turn in this chat");
  const answered = (messages[cut].content as Part[]).filter((p) => p.type === "tool-call").map((p) => `${p.toolName} ${JSON.stringify(p.input).slice(0, 160)}`);
  const out = {
    what: `${etDateOf(run.startedAt)}, a chat with no analyst selected, run ${runId}. FILL IN: the question, paraphrased (the repo is public).`,
    lookFor: "FILL IN: the question the replay answers.",
    source: { runId, cutBeforeMessage: cut, theRunDid: answered, notes: [`the chat ran in the ${run.environment} book; set toolCtx.runEnvironment to the book the question is about`] },
    expect: { call: [], never: [] },
    mode: "principal", runMode: "PRINCIPAL_CHAT", promptArgs: { scopedAnalyst: null }, toolCtx: { runEnvironment: run.environment },
    // The chat saves the owner's turns as the screen sent them (`parts`); the replay sends the model's form.
    messages: messages.slice(0, cut).map((m) => {
      const parts = (m as { parts?: Part[] }).parts;
      return parts ? { role: m.role, content: parts.filter((p) => p.type === "text").map((p) => ({ type: "text", text: p.text ?? "" })) } : m;
    }),
  };
  const file = `scripts/hero-cases/${name}.json`;
  writeFileSync(file, caseJson(caseToWrite(name, out)));
  console.log(`${file}: ${cut} messages kept of ${messages.length}; the chat then did: ${answered.join(" | ")}`);
  console.log("note: the owner's words are copied as they are — paraphrase them before the file is committed.");
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
