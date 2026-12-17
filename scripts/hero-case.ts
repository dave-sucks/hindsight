/**
 * hero-case.ts — real decisions, replayed against the real model and scored
 * by code (docs/plans/AGENT_ARCHITECTURE.md, step 2).
 *
 *   npx tsx --env-file=.env.local scripts/hero-case.ts <case> [--runs 6]
 *   npx tsx --env-file=.env.local scripts/hero-case.ts --all [--runs 6]
 *   … [--written out.jsonl]  also append what each run wrote for the
 *                            owner (narration + shown text fields), for
 *                            scripts/voice-count.ts. Scoring is unchanged.
 *   … [--inputs-only]        save what each case is shown beside --written, and
 *                            call no model (for scripts/yardstick-regrade.ts).
 *   … [--live-search]        web_search runs for real (Sonar, today's news,
 *                            about $0.006 a search); every other call stays a stub.
 *   cases: scripts/hero-cases/*.json  (cut from real runs by hero-case-from-run.ts)
 *
 * Each case is a recorded conversation up to one decision. The system prompt
 * is built by TODAY'S code from the case's inputs, so a prompt, setup or
 * tool change shows up here. The model gets ONE turn, several times, because
 * one run of a model proves nothing. The tools are described to it and never
 * run: nothing is executed, nothing touches the database or the account.
 * A run whose turn only edited the stock's triggers gets one more turn for its
 * note: a look ends with its note, and the two are separate calls.
 *
 * A case may name read-only tools that run for real (`execute`): they read
 * the account as it is today, through the tool's own code, so a case can
 * check what a read returns. Nothing that writes can be named.
 *
 * Every other read is answered from the case's frozen state
 * (lib/agent/yardstick/frozen-reads.ts): a read the run made, or a new
 * shape of it, is cut again from what the run recorded; a read that gains
 * facts (a proposal's price then and the S&P since) has them added from the
 * database as of the case's moment. A read nothing frozen answers, and
 * every write, gets the stub.
 *
 * A case names the decision the right answer makes (`expect`), and a run
 * passes when the turn's tool calls and text match it:
 *   call:  at least one of these calls is made (any one of the list)
 *   never: none of these calls is made
 *   text / neverText: the turn's prose does / does not match a pattern
 * A `where` names fields of the call's input by path ("edit_triggers.*.level",
 * "scoring.$sum") and what each must be: "present", "absent", a value, or
 * { lt, gt, regex }. Not in CI; the pass rate is read by a person and
 * recorded with the PR, before and after a change.
 */
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { dirname } from "path";
import { asSchema, generateText, jsonSchema, NoObjectGeneratedError, Output, stepCountIs, type ModelMessage, type ToolSet } from "ai";
import { openai } from "@ai-sdk/openai";
import { anthropic } from "@ai-sdk/anthropic";
import { MODES } from "@/lib/agent/modes";
import { AFTER_BUY } from "@/lib/agent/engine/agents/after-buy";
import { composeAgentRequest } from "@/lib/agent/engine/engine";
import { MORNING_RUN } from "@/lib/agent/engine/agents/morning-run";
import { withDayFacts, type DayFacts } from "@/lib/agent/yardstick/day-facts";
import { afterBuyMessage, type AfterBuyFacts } from "@/lib/proposals/after-buy";
import { scoreAfterBuy, type AfterBuyExpect } from "@/lib/agent/yardstick/after-buy";
import { buildPrincipalSystemPrompt } from "@/lib/agent/system-prompts/chat";
import { bookReadText as analystStocksText } from "@/lib/agent/context/the-book";
import { recordLine } from "@/lib/performance/setup-scorecard";
import { SETUPS } from "@/lib/agent/knowledge/setups";
import { recordFor, stockDepth, stockFromRead, triggerRunRequest } from "@/lib/agent/system-prompts/intraday-tactical";
import { sentenceOf } from "@/lib/agent/triggers/condition";
import type { Trigger } from "@/lib/agent/triggers/types";
import type { AgentRecord, BuiltRequest, MadeCall } from "@/lib/agent/engine/types";
import { firstMessages, firstTurn, makeCalls } from "@/lib/agent/engine/calls";
import { withFirstMessage } from "@/lib/agent/old-lookups";
import type { Subject } from "@/lib/agent/context";
import { dailyRunRequest } from "@/lib/agent/system-prompt";
import { createResearchTools } from "@/lib/agent/tools";
import { writtenBy } from "@/lib/agent/yardstick/written";
import { makeSubmitThesisTool, writerRecordFor, writerRequest } from "@/lib/agent/run-thesis-writer";
import { qualityText, stockDataText } from "@/lib/agent/context/stock-data";
import { analystPlaybooksText, thePlaybookText } from "@/lib/agent/context/playbooks";
import { FIX_THESE_FIELDS, validateThesisDecision } from "@/lib/agent/thesis-research/decision";
import { getSetup, setupsForAnalyst } from "@/lib/agent/knowledge/setups";
import { playbookTemplates } from "@/lib/agent/knowledge/playbooks";
import type { Template } from "@/lib/agent/knowledge/playbook-templates";
import { BOOK_READ, bookReadText } from "@/lib/agent/context/the-book";
import { BOOK_CALL_ID } from "@/lib/agent/book-card";
import { cachedSystem, cachedTools } from "@/lib/agent/prompt-cache";
import { toolsForModel } from "@/lib/agent/model";
import { prisma } from "@/lib/prisma";
import { isMarketOpen } from "@/lib/market-hours";
import { grade, saleLoosened, salePricesShown } from "@/lib/agent/yardstick/grade";
import { score, type Call, type Expect } from "@/lib/agent/yardstick/action";
import { explainOldShape, thesesIn, todayWithNoteless, waitsForNote } from "@/lib/agent/yardstick/old-shape";
import { getThesesDataToday, inTodaysWords, rowToday, sentFactToday, sentFactsToday } from "@/lib/agent/yardstick/todays-words";
import { workListMessage } from "@/lib/agent/work-list-check";
import { chartFromText } from "@/lib/agent/yardstick/chart-text";
import { afterTailoring, salePricesSaved, savedByWriter, withKeysPriced, writerInOldShape, writerOwnCalls, type WriterReplayCase } from "@/lib/agent/yardstick/writer-replay";
import { savedReply } from "@/lib/agent/run-thesis-writer";
import { PORTFOLIO_MANAGER } from "@/lib/agent/engine/agents/portfolio-manager";
import { MARKET_REVIEWER } from "@/lib/agent/engine/agents/market-reviewer";
import { accountRequest, gradeManager, gradeReviewer, type Graded, type ManagerGrade, type ReviewerGrade, type ReviewNoteLike } from "@/lib/agent/yardstick/account-cases";
import { LOOK_BACK_RUN_MODE } from "@/lib/agent/look-back/run";
import { LOOK_BACK } from "@/lib/agent/engine/agents/look-back";
import { gradeLookBack, type LookBackGrade } from "@/lib/agent/yardstick/account-cases";
import { answerRead, frozenState, readsIn, type FrozenState, type ModelHook, type ModelOutput, type RecordedRead } from "@/lib/agent/yardstick/frozen-reads";
import { asOfDatabase } from "@/lib/agent/yardstick/frozen-reads-load";
import { modelFor } from "@/lib/agent/model";

interface HeroCase {
  what: string;
  lookFor: string;
  expect?: Expect;
  /** The yardstick's labels (lib/agent/yardstick/grade.ts): the playbooks a right answer may name, "none" for none, with why. */
  grade?: { playbooks?: string[]; why?: string };
  /**
   * The stock the case is about. A morning run answers several stocks and
   * may take another first; with this set, the turn is repeated (up to
   * `maxTurns`, default 3) with every call answered by a stub reply until
   * the model updates, trades or dispatches on this stock. Nothing is run.
   */
  scoreOn?: { ticker?: string; thesisId?: string };
  maxTurns?: number;
  /**
   * Read-only tools that run for real when the model calls them (only those
   * in READS). With this set the turn is repeated until the model answers
   * without a call, up to `maxTurns`; other calls get the stub reply.
   */
  execute?: string[];
  /**
   * The facts the run was sent in its first message, by id, word for word
   * (the stock's row, the market, the account, the book, the week): a
   * trigger or morning case reads its run's day, not the day it was cut
   * (lib/agent/yardstick/day-facts.ts). Kept since 2026-11-18; a case whose
   * run is older has none, and its facts are as the case was cut.
   */
  sentFacts?: DayFacts;
  /** The run the case was cut from: an executed read runs as its owner, on its account. */
  /** `at`: the moment of the case when the run row's start is not it (a run started after its fire). */
  source?: { runId?: string; at?: string };
  mode: "principal" | "tactical" | "thesis-writer" | "research-run" | "after-buy" | "portfolio-manager" | "market-reviewer" | "look-back";
  runMode: string;
  promptArgs: Record<string, unknown>;
  toolCtx: Record<string, unknown>;
  messages: ModelMessage[];
  /** An after-buy case's grade (lib/agent/yardstick/after-buy.ts). */
  afterBuy?: AfterBuyExpect;
  /** A Writer case: its stock's triggers that held at the case's moment, by id, named in the triggers it reads after its save (true-now.ts). */
  trueNow?: string[];
  /**
   * A Portfolio Manager or Market Reviewer case (lib/agent/yardstick/account-cases.ts):
   * the facts its record reads today that its run wasn't sent, written when
   * the case was cut, as of the run's moment and on the day's stocks.
   */
  cutFacts?: DayFacts;
  /** Its grade, set by hand from expert reviews 5.7 and 5.8 (the look back's from 12.1). */
  account?: ManagerGrade | ReviewerGrade | LookBackGrade;
  /**
   * What the case's reads are answered with beside its conversation
   * (lib/agent/yardstick/frozen-reads.ts). `get_theses`: a Portfolio
   * Manager's or look back's stock rows from its day, by ticker. `replies`:
   * every read its run made, the whole run's, each call's input and its reply
   * as recorded, so a read the cut point never reached (another stock's data,
   * one batch for several) is answered from the run's own.
   */
  dayReads?: { get_theses?: Record<string, Record<string, unknown>>; replies?: RecordedRead[] };
}

/** The agents of the whole account: a case is the whole run, from its start. */
const ACCOUNT_MODES = new Set<HeroCase["mode"]>(["portfolio-manager", "market-reviewer", "look-back"]);

/** An after-buy case's recorded inputs: the trade as the fill sends it, and its context as of the fill. */
type AfterBuyArgs = { now: string; environment?: "PAPER" | "LIVE"; facts: AfterBuyFacts; context: Record<string, string> };

// The one-job tools since 2026-11-18 decide too (lib/agent/yardstick/old-shape.ts grades them in the old shape).
/** The most turns a chat case takes unless it names its own: a live chat stops at its answer, its question to the owner, or 45 steps. */
const CHAT_TURNS = 6;

const DECIDING = new Set(["update_thesis", "place_trade", "close_position", "manage_position", "dispatch_thesis_research", "sell", "add", "write_note", "edit_triggers", "set_conviction", "set_catalyst_date", "stop_watching", "watch_again", "pass_on_stock"]);

function isOn(call: Call, on: NonNullable<HeroCase["scoreOn"]>): boolean {
  const a = (call.input ?? {}) as Record<string, unknown>;
  const t = String(a.ticker ?? a.symbol ?? "").toUpperCase();
  return (on.ticker != null && t === on.ticker.toUpperCase()) || (on.thesisId != null && a.thesis_id === on.thesisId);
}

/** The tools a case may run for real: each only reads. */
const READS = new Set(["get_theses", "get_trades", "get_market_context", "get_stocks", "get_sec_filings", "read_knowledge_library"]);

/**
 * What code fills in each call before the tool runs (defineTool's fromRun): a
 * trigger fire's stock and the trigger that fired, handed to the tools as
 * tactical-run.ts hands them. A call is graded as the tool receives it.
 */
function codeFills(c: HeroCase): Record<string, () => Record<string, unknown> | null> {
  const runStock = runStockOf(c);
  if (!runStock) return {};
  const all = createResearchTools({ runId: "hero-case", userId: "hero", accountId: "hero", runMode: c.runMode, runEnvironment: "PAPER", ...c.toolCtx, runStock } as never) as Record<string, { fromRun?: () => Record<string, unknown> | null }>;
  return Object.fromEntries(Object.entries(all).flatMap(([name, t]) => (t.fromRun ? [[name, t.fromRun]] : [])));
}

/** A trigger fire's stock and the trigger that fired, as tactical-run.ts hands them to its tools; none for other runs. */
function runStockOf(c: HeroCase): { ticker: string; thesisId: string; triggerId: string } | null {
  if (c.mode === "after-buy") {
    const f = (c.promptArgs as unknown as AfterBuyArgs).facts;
    return { ticker: f.ticker, thesisId: f.thesisId, triggerId: "" };
  }
  if (c.mode !== "tactical") return null;
  const p = c.promptArgs as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  // Its situations by today's codes (lib/agent/yardstick/todays-words.ts).
  const saved = rowToday((p.savedRow as Record<string, unknown> | undefined) ?? savedRowFromOldCase(p));
  return { ticker: String(saved.ticker), thesisId: String(saved.id), triggerId: String(p.trigger?.id ?? "") };
}

/** Each stock's thesis id the case names, its trigger run's stock first: a trade is paired with its stock's note by it. */
function thesesOfCase(c: HeroCase): Record<string, string> {
  const own = runStockOf(c);
  return { ...thesesIn(c), ...(own ? { [own.ticker.toUpperCase()]: own.thesisId } : {}) };
}

/** The trim that woke a trigger run, as tactical-run.ts sets ToolContext.firedTrim: its sale with no percent sells this much. */
function firedTrimOf(c: HeroCase): { ticker: string; pct: number } | undefined {
  const stock = runStockOf(c);
  const t = (c.promptArgs as { trigger?: { action?: string; trimPct?: number } }).trigger;
  return stock && t?.action === "TRIM" ? { ticker: stock.ticker, pct: t.trimPct ?? 50 } : undefined;
}

/** The mode's tools as the model sees them: description and schema, no execute. */
function describedTools(c: HeroCase): ToolSet {
  if (c.mode === "after-buy") {
    // Its record's tools, built with its stock; write_note only when the trade has no note, as after-buy-run.ts gives them.
    const facts = (c.promptArgs as unknown as AfterBuyArgs).facts;
    const all = createResearchTools({ runId: "hero-case", userId: "hero", accountId: "hero", runMode: "AFTER_BUY", runEnvironment: "PAPER", ...c.toolCtx, runStock: runStockOf(c) } as never) as Record<string, { description?: string; inputSchema: unknown; toModelOutput?: unknown }>;
    return Object.fromEntries(
      AFTER_BUY.tools.filter((n) => all[n] && !(n === "write_note" && facts.note)).map((n) => [n, { description: all[n].description, inputSchema: all[n].inputSchema, toModelOutput: all[n].toModelOutput }]),
    ) as ToolSet;
  }
  if (c.mode === "thesis-writer") {
    // The tools its record names, its save among them. Its web search is left off: the note is written from the recorded data block.
    const submit = makeSubmitThesisTool({ ticker: String(c.promptArgs.ticker), held: writerArgs(c).existingThesis?.status === "HOLDING", setupIds: writerArgs(c).analyst.setupIds ?? [] } as never);
    // With its stock, as production builds them (ER-149): edit_triggers takes the Writer's shape.
    const reads = createResearchTools({ runId: "hero-case", userId: "hero", accountId: "hero", runMode: "THESIS_WRITER", runEnvironment: "PAPER", ...c.toolCtx, runStock: { ticker: String(c.promptArgs.ticker), thesisId: "case-thesis", triggerId: "" } } as never) as Record<string, { description?: string; inputSchema: unknown; toModelOutput?: unknown }>;
    const named = (name: string) => (name === "submit_thesis" ? { description: submit.description, inputSchema: submit.inputSchema, toModelOutput: undefined } : reads[name]);
    return Object.fromEntries(
      writerRecordFor(writerArgs(c))
        .tools.filter((name) => named(name))
        .map((name) => [name, { description: named(name).description, inputSchema: named(name).inputSchema, toModelOutput: named(name).toModelOutput }]),
    ) as ToolSet;
  }
  // A trigger fire's tools are built with its stock, as production's are: a case sees the schema that ships.
  const runStock = runStockOf(c);
  const all = createResearchTools({
    runId: "hero-case", userId: "hero", accountId: "hero", runMode: c.runMode, runEnvironment: "PAPER", ...c.toolCtx, ...(runStock ? { runStock, firedTrim: firedTrimOf(c) } : {}),
  } as never) as Record<string, { description?: string; inputSchema: unknown; toModelOutput?: unknown }>;
  // A fire's tools are its agent's: the post-trade write-up (promptArgs.autoTrade) has no trade tools, as the live run.
  const allowed = c.mode === "tactical" ? [...recordFor(c.promptArgs as { autoTrade?: { line: string } | null }).tools] : (MODES[c.mode as keyof typeof MODES].toolAllowlist ?? Object.keys(all));
  // The chat with no analyst pinned has its whole menu, as the route gives it: each write acts for the stock's analyst or names one.
  return Object.fromEntries(
    allowed
      .filter((name) => all[name])
      .map((name) => [name, { description: all[name].description, inputSchema: all[name].inputSchema, toModelOutput: all[name].toModelOutput }]),
  ) as ToolSet;
}

type LiveRead = { execute: (input: unknown, opts: { toolCallId: string; messages: ModelMessage[] }) => Promise<unknown>; toModelOutput?: (o: { toolCallId: string; input: unknown; output: unknown }) => unknown };

/**
 * The case's `execute` tools, built as the run's owner on the run's account.
 * Refused while the market is open unless `--live-reads-in-session` is given:
 * a read spends the shared market-data budget the five-minute trigger check
 * has first claim on (quote-budget.ts), and its prices move between runs.
 */
async function liveReads(c: HeroCase, inSession: boolean): Promise<Record<string, LiveRead> | null> {
  // A Writer's reads are the tools its record names besides its save, and they run for real, as in its run.
  const execute = c.mode === "thesis-writer" ? writerRecordFor(writerArgs(c)).tools.filter((name) => name !== "submit_thesis") : (c.execute ?? []);
  if (!execute.length) return null;
  if (isMarketOpen() && !inSession) {
    throw new Error(`the case runs ${execute.join(", ")} for real and the market is open; run it after the close, or pass --live-reads-in-session`);
  }
  for (const name of execute) if (!READS.has(name)) throw new Error(`${name} is not a read; a case can run only ${[...READS].join(", ")}`);
  // A Writer case cut before cases kept their run reads as its analyst's account.
  // An older Writer case names its analyst as \`analystName\`.
  const analystName = c.mode === "thesis-writer" ? ((c.promptArgs as { analyst?: { name?: string } }).analyst?.name ?? (c.promptArgs as { analystName?: string }).analystName) : undefined;
  if (!c.source?.runId && !analystName) throw new Error("a case that runs reads needs source.runId");
  const run = c.source?.runId
    ? await prisma.researchRun.findUniqueOrThrow({ where: { id: c.source.runId }, select: { userId: true, accountId: true } })
    : await prisma.agentConfig.findFirstOrThrow({ where: { name: analystName }, select: { userId: true, accountId: true } });
  const all = createResearchTools({
    runId: "hero-case", userId: run.userId, accountId: run.accountId, runMode: c.runMode, runEnvironment: "PAPER", ...c.toolCtx,
  } as never) as unknown as Record<string, LiveRead>;
  return Object.fromEntries(execute.map((name) => [name, all[name]]));
}

/** A Writer case's stock as its save reads it: the existing thesis, and the chart its data block shows. */
function writerCaseOf(c: HeroCase): WriterReplayCase {
  const p = c.promptArgs as { ticker: string; mode: "mint" | "refresh"; existingThesis?: { status: string; direction: string | null; setupId?: string | null; triggers: Trigger[] } | null };
  const e = p.existingThesis ?? null;
  return { ticker: String(p.ticker).toUpperCase(), mode: p.mode, existing: e ? { status: e.status, direction: e.direction, setupId: e.setupId ?? null, triggers: e.triggers } : null, chart: chartFromText(dataBlockOf(c.messages[0])) };
}

/** edit_triggers as the Writer is given it after its save: its own stock, so no thesis id and no playbook field. */
function tailorTools(c: HeroCase): ToolSet {
  const all = createResearchTools({ runId: "hero-case", userId: "hero", accountId: "hero", runMode: "THESIS_WRITER", runEnvironment: "PAPER", ...c.toolCtx, runStock: { ticker: String(c.promptArgs.ticker), thesisId: "case-thesis", triggerId: "" } } as never) as Record<string, { description?: string; inputSchema: unknown }>;
  return { edit_triggers: { description: all.edit_triggers.description, inputSchema: all.edit_triggers.inputSchema } } as ToolSet;
}

/**
 * After its save the Writer tailors the stock's triggers. Since ER-149 that
 * happens in the same loop (submit_thesis's reply lists them); the scorer
 * still replays it as turns after the note: its first message, its note, then
 * the triggers as saved (savedReply); up to 4 steps of edit_triggers, each
 * answered by the stub reply.
 */
async function tailorTurns(o: {
  c: HeroCase; model: Parameters<typeof generateText>[0]["model"]; modelId: string; system: string; provider: "anthropic" | "openai"; providerOptions: Parameters<typeof generateText>[0]["providerOptions"];
  decision: Record<string, unknown>; note: string; saved: ReturnType<typeof savedByWriter>; wc: WriterReplayCase;
}): Promise<{ calls: Call[]; text: string; invalid: Array<{ tool: string; error: string }>; usage: { in: number; cached: number; out: number } }> {
  const tools = tailorTools(o.c);
  const first = o.c.messages[0];
  const said = typeof first.content === "string" ? first.content : (first.content as Array<{ text?: string }>).map((p) => p.text ?? "").join("\n\n");
  const messages: ModelMessage[] = [
    { role: "user", content: said },
    { role: "assistant", content: o.note || "(research note)" },
    { role: "user", content: savedReply({ ticker: o.wc.ticker, status: o.saved.status, direction: o.saved.direction, triggers: o.saved.triggers, notWritten: o.saved.notWritten, trueNow: new Set(o.c.trueNow ?? []) }) },
  ];
  const calls: Call[] = [];
  const invalid: Array<{ tool: string; error: string }> = [];
  const usage = { in: 0, cached: 0, out: 0 };
  let text = "";
  // One pass: a watch the save left with nothing that can fire is told what that means in the message above, once (F7, Dec 9).
  for (let step = 0; step < 4; step++) {
    const r = await generateText({ model: o.model, system: cachedSystem(o.provider, o.system), messages, tools: cachedTools(o.provider, toolsForModel(o.modelId, undefined, tools)), stopWhen: stepCountIs(1), providerOptions: o.providerOptions });
    usage.in += r.usage.inputTokens ?? 0;
    usage.cached += r.usage.inputTokenDetails?.cacheReadTokens ?? r.usage.cachedInputTokens ?? 0;
    usage.out += r.usage.outputTokens ?? 0;
    if (r.text.trim()) text += `\n${r.text}`;
    const all = r.toolCalls as Array<{ toolCallId: string; toolName: string; input: unknown; invalid?: boolean; error?: unknown }>;
    for (const t of all) {
      if (t.invalid) invalid.push({ tool: t.toolName, error: String((t.error as Error)?.message ?? t.error).slice(-600) });
      else calls.push({ toolName: t.toolName, input: t.input });
    }
    messages.push(...(r.response.messages as ModelMessage[]));
    if (!all.length) break;
    const answered = new Set((r.response.messages as ModelMessage[]).flatMap((m) => (m.role === "tool" ? (m.content as Array<{ toolCallId?: string }>).map((p) => p.toolCallId) : [])));
    const open = all.filter((t) => !answered.has(t.toolCallId));
    if (open.length) messages.push({ role: "tool", content: open.map((t) => ({ type: "tool-result" as const, toolCallId: t.toolCallId, toolName: t.toolName, output: { type: "json" as const, value: { ok: true, summary: REPLAY_NOT_RUN } } })) });
  }
  return { calls, text, invalid, usage };
}

/** The words a recorded trigger-run kickoff opens with, before what it asked: the facts of the fire. */
function factsOf(kickoff: ModelMessage | undefined): string | null {
  if (!kickoff || kickoff.role !== "user") return null;
  const text = typeof kickoff.content === "string" ? kickoff.content : kickoff.content.map((p) => ("text" in p ? p.text : "")).join("\n\n");
  const asks = ["Find out what is going on with the company", "Validate, decide"].map((a) => text.indexOf(a)).filter((i) => i > 0);
  return asks.length ? text.slice(0, Math.min(...asks)).replace(/\s+$/, "") : text;
}

/**
 * What a recorded kickoff knew beyond the trigger's sentence: after "Tactical
 * run on $T. <sentence>." or "A trigger fired on $T: <sentence> (trigger id)."
 * (or the write-up's "...: set to Auto, so no analyst decided. <the trade>",
 * since unit 5.6 "Your Auto-sell on $T fired: ... It made its trade with no
 * analyst deciding. <the trade>"),
 * a report's numbers, what fired with it, a refused call. Today's message
 * says the trigger itself, once.
 */
function moreOf(facts: string, autoLine: string | null): string {
  const after = facts.replace(/^(?:Tactical run on \$[A-Z.]+\. |Write-up on \$[A-Z.]+\. |A trigger fired on \$[A-Z.]+: |Your [A-Za-z-]+ on \$[A-Z.]+ fired: )/, "");
  const marker = [": set to Auto, so no analyst decided.", "It made its trade with no analyst deciding."].find((m) => after.includes(m));
  const auto = marker ? after.indexOf(marker) : -1;
  if (marker && auto >= 0) {
    const rest = after.slice(auto + marker.length);
    return autoLine && rest.trimStart().startsWith(autoLine) ? rest.trimStart().slice(autoLine.length) : rest;
  }
  const end = after.search(/[.!?](?= |$)/);
  return end >= 0 ? after.slice(end + 1).replace(/\s+$/, "") : "";
}

/**
 * When the case happened, for the date line: the moment the case saved, else
 * the start of the run it was cut from, else the Writer's run date, else the newest time in its saved
 * inputs, else now.
 */
async function caseNow(c: HeroCase): Promise<Date> {
  if (c.mode === "after-buy") return new Date((c.promptArgs as unknown as AfterBuyArgs).now);
  if (c.source?.at) return new Date(c.source.at);
  if (c.source?.runId) {
    const run = await prisma.researchRun.findUnique({ where: { id: c.source.runId }, select: { startedAt: true } }).catch(() => null);
    if (run?.startedAt) return run.startedAt;
  }
  const day = typeof c.promptArgs.runDate === "string" ? c.promptArgs.runDate : null;
  if (day) return new Date(`${day}T14:00:00Z`);
  const stamps = JSON.stringify(c.promptArgs).match(/20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g) ?? [];
  return stamps.length ? new Date(stamps.sort().at(-1)!) : new Date();
}

/**
 * The request for a case, built by TODAY'S code: its instructions, and for a
 * Writer, trigger fire or a morning run its first message too (the date line,
 * the reads, then the message); a trigger fire's message from the recorded
 * kickoff's facts, a Writer's data block as the run sent it.
 */
function requestFor(c: HeroCase, now: Date, quality: string | null = null, rebuiltFacts = false, calls?: MadeCall[], playbooksToday: string | null = null): { system: string; first?: string; facts?: string; built?: BuiltRequest } {
  if (c.mode === "thesis-writer") {
    // The stock's data as the run sent it; its returns from the statements filed by the case's day; the rest of the first message is today's.
    // Its data block as sent, each situation in it named as today's row builder names it.
    const r = writerRequest(writerArgs(c), { dataBlock: sentFactToday(dataBlockOf(c.messages[0])), quality }, now, calls);
    return { system: r.instructions, first: r.message, built: r };
  }
  if (c.mode === "research-run") {
    // Its book is in its first message (lib/agent/context/the-book.ts): the get_theses read the recorded run made first, taken out of its turn.
    const r = morningRequest(c, now, bookReadOf(c, now), calls);
    const environment = (c.promptArgs.config as { tradingEnvironment?: string | null }).tradingEnvironment === "LIVE" ? "LIVE" : "PAPER";
    return dayFacts(c, r, MORNING_RUN, { now, environment }, rebuiltFacts);
  }
  if (c.mode === "after-buy") {
    // Built by today's engine from the record, with the context recorded as of the fill.
    const p = c.promptArgs as unknown as AfterBuyArgs;
    const { market_numbers, holding_triggers, ...context } = p.context;
    // A recording before expert review 2.5-1 had the holding's lines as their own part: they stand in for its playbook.
    if (context.the_playbook == null && holding_triggers != null) context.the_playbook = holding_triggers;
    // A recording before 2.5-4 has the stock's data without its returns: they are added as of the fill's day.
    if (context.stock_data != null && quality && !context.stock_data.includes("returns, from its filed annual statements")) context.stock_data = stockDataText(context.stock_data, quality);
    // A recording from before it read the analyst's playbooks: written by today's code from the analyst and the thesis (afterBuyPlaybooks).
    context.playbooks ??= playbooksToday as string;
    const r = composeAgentRequest(AFTER_BUY, { now, environment: p.environment ?? "LIVE", message: afterBuyMessage(p.facts) }, { pieces: market_numbers ? [{ id: "market_numbers", text: market_numbers }] : null, context, calls });
    return { system: r.instructions, first: r.message, built: r };
  }
  if (c.mode !== "tactical") return { system: systemFor(c, now) };
  const args = tacticalArgs(c);
  const r = triggerRunRequest(args, { more: moreOf(sentFactToday(factsOf(c.messages[0]) ?? ""), args.autoTrade?.line ?? null) }, now, calls);
  return dayFacts(c, r, recordFor(args), { now, environment: args.environment ?? "PAPER" }, rebuiltFacts);
}

/**
 * A trigger or morning case's request with the facts its run was sent on
 * its day, and a line saying where its facts come from. With
 * `--rebuilt-facts`, or for a case whose run kept no named parts, the facts
 * are written by today's code from the inputs the case saved when it was cut.
 */
function dayFacts(c: HeroCase, built: BuiltRequest, record: AgentRecord, input: { now: Date; environment: "PAPER" | "LIVE" }, rebuilt: boolean): { system: string; first: string; facts: string; built: BuiltRequest } {
  const cutOn = "the inputs the case saved when it was cut";
  if (rebuilt) return { system: built.instructions, first: built.message, facts: `Facts: written by today's code from ${cutOn} (--rebuilt-facts).`, built };
  if (!c.sentFacts) return { system: built.instructions, first: built.message, facts: `Facts: WARNING, written from ${cutOn}, not the run's day: its run kept no named parts (before 2026-11-18).`, built };
  // The facts as sent, each situation in them named as today's row builder names it (lib/agent/yardstick/todays-words.ts).
  const r = withDayFacts(built, record, input, sentFactsToday(c.sentFacts));
  const today = r.today.length ? `; ${r.today.join(", ")} today's code wrote from ${cutOn} (the run wasn't sent ${r.today.length === 1 ? "it" : "them"})` : "";
  return { system: r.request.instructions, first: r.request.message, facts: `Facts: the run's own, as sent on its day (${r.day.join(", ") || "none"})${today}.`, built: r.request };
}

/**
 * A pinned chat case's analyst stocks, from the watchlist it saved (no rows
 * were saved): under the heading its get_theses read has, riding on the
 * newest message as the chat's context does.
 */
function chatBookOf(c: HeroCase): string | null {
  const a = c.promptArgs.scopedAnalyst as { watchlist?: string[]; name?: string } | null | undefined;
  if (!a?.watchlist) return null;
  return analystStocksText({ summary: `${a.watchlist.length} stock${a.watchlist.length === 1 ? "" : "s"} watched.`, data: { watching: a.watchlist } });
}

/** A Writer case's record by playbook: a recording made before 2.5-3 kept lines by name ("Base breakout: 4 trades, 50% win, +0.4R, 21d held, …"), put in today's words by playbook id. */
function recordOf(saved: unknown): Record<string, string> | null {
  if (saved && typeof saved === "object" && !Array.isArray(saved)) return saved as Record<string, string>;
  if (!Array.isArray(saved)) return null;
  const out: Record<string, string> = {};
  for (const line of saved as string[]) {
    const m = /^(.+?): (\d+) trades?, (\d+)% win(?:, ([+-]?[\d.]+)R)?, (\d+)d held/.exec(line);
    const setup = m && SETUPS.find((s) => s.words.name === m[1]);
    if (!m || !setup) continue;
    const trades = Number(m[2]);
    out[setup.id] = recordLine({ trades, wins: Math.round((trades * Number(m[3])) / 100), avgR: m[4] != null ? Number(m[4]) : null, avgHoldDays: Number(m[5]) });
  }
  return out;
}

/** A recorded Writer message's stock data: what sits between its data heading and its closing ask. */
function dataBlockOf(m: ModelMessage | undefined): string {
  const text = !m ? "" : typeof m.content === "string" ? m.content : m.content.map((p) => ("text" in p ? p.text : "")).join("\n\n");
  const banner = "GROUND-TRUTH DATA — use these numbers; do not invent or contradict\n═══════════════════════════════════════════════════════════════════\n";
  const at = text.indexOf(banner);
  const body = at >= 0 ? text.slice(at + banner.length) : text.replace(/^## GROUND-TRUTH DATA[^\n]*\n/, "");
  return body.replace(/\n\n(Write the research note now|Research the stock), then call submit_thesis\.\s*$/, "");
}

/** A Writer case's inputs, as the Writer reads them. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function writerArgs(c: HeroCase): any {
  // Cases saved before step 10 carry the analyst's fields loose on the arguments.
  const p = c.promptArgs;
  const analyst = (p.analyst as Record<string, unknown> | undefined) ?? { name: p.analystName, analystPrompt: p.analystPrompt, minConfidence: p.minConfidence, setupIds: p.setupIds };
  // On a refresh, the stock as the Writer reads it: get_theses's short row, built from the thesis the case saved.
  const e = p.existingThesis as { id: string; status: string; direction: string | null; coreBelief: string | null; company?: string | null; triggers: Trigger[] } | null;
  const ticker = String(p.ticker).toUpperCase();
  const saved = e ? { id: e.id, ticker, status: e.status, direction: e.direction, company: e.company ?? null, coreBelief: e.coreBelief, triggers: e.triggers.map((x) => ({ id: x.id, says: sentenceOf(x), rationale: x.rationale })), situations: [] } : null;
  const stockRow = saved ? (stockFromRead({ ok: true, data: { theses: [saved] } }, e!.id)?.row ?? null) : null;
  // The playbooks with the account's numbers the case saved (none on older cases), and the catalog's seed templates.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { ...p, analyst, stockRow, setupRecord: recordOf(p.setupRecord), setups: setupsForAnalyst(analyst.setupIds as string[], (analyst as any).setupOverrides ?? undefined), playbooks: (id: string) => playbookTemplates(null, id) };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function tacticalArgs(c: HeroCase): any {
  // Cases saved before step 10 carry the analyst as { name, mandate }.
  const p = c.promptArgs as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const a = p.analyst as Record<string, unknown>;
  // The stock as the trigger run reads it: get_theses's saved row (a case
  // saved since step 10), or, for an older case, the row rebuilt from the
  // stock the old prompt was handed.
  // Its situations by today's codes (lib/agent/yardstick/todays-words.ts).
  const saved = rowToday((p.savedRow as Record<string, unknown> | undefined) ?? savedRowFromOldCase(p));
  // At the depth the agent the fire wakes reads it (the trigger run's at a row's).
  const stock = stockFromRead({ ok: true, data: { theses: [saved] } }, String(saved.id), stockDepth(recordFor({ autoTrade: p.autoTrade ?? null })));
  return {
    analyst: { ...a, analystPrompt: (a.analystPrompt ?? a.mandate ?? null) as string | null },
    stock: { ticker: String(saved.ticker), direction: (saved.direction as string | null) ?? null, row: stock?.row ?? null },
    trigger: p.trigger,
    position: p.position ? { peakPrice: p.position.peakPrice ?? null } : null,
    fired: { price: p.fired?.price ?? null },
    capacity: p.capacity ?? null,
    // A case that names its situations takes their text from today's
    // table, so a recorded case prints the guidance a live run prints.
    // The post-trade write-up writes up the trade; a situation asks for a decision it doesn't make (tactical-run.ts).
    situations: p.autoTrade ? null : p.situations?.guidance ? p.situations : stock?.situations ?? null,
    autoTrade: p.autoTrade ?? null,
    // The day's market numbers and account, as the run was sent them, when the case saved them.
    portfolioPieces: p.portfolioPieces ?? null,
    environment: p.environment ?? undefined,
    // The stock's playbook, as its loader writes it (lib/agent/context/playbooks.ts); the write-up reads none.
    playbooks: p.autoTrade ? null : stockPlaybook(saved),
    // The analyst's playbooks in full, the stock's own named; a replay has no record on them.
    analystPlaybooks: p.autoTrade ? null : analystPlaybooksText(setupsForAnalyst((a.setupIds as string[] | undefined) ?? []), (id) => playbookTemplates(null, id), null, rowSetupId(saved)),
  };
}

/** The setup the saved row names, in any of the shapes a case was saved in. */
function rowSetupId(row: Record<string, unknown>): string | null {
  return (row.setup as { id?: string } | undefined)?.id ?? (typeof row.setup === "string" ? row.setup : null) ?? (row.setupId as string | undefined) ?? null;
}

/**
 * The saved row's playbook, as the account's seed has it, written by its
 * loader's own text (thePlaybookText). The row kept its triggers as
 * sentences, not conditions, so a line is on the stock when a saved sentence
 * reads as the line does with every number and chart key taken out ("Sell if
 * below $94.80" for "Sell if below {sellPrice}", "Review every 21 days" for
 * "Review every 30 days"): the same kind of line, as triggerSlot matches it
 * on a live run.
 */
function stockPlaybook(row: Record<string, unknown>): string {
  const id = rowSetupId(row);
  const says = (Array.isArray(row.triggers) ? (row.triggers as Array<{ says?: string }>) : []).map((t) => t.says).filter((x): x is string => typeof x === "string");
  const held = String(row.status ?? row.stance ?? "").toUpperCase().startsWith("HOLD") || row.stance === "held";
  const shape = (x: string) => x.replace(/\{[A-Za-z0-9]+\}|\$?[\d,]*\d(?:\.\d+)?%?/g, "#");
  const onStock = (t: Template) => says.find((x) => shape(x) === shape(sentenceOf(t as unknown as Trigger))) ?? null;
  return thePlaybookText({ ticker: String(row.ticker), held, triggers: [] }, id ? (getSetup(id) ?? null) : null, (sid) => playbookTemplates(null, sid), onStock);
}

function systemFor(c: HeroCase, now: Date): string {
  switch (c.mode) {
    case "research-run":
      return morningRequest(c, now).instructions;
    case "after-buy":
      return requestFor(c, now).system;
    case "portfolio-manager":
    case "market-reviewer":
      return accountRequestOf(c, now).request.instructions;
    default:
      return buildPrincipalSystemPrompt(c.promptArgs as never);
  }
}

/**
 * The morning run's book: the get_theses read the recorded run made first,
 * as the model was handed it. It is taken out of the recorded turn (the
 * call and its result), since the run now starts with it in its first
 * message. Null when the recording has none.
 */
/** Each tool's arguments as the model is sent them in this run (its JSON schema's properties). */
async function toolArgs(tools: ToolSet): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (const [n, t] of Object.entries(tools)) {
    const schema = (await asSchema((t as { inputSchema: never }).inputSchema).jsonSchema) as { properties?: Record<string, unknown> };
    out.set(n, Object.keys(schema.properties ?? {}));
  }
  return out;
}

function bookReadOf(c: HeroCase, now: Date): string | null {
  type Part = { type: string; toolName?: string; toolCallId?: string; output?: { value?: unknown } };
  const parts = (m: ModelMessage) => (Array.isArray(m.content) ? (m.content as Part[]) : []);
  // The first read of the whole book: a read of named stocks is the run's own work, never its book.
  const named = (input: unknown) => ["tickers", "ids"].some((k) => ((input as Record<string, unknown[] | undefined> | undefined)?.[k]?.length ?? 0) > 0);
  const whole = (p: Part & { input?: unknown }) => p.type === "tool-call" && p.toolName === "get_theses" && !named(p.input);
  const at = c.messages.findIndex((m) => m.role === "assistant" && parts(m).some(whole));
  // A run from Dec 5 on was given its book in its first message: the case saved the book's read when it was cut (scripts/hero-case-from-run.ts).
  const shape = (describedTools(c).get_theses as { toModelOutput?: (o: { toolCallId: string; input: unknown; output: unknown }) => { value?: unknown } } | undefined)?.toModelOutput;
  const asSent = (raw: { data?: Record<string, unknown> }, id: string) => {
    // Its rows' situations by today's codes, as every other recorded read (lib/agent/yardstick/todays-words.ts).
    const today = raw.data ? { ...raw, data: getThesesDataToday(raw.data) } : raw;
    // As a live run's first message has it (lib/agent/context/the-book.ts): the read at the book's depth, in the model's shape, built by today's get_theses.
    return bookReadText(((shape ? shape({ toolCallId: id, input: BOOK_READ, output: today }).value : today) as { summary?: string; data?: unknown }) ?? null, now);
  };
  // A run that recorded its book as sent is rebuilt from that book, its own day's; the book the cutter read raw is the
  // cut day's (its accounts and Activity as they were when the case was cut), used only where the run recorded none.
  const sentBook = c.sentFacts?.the_book;
  const saved = (c.promptArgs as { book?: { data?: Record<string, unknown> } }).book;
  if (at < 0) return sentBook ? sentFactToday(sentBook) : saved ? asSent(saved, BOOK_CALL_ID) : null;
  const call = parts(c.messages[at]).find(whole)!;
  const result = c.messages.slice(at + 1).flatMap(parts).find((p) => p.type === "tool-result" && p.toolCallId === call.toolCallId);
  c.messages = c.messages.map((m) => (Array.isArray(m.content) ? ({ ...m, content: parts(m).filter((p) => p.toolCallId !== call.toolCallId) } as ModelMessage) : m));
  const recorded = result?.output?.value as { data?: Record<string, unknown> } | undefined;
  if (!recorded) return bookReadText(null);
  return asSent(recorded, String(call.toolCallId));
}

/** A morning case's request, built by today's code from its inputs. */
function morningRequest(c: HeroCase, now: Date, book: string | null = null, calls?: MadeCall[]) {
  // JSON turned the refusals' dates into strings; the builder wants dates.
  const runInput = c.promptArgs.runInput as { openRefusals?: Array<{ createdAt: string | Date }>; pendingApprovalCount?: number; analyst?: { pendingApprovalCount?: number } };
  for (const r of runInput.openRefusals ?? []) r.createdAt = new Date(r.createdAt);
  // Cases saved before step 10 carry the count on the run input's analyst copy.
  runInput.pendingApprovalCount ??= runInput.analyst?.pendingApprovalCount;
  return dailyRunRequest(c.promptArgs.config as never, runInput as never, now, book, null, calls);
}

/**
 * A trigger case saved before step 10 holds the stock as the old prompt's
 * hand-built object; this is the saved get_theses row built from those
 * fields, so the replay reads the row a live trigger run reads. The fire's
 * time was not saved, so the fired rung carries no "fired" mark; the prompt
 * names it with its id in TRIGGER THAT FIRED.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function savedRowFromOldCase(p: Record<string, any>): Record<string, unknown> {
  const t = p.thesis;
  const held = p.position != null;
  return {
    id: t.id, ticker: t.ticker, status: held ? "HOLDING" : "WATCHING", direction: t.direction, setupId: t.setupId ?? null,
    context: p.context ?? null,
    coreBelief: t.coreBelief,
    // A case recorded before the KPIs gets its two old lists, as the 2026-11-24 migration copied them.
    kpis: t.kpis ?? [...(t.keyAssumptions ?? []), ...(t.invalidationConds ?? [])],
    paid: held ? p.position.avgCost : null,
    position: held ? { quantity: p.position.quantity, avgCost: p.position.avgCost, peakPrice: p.position.peakPrice ?? null } : null,
    triggers: ((t.allTriggers ?? []) as Trigger[]).map((x) => ({ id: x.id, says: sentenceOf(x), rationale: x.rationale })),
    bullCase: { bullets: ((t.bullCaseBullets ?? []) as string[]).map((text) => ({ text })) },
    bearCase: { bullets: ((t.bearCaseBullets ?? []) as string[]).map((text) => ({ text })) },
    researchAge: t.researchAge ?? null,
    researchUpdatedAt: t.researchAge?.lastWrittenAt ?? null,
    heldThroughFloor: p.heldThroughFloor ?? null,
    situations: p.situations?.codes ?? [],
  };
}

function brief(call: Call): string {
  const a = (call.input ?? {}) as Record<string, unknown>;
  const keys = Object.keys(a).filter((k) => a[k] !== undefined && a[k] !== null && k !== "rationale" && k !== "notes" && k !== "structural_unchanged_reason");
  const shown = keys.map((k) => {
    const v = a[k];
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return `${k}=${s.length > 60 ? s.slice(0, 60) + "…" : s}`;
  });
  return `${call.toolName}(${shown.join(", ")})`;
}

/** A tool's model hook, as the SDK calls it. */
const hookOf = (tools: ToolSet, name: string): ModelHook => (tools[name] as { toModelOutput?: ModelHook } | undefined)?.toModelOutput;

/** A read answered from the case's frozen state; when the database fails, the stub answers it and the replay says so, and the case goes on. */
async function frozenAnswer(t: { toolName: string; input?: unknown; toolCallId: string }, frozen: FrozenState, tools: ToolSet): Promise<ModelOutput | null> {
  try {
    return await answerRead(t.toolName, (t.input ?? {}) as Record<string, unknown>, frozen, hookOf(tools, t.toolName), t.toolCallId);
  } catch (err) {
    console.warn(`  (replay: ${t.toolName} not answered from the frozen state, the stub answers it: ${err instanceof Error ? err.message : String(err)})`);
    return null;
  }
}

/**
 * A case's frozen state (lib/agent/yardstick/frozen-reads.ts): the reads its
 * recording made and those its cut kept from the whole run, the rows its run
 * was sent (the book, the trigger run's stock), and the database as of the
 * case's moment when it was cut from a run on an account.
 */
async function frozenOf(c: HeroCase, now: Date, recorded: ModelMessage[]): Promise<FrozenState> {
  const run = c.source?.runId ? await prisma.researchRun.findUnique({ where: { id: c.source.runId }, select: { accountId: true } }).catch(() => null) : null;
  const sent = [c.sentFacts?.the_book, c.sentFacts?.the_stock_row ?? c.sentFacts?.the_stock].map((t) => (t ? sentFactToday(t) : null));
  return frozenState({
    at: now,
    reads: [...readsIn(recorded), ...(c.dayReads?.replies ?? [])],
    sent,
    asOf: run?.accountId ? asOfDatabase(now) : null,
  });
}

/** The agent a case replays: today's record. The chat's request is built elsewhere (systemFor) and makes no up-front calls. */
function recordOfCase(c: HeroCase): AgentRecord | null {
  if (c.mode === "thesis-writer") return writerRecordFor(writerArgs(c));
  if (c.mode === "research-run") return MORNING_RUN;
  if (c.mode === "after-buy") return AFTER_BUY;
  if (c.mode === "tactical") return recordFor({ autoTrade: (c.promptArgs as { autoTrade?: unknown }).autoTrade ?? null } as never);
  if (ACCOUNT_MODES.has(c.mode)) return c.mode === "portfolio-manager" ? PORTFOLIO_MANAGER : c.mode === "look-back" ? LOOK_BACK : MARKET_REVIEWER;
  return null;
}

/** Paper or live, as the case's request is built. */
function environmentOf(c: HeroCase): "PAPER" | "LIVE" {
  const p = c.promptArgs as { environment?: "PAPER" | "LIVE"; config?: { tradingEnvironment?: string | null } };
  if (c.mode === "research-run") return p.config?.tradingEnvironment === "LIVE" ? "LIVE" : "PAPER";
  return p.environment ?? (c.mode === "after-buy" || ACCOUNT_MODES.has(c.mode) ? "LIVE" : "PAPER");
}

/** What a case's run is about, as its up-front calls read it: the ids the case saved, null where it saved none. */
function subjectOfCase(c: HeroCase, record: AgentRecord): Subject {
  const p = c.promptArgs as { ticker?: string; existingThesis?: { id?: string } | null; facts?: AfterBuyFacts };
  const fill = c.mode === "after-buy" ? p.facts : undefined;
  const stock = runStockOf(c);
  const writer = c.mode === "thesis-writer";
  return {
    kind: record.subject,
    userId: c.toolCtx.userId ?? fill?.userId ?? null,
    accountId: c.toolCtx.accountId ?? fill?.accountId ?? null,
    environment: environmentOf(c),
    analystId: c.toolCtx.analystId ?? fill?.analystId ?? null,
    ticker: stock?.ticker ?? (writer && p.ticker ? p.ticker.toUpperCase() : null),
    thesisId: stock?.thesisId ?? (writer ? (p.existingThesis?.id ?? null) : null),
  } as unknown as Subject;
}

/**
 * A record's up-front calls for a case, made as a live run makes them
 * (makeCalls, lib/agent/engine/calls.ts), each answered as the replay answers
 * a read the model makes: a read the case runs for real gets its real reply,
 * any other the case's frozen state through the tool's own hook, else the stub.
 */
async function upFrontCalls(c: HeroCase, record: AgentRecord, now: Date, frozen: FrozenState, live: Record<string, LiveRead> | null): Promise<MadeCall[]> {
  // Every tool, built for the case as describedTools builds its menu: its run's mode and its stock.
  const runMode = c.mode === "after-buy" ? "AFTER_BUY" : c.mode === "thesis-writer" ? "THESIS_WRITER" : c.runMode;
  const runStock = c.mode === "thesis-writer" ? { ticker: String(c.promptArgs.ticker), thesisId: "case-thesis", triggerId: "" } : runStockOf(c);
  const registry = createResearchTools({ runId: "hero-case", userId: "hero", accountId: "hero", runMode, runEnvironment: "PAPER", ...c.toolCtx, ...(runStock ? { runStock } : {}) } as never) as unknown as ToolSet;
  const toolset: ToolSet = {};
  for (const { tool: name } of record.calls ?? []) {
    if (live?.[name]) {
      toolset[name] = live[name] as never;
      continue;
    }
    if (!registry[name]) throw new Error(`${record.id} calls ${name}, which isn't a tool`);
    toolset[name] = {
      inputSchema: registry[name].inputSchema,
      // The answer is already what the model reads (the tool's hook ran in frozenAnswer).
      execute: async (input: unknown, o: { toolCallId: string }) => (await frozenAnswer({ toolName: name, input, toolCallId: o.toolCallId }, frozen, registry)) ?? { type: "json", value: { ok: true, summary: REPLAY_NOT_RUN } },
      toModelOutput: ({ output }: { output: unknown }) => output,
    } as never;
  }
  return makeCalls(record, { subject: subjectOfCase(c, record), now, toolset });
}

/**
 * After the buy's playbooks, for a case recorded before it read them: the
 * analyst's in full, the stock's own named, as their loader writes them
 * (lib/agent/context/playbooks.ts), from the analyst and the thesis as they
 * are today, with the seed's triggers; a replay has no record on them.
 */
async function afterBuyPlaybooks(c: HeroCase): Promise<string | null> {
  const f = (c.promptArgs as unknown as AfterBuyArgs).facts;
  const [a, t] = await Promise.all([
    prisma.agentConfig.findUnique({ where: { id: f.analystId }, select: { accountId: true, setupIds: true } }),
    prisma.thesis.findUnique({ where: { id: f.thesisId }, select: { setupId: true } }),
  ]);
  if (!a) return null;
  const { loadSetupOverrides } = await import("@/lib/agent/knowledge/load-setup-overrides");
  return analystPlaybooksText(setupsForAnalyst(a.setupIds, await loadSetupOverrides(a.accountId)), (id) => playbookTemplates(null, id), null, t?.setupId ?? null);
}

async function runCase(name: string, runs: number, writtenPath: string | null, inSession: boolean, liveSearch = false, inputsOnly = false, rebuiltFacts = false): Promise<{ name: string; passes: number; runs: number; lookFor: string }> {
  const c = JSON.parse(readFileSync(`scripts/hero-cases/${name}.json`, "utf8")) as HeroCase;
  if (ACCOUNT_MODES.has(c.mode)) return runAccountCase(name, c, runs, writtenPath, inputsOnly);
  // Read before its messages are put in today's words, which leave out the recorded reads that name its theses.
  const theses = thesesOfCase(c);
  // The run after a buy runs on the trigger run's model and steps (lib/agent/engine/agents/after-buy.ts).
  const mode = MODES[(c.mode === "after-buy" ? "tactical" : c.mode) as keyof typeof MODES];
  const now = await caseNow(c);
  // The stock's returns, a section of its data (expert review 2.5-4), from the statements filed by the case's day: the Writer's and After the buy's.
  const qualityOf = c.mode === "thesis-writer" ? String(c.promptArgs.ticker) : c.mode === "after-buy" ? (c.promptArgs as unknown as AfterBuyArgs).facts.ticker : null;
  const quality = qualityOf ? await qualityText(qualityOf, now) : null;
  // The recording as it was: a morning run's book read moves into its first message below (bookReadOf), and its triggers are what the recorded edits name.
  const recorded = c.messages;
  // Its record's up-front calls, answered as the model's own reads are; none for a record that lists none.
  const record = recordOfCase(c);
  const calls = record?.calls?.length ? await upFrontCalls(c, record, now, await frozenOf(c, now, recorded), await liveReads(c, inSession)) : undefined;
  const playbooksToday = c.mode === "after-buy" && (c.promptArgs as unknown as AfterBuyArgs).context.playbooks == null ? await afterBuyPlaybooks(c) : null;
  const { system, first, facts, built } = requestFor(c, now, quality, rebuiltFacts, calls, playbooksToday);
  if (facts) console.log(`${name}: ${facts}`);
  // A trigger fire's or a morning run's first message is today's too; the recorded one is replaced.
  if (first != null) c.messages = [{ role: "user", content: first }, ...c.messages.slice(1)];
  // The recorded turns in today's words: a call to a tool that is gone is what it did in today's tools, a renamed situation has its new code and a retired one is left out (lib/agent/yardstick/todays-words.ts).
  const argsOf = await toolArgs(describedTools(c));
  c.messages = inTodaysWords(c.messages, { chat: c.mode === "principal", recorded, keysOf: (t) => argsOf.get(t) ?? null });
  // A chat's analyst book rides on its newest message.
  const book = c.mode === "principal" ? chatBookOf(c) : null;
  const lastUser = c.messages.map((m) => m.role).lastIndexOf("user");
  if (book && lastUser >= 0) {
    const m = c.messages[lastUser];
    const said = typeof m.content === "string" ? [{ type: "text" as const, text: m.content }] : m.content;
    c.messages[lastUser] = { ...m, content: [{ type: "text", text: book }, ...said] } as ModelMessage;
  }
  // Its up-front calls go before its first message, as its run sends them on its record's API (firstMessages, lib/agent/engine/calls.ts).
  if (built?.calls?.length) c.messages = withFirstMessage(c.messages, firstMessages(built, mode.model, record?.api));
  const upFront = new Set((built?.calls ?? []).map((x) => x.toolCallId));
  const tools = describedTools(c);
  const fills = codeFills(c);
  // What the agent was shown, for the yardstick's grades: its instructions and the conversation it was handed.
  const shown = `${system}\n${JSON.stringify(c.messages)}`;
  // Kept beside the runs, so a saved run can be graded again without a model call (scripts/yardstick-regrade.ts).
  if (writtenPath) {
    mkdirSync(`${dirname(writtenPath)}/inputs`, { recursive: true });
    writeFileSync(`${dirname(writtenPath)}/inputs/${name}.txt`, shown);
    // The tool definitions too, as the SDK sends them, so a request check covers them.
    const sent = toolsForModel(mode.model, c.mode === "research-run" ? "chat" : undefined, tools);
    const defs = await Promise.all(Object.entries(sent).map(async ([n, t]) => ({ name: n, description: (t as { description?: string }).description ?? "", schema: await asSchema((t as { inputSchema: never }).inputSchema).jsonSchema, ...((t as { strict?: boolean }).strict != null ? { strict: (t as { strict?: boolean }).strict } : {}) })));
    writeFileSync(`${dirname(writtenPath)}/inputs/${name}.tools.json`, JSON.stringify(defs, null, 1));
  }
  // A recorded tool result is what the model read on the day. Where a tool
  // now hands the model less than the screen (`forModel`), the replay reads
  // what today's model would read — the same as a live run.
  const inputs = new Map<string, unknown>();
  for (const m of c.messages) {
    if (m.role !== "assistant" || !Array.isArray(m.content)) continue;
    for (const p of m.content) if (p.type === "tool-call") inputs.set(p.toolCallId, p.input);
  }
  c.messages = await Promise.all(
    c.messages.map(async (m) => {
      if (m.role !== "tool" || !Array.isArray(m.content)) return m;
      const content = await Promise.all(
        m.content.map(async (p) => {
          const hook = p.type === "tool-result" ? (tools[p.toolName] as { toModelOutput?: (o: { toolCallId: string; input: unknown; output: unknown }) => unknown })?.toModelOutput : undefined;
          // An up-front call's reply is already what the model reads.
          if (!hook || p.type !== "tool-result" || upFront.has(p.toolCallId)) return p;
          const raw = p.output && typeof p.output === "object" && "value" in p.output ? (p.output as { value: unknown }).value : p.output;
          return { ...p, output: (await hook({ toolCallId: p.toolCallId, input: inputs.get(p.toolCallId), output: raw })) as typeof p.output };
        }),
      );
      return { ...m, content } as typeof m;
    }),
  );
  // What the model reads, after the hooks: its instructions and the conversation as sent (the check for words that are gone reads this).
  if (writtenPath) writeFileSync(`${dirname(writtenPath)}/inputs/${name}.model.json`, JSON.stringify({ system, messages: c.messages }, null, 1));
  if (inputsOnly) return { name, passes: 0, runs: 0, lookFor: c.lookFor };
  const model = mode.provider === "anthropic" ? anthropic(mode.model) : c.mode === "research-run" ? openai.chat(mode.model) : openai(mode.model);
  // What a read the replay doesn't run is answered with: the run's own reads and the rows it was sent, and the database as of the case.
  const frozen = await frozenOf(c, now, recorded);

  console.log(`\n# ${name} — ${mode.model}, ${runs} run${runs === 1 ? "" : "s"}, prompt ${system.length.toLocaleString("en-US")} characters, conversation ${JSON.stringify(c.messages).length.toLocaleString("en-US")}`);
  console.log(c.what);
  console.log(`Look for: ${c.lookFor}`);
  if (c.expect) console.log(`Expect: ${JSON.stringify(c.expect)}`);

  let passes = 0;
  let tokensIn = 0, tokensCached = 0, tokensOut = 0;
  const providerOptions: Parameters<typeof generateText>[0]["providerOptions"] =
    mode.provider === "anthropic"
      ? mode.thinkingBudget != null
        ? { anthropic: { thinking: { type: "enabled", budgetTokens: mode.thinkingBudget } } }
        : undefined
      : { openai: { promptCacheKey: `hero-${name}` } };
  // A refused call gets the refusal back and one more turn, as it does in production.
  const live = await liveReads(c, inSession);
  // --live-search: the real web_search, built as the case's run builds it.
  const search = liveSearch
    ? (createResearchTools({ runId: `hero-${name}`, userId: "hero", accountId: "hero", runMode: c.runMode, runEnvironment: "PAPER", ...c.toolCtx } as never) as unknown as Record<string, LiveRead>).web_search
    : null;
  // A Writer that reads gets its record's steps, as in its run, to read and then save.
  // The run after a buy goes on until it answers without a call: it reads, puts the triggers on, writes a note when one is wanted, then its line.
  // A chat goes on as a live chat does (app/api/agent/[mode]/route.ts): until it answers without a call or asks the owner, so it is graded on its whole answer, not its first read.
  const chat = c.mode === "principal" && !c.scoreOn;
  const goesOn = !!(c.scoreOn || live || c.mode === "after-buy" || chat);
  const maxTurns = goesOn ? (c.maxTurns ?? (c.mode === "thesis-writer" ? writerRecordFor(writerArgs(c)).maxSteps : c.mode === "after-buy" ? 8 : chat ? CHAT_TURNS : 3)) : c.mode === "thesis-writer" ? 3 : 2;
  for (let i = 1; i <= runs; i++) {
    const messages: ModelMessage[] = [...c.messages];
    const calls: Call[] = [];
    const reads: Array<{ toolName: string; output: unknown }> = [];
    /** What each read the case runs for real handed the model: the grades count it as shown. */
    const readShown: unknown[] = [];
    let text = "";
    let turns = 0;
    /** Calls the SDK could not match to the schema (a missing field, an enum written as a word). */
    const invalid: Array<{ tool: string; error: string }> = [];
    /** A Writer's saves its decision check refused, each handed back as production's submit_thesis hands it back. */
    const handedBack: Array<{ errors: string[] }> = [];
    /** Whether the runner's work-list message went in. */
    let reminded = false;
    for (let turn = 1; turn <= maxTurns; turn++) {
      turns = turn;
      // The tools as production sends them on this API (toolsForModel): on Responses, optional fields stay optional.
      const result = await generateText({ model, system: cachedSystem(mode.provider, system), messages, tools: cachedTools(mode.provider, toolsForModel(mode.model, c.mode === "research-run" ? "chat" : undefined, tools)), stopWhen: stepCountIs(1), providerOptions });
      tokensIn += result.usage.inputTokens ?? 0;
      tokensCached += result.usage.inputTokenDetails?.cacheReadTokens ?? result.usage.cachedInputTokens ?? 0;
      tokensOut += result.usage.outputTokens ?? 0;
      // A Writer's save runs its own decision check first (validateThesisDecision, as production's submit_thesis); a refused one goes back with the reasons and is not graded.
      const handBacks = new Map<string, unknown>();
      if (c.mode === "thesis-writer") {
        const w = writerArgs(c);
        for (const t of result.toolCalls as Array<{ toolCallId: string; toolName: string; invalid?: boolean; input?: unknown }>) {
          if (t.invalid || t.toolName !== "submit_thesis") continue;
          const v = validateThesisDecision(t.input as never, { mode: w.mode, existingStatus: w.existingThesis?.status ?? null, currentPrice: null });
          if (v.ok) continue;
          handBacks.set(t.toolCallId, { accepted: false, errors: v.errors, instruction: FIX_THESE_FIELDS });
          handedBack.push({ errors: v.errors });
        }
      }
      // A call the schema refuses is refused in production too: it never counts toward a pass.
      const turnCalls: Call[] = result.toolCalls
        .filter((t) => !(t as { invalid?: boolean }).invalid && !handBacks.has((t as { toolCallId: string }).toolCallId))
        .map((t) => ({ toolName: t.toolName, input: { ...(t.input as object), ...(fills[t.toolName]?.() ?? {}) } }))
        // A run's note names its stock by ticker and code finds the thesis (thesisOfTicker): the case's book stands in for it.
        .map((t) => {
          const a = t.input as Record<string, unknown>;
          const id = t.toolName === "write_note" && !a.thesis_id && typeof a.ticker === "string" ? theses[a.ticker.trim().toUpperCase()] : undefined;
          return id ? { ...t, input: { ...a, thesis_id: id } } : t;
        });
      const refusals = new Map<string, string>();
      for (const t of result.toolCalls as Array<{ toolCallId: string; toolName: string; invalid?: boolean; error?: unknown; input?: unknown }>) {
        if (!t.invalid) continue;
        // The reason comes after the whole input: keep the reason, and the triggers it was about.
        const msg = String((t.error as Error)?.message ?? t.error);
        const reason = msg.includes("Error message:") ? msg.slice(msg.indexOf("Error message:")) : msg.slice(-700);
        refusals.set(t.toolCallId, msg);
        const input = (t.input ?? {}) as Record<string, unknown>;
        const triggers = Object.fromEntries(["triggers", "add_triggers", "edit_triggers", "add", "edit", "remove"].filter((k) => input[k] != null).map((k) => [k, input[k]]));
        invalid.push({ tool: t.toolName, error: `${reason.replace(/\s+/g, " ")} — ${JSON.stringify(triggers)}` });
      }
      calls.push(...turnCalls);
      text += (text ? "\n" : "") + result.text;
      // Done when the model answers without a call, or (with scoreOn) decides on the stock.
      // A Writer is done once it calls its save, as its run ends there.
      // A thesis edit or a trade with no note yet is not the end of a look: the run takes its next turn, and is graded on both.
      // Every call is read: a note names its thesis, not its ticker, so a case scored on a ticker would never see it.
      const noteOwed = (c.mode === "tactical" || c.mode === "research-run") && waitsForNote(calls, { firedTrim: firedTrimOf(c), theses });
      const decided =
        turnCalls.length === 0 ||
        (c.mode === "thesis-writer" && turnCalls.some((t) => t.toolName === "submit_thesis")) ||
        (chat ? turnCalls.some((t) => t.toolName === "ask_question") : c.mode !== "after-buy" && !noteOwed && (c.scoreOn ? turnCalls.some((t) => DECIDING.has(t.toolName) && isOn(t, c.scoreOn!)) : !live));
      // A morning run that stops with its stock unanswered gets the runner's one work-list message (lib/agent/work-list-check.ts), once.
      const left = c.scoreOn?.ticker ?? c.scoreOn?.thesisId ?? "the stock";
      if (c.mode === "research-run" && c.scoreOn && turnCalls.length === 0 && !reminded && turn < maxTurns && !calls.some((t) => DECIDING.has(t.toolName) && isOn(t, c.scoreOn!))) {
        reminded = true;
        messages.push(...(result.response.messages as ModelMessage[]), { role: "user", content: workListMessage([{ id: "", ticker: left, status: "", why: "on your work list" }]) });
        continue;
      }
      if (refusals.size === 0 && handBacks.size === 0 && (decided || turn >= (goesOn || noteOwed ? maxTurns : 1))) break;
      // Not there yet: answer every call and let the model go on. A read the
      // case runs for real gets its real reply, as the model would read it;
      // every other call gets a stub and nothing is run.
      const reply = result.response.messages as ModelMessage[];
      messages.push(...reply);
      // The SDK already answers a refused call with its error; answer each call once.
      const answered = new Set(
        reply.flatMap((m) => (m.role === "tool" ? (m.content as Array<{ toolCallId?: string }>).map((p) => p.toolCallId) : [])),
      );
      const unanswered = result.toolCalls.filter((t) => !answered.has(t.toolCallId));
      if (unanswered.length) messages.push({
        role: "tool",
        content: await Promise.all(unanswered.map(async (t) => {
          const read = live?.[t.toolName] ?? (t.toolName === "web_search" ? search : null);
          if (read && !refusals.has(t.toolCallId)) {
            const output = await read.execute(t.input, { toolCallId: t.toolCallId, messages });
            reads.push({ toolName: t.toolName, output });
            // As it goes over the wire: plain JSON (a date as its string, an undefined field left out).
            const forModel = JSON.parse(JSON.stringify(read.toModelOutput ? await read.toModelOutput({ toolCallId: t.toolCallId, input: t.input, output }) : { type: "json" as const, value: output }));
            readShown.push(forModel);
            return { type: "tool-result" as const, toolCallId: t.toolCallId, toolName: t.toolName, output: forModel as { type: "json"; value: never } };
          }
          // A read from the case's frozen state, through the tool's own hook.
          const answer = refusals.has(t.toolCallId) || handBacks.has(t.toolCallId) ? null : await frozenAnswer(t, frozen, tools);
          if (answer) {
            reads.push({ toolName: t.toolName, output: answer.value });
            readShown.push(answer);
            return { type: "tool-result" as const, toolCallId: t.toolCallId, toolName: t.toolName, output: answer as { type: "json"; value: never } };
          }
          return {
            type: "tool-result" as const,
            toolCallId: t.toolCallId,
            toolName: t.toolName,
            output: {
              type: "json" as const,
              value: handBacks.has(t.toolCallId)
                ? (handBacks.get(t.toolCallId) as never)
                : refusals.has(t.toolCallId)
                ? { ok: false, error: refusals.get(t.toolCallId)! }
                : { ok: true, summary: REPLAY_NOT_RUN },
            },
          };
        })),
      });
    }
    // A Writer saves, then tailors the stock's triggers with edit_triggers (T1); it is graded as one submit_thesis in the cases' shape.
    const submitCall = c.mode === "thesis-writer" ? calls.find((x) => x.toolName === "submit_thesis") : undefined;
    let writer: { tailor: Call[]; final: Trigger[]; scored: Call; own: Call[]; priced: Call[]; sales: Map<string, number> } | null = null;
    if (submitCall) {
      const wc = writerCaseOf(c);
      const decision = (submitCall.input ?? {}) as Record<string, unknown>;
      const saved = savedByWriter(decision, wc);
      const t = ["WATCHING", "HOLDING", "PROMOTED"].includes(saved.status)
        ? await tailorTurns({ c, model, modelId: mode.model, system, provider: mode.provider, providerOptions, decision, note: text, saved, wc })
        : { calls: [], text: "", invalid: [], usage: { in: 0, cached: 0, out: 0 } };
      tokensIn += t.usage.in;
      tokensCached += t.usage.cached;
      tokensOut += t.usage.out;
      invalid.push(...t.invalid);
      if (t.text.trim()) text += t.text;
      const final = afterTailoring(saved, decision, wc, t.calls);
      writer = { tailor: t.calls, final, scored: writerInOldShape(submitCall, saved, final, wc, t.calls), own: writerOwnCalls(submitCall, t.calls), priced: writerOwnCalls(submitCall, withKeysPriced(saved, wc, t.calls)), sales: salePricesSaved(saved) };
      calls.push(...t.calls);
    }
    // Graded in the cases' shape: today's one-job calls as the tools they replaced; a call it can't key is listed.
    const { graded: oldShape, unmapped } = writer ? { graded: [writer.scored], unmapped: [] } : explainOldShape(calls, { isChat: c.mode === "principal", firedTrim: firedTrimOf(c), theses });
    const graded = oldShape;
    // An after-buy case is graded on its own calls (lib/agent/yardstick/after-buy.ts); the rest in the cases' shape.
    const afterBuy = c.mode === "after-buy" ? scoreAfterBuy(c.afterBuy!, calls, text, invalid) : null;
    const verdict = afterBuy ?? score(c.expect, graded, text, reads, todayWithNoteless(calls, { isChat: c.mode === "principal", firedTrim: firedTrimOf(c), theses }));
    if (verdict.pass) passes++;
    console.log(`## run ${i} — ${verdict.pass ? "pass" : `fail: ${verdict.why}`}${turns > 1 ? ` (${turns} turns)` : ""}`);
    if (text.trim()) console.log(text.trim().length > 600 ? text.trim().slice(0, 600) + "…" : text.trim());
    for (const call of calls) console.log(`CALL ${brief(call)}`);
    for (const bad of invalid) console.log(`INVALID ${bad.tool}: ${bad.error}`);
    for (const h of handedBack) console.log(`HANDED BACK submit_thesis: ${h.errors.join(" | ").slice(0, 300)}`);
    for (const u of unmapped) console.log(`UNMAPPED ${u.toolName} (${u.why}): ${JSON.stringify(u.input).slice(0, 300)}`);
    for (const r of reads) console.log(`READ ${r.toolName}: ${String((r.output as { summary?: string; error?: string })?.summary ?? (r.output as { error?: string })?.error ?? "").slice(0, 240)}`);
    if (writer) console.log(`TRIGGERS AFTER ${writer.final.map((t) => sentenceOf(t)).join(" | ") || "(none)"}`);
    const triggerFields = graded.map((c) => {
      const a = (c.input ?? {}) as Record<string, unknown>;
      return { tool: c.toolName, ...Object.fromEntries(["triggers", "add_triggers", "edit_triggers"].filter((k) => a[k] != null).map((k) => [k, a[k]])) };
    });
    // A read the case runs for real is part of what the run was shown.
    // A Writer's prices and numbers are graded on what it wrote itself: its decision and its trigger edits, keys and references unpriced.
    const gradedOn = readShown.length ? `${shown}\n${JSON.stringify(readShown)}` : shown;
    const gradeCalls = writer ? writer.own : graded;
    const grades = { ...grade({ calls: gradeCalls, narration: text }, gradedOn, c.grade ?? {}), ...(afterBuy ? { floorAttempts: afterBuy.floorAttempts } : {}) };
    // A sale moved by a key is read at the number code writes for it.
    if (writer) grades.saleLoosened = saleLoosened(writer.priced, new Map([...salePricesShown(gradedOn), ...writer.sales]));
    console.log(`GRADES ${JSON.stringify(grades)}`);
    if (writtenPath) appendFileSync(writtenPath, JSON.stringify({ case: name, mode: c.mode, run: i, pass: verdict.pass, why: verdict.why, grades, narration: text.trim(), saved: writtenBy(calls), triggerFields, invalid, handedBack, unmapped, graded, gradeCalls, ...(readShown.length ? { readShown } : {}), calls: calls.map((c) => ({ tool: c.toolName, input: c.input })) }) + "\n");
  }
  console.log(`\n${name}: ${passes}/${runs} pass — tokens in ${tokensIn.toLocaleString("en-US")} (${tokensCached.toLocaleString("en-US")} cached), out ${tokensOut.toLocaleString("en-US")}`);
  return { name, passes, runs, lookFor: c.lookFor };
}

/** An account case's record, and its request from its facts: the day's as its run was sent them, the rest written when it was cut. */
function accountRequestOf(c: HeroCase, now: Date, calls?: MadeCall[]) {
  const record = recordOfCase(c)!;
  const p = c.promptArgs as { environment?: "PAPER" | "LIVE"; message?: string; stocks?: string[] };
  const input = { now, environment: p.environment ?? "LIVE", message: p.message || null, ...(p.stocks ? { stocks: p.stocks } : {}) };
  const facts = { ...(c.sentFacts ?? {}), ...(c.cutFacts ?? {}) };
  return { record, input, ...accountRequest(record, sentFactsToday(facts), input, calls) };
}

/** The Portfolio Manager's or the look back's tools as its run builds them (managerArgs): its record's, made for its run, described and never run. */
function managerTools(c: HeroCase, record: AgentRecord, held: string[], book: string[]): ToolSet {
  const env = (c.promptArgs as { environment?: string }).environment === "PAPER" ? "PAPER" : "LIVE";
  const runMode = record === LOOK_BACK ? LOOK_BACK_RUN_MODE : "PORTFOLIO_MANAGER";
  const all = createResearchTools({ runId: "hero-case", userId: "hero", accountId: "hero", runMode, subject: "account", runEnvironment: env, positionTickers: held, watchlist: book } as never) as Record<string, { description?: string; inputSchema: unknown; toModelOutput?: unknown }>;
  return Object.fromEntries(record.tools.filter((n) => all[n]).map((n) => [n, { description: all[n].description, inputSchema: all[n].inputSchema, toModelOutput: all[n].toModelOutput }])) as ToolSet;
}

type ToModel = (o: { toolCallId: string; input: unknown; output: unknown }) => unknown;

/**
 * A get_theses read by name in an account replay: the day's rows the case
 * kept, in the shape the model reads them.
 * A stock whose row wasn't recorded that day comes back with its thesis id
 * and status only, and says so. A read with no tickers (a list) is answered
 * from the case's frozen state instead.
 */
async function dayRead(c: HeroCase, call: { toolCallId: string; input: unknown }, shape: ToModel | undefined): Promise<unknown> {
  const rows = c.dayReads?.get_theses ?? {};
  const asked = ((call.input ?? {}) as { tickers?: string[] }).tickers ?? [];
  const pick = { tickers: [...new Set(asked.map((t) => t.trim().toUpperCase()).filter(Boolean))] };
  const shaped = async (raw: object) => (shape ? await shape({ toolCallId: call.toolCallId, input: call.input, output: raw }) : { type: "json", value: raw }) as { type: string; value: Record<string, unknown> };
  const full = pick.tickers.filter((t) => rows[t] && !rows[t].notRecorded).map((t) => rows[t]);
  const thin = pick.tickers.filter((t) => rows[t]?.notRecorded).map((t) => ({ ticker: t, thesis_id: rows[t].id, status: rows[t].status, analyst: rows[t].analyst }));
  const unknown = pick.tickers.filter((t) => !rows[t]);
  const summary = [
    `${full.length} stock${full.length === 1 ? "" : "s"} with its row.`,
    thin.length ? `${thin.map((x) => x.ticker).join(", ")}: no row was recorded for ${thin.length === 1 ? "it" : "them"} that day; the stock table's line is what there is, and the thesis id is below.` : "",
    unknown.length ? `${unknown.join(", ")}: not one of our stocks.` : "",
  ].filter(Boolean).join(" ");
  const out = await shaped({ ok: true, ui: "tool-ui", summary, data: { count: full.length, theses: full }, sources: [] });
  if (thin.length && out.type === "json") out.value = { ...out.value, data: { ...((out.value.data as object) ?? {}), notRecorded: thin } };
  return JSON.parse(JSON.stringify(out));
}

/**
 * What a call the replay doesn't run is answered with, said of the call (a case's live reads do run). It says nothing
 * new is coming, so a run decides from the facts it has: "this call was recorded, not executed" read as a failed
 * read, and runs asked again until their turns ran out (nvda-declined-sale run 2 read its earnings and the news
 * twice, docu-chat said the reads came back "cached non-results"; F3, Dec 7; words from the second read of #1331).
 */
const REPLAY_NOT_RUN = "Replay: this call is not run. If it was a trade, a note or a trigger change, it counts as made; if it was a read, it has nothing to add to the facts already in front of you, so decide from those.";

/** The reads that, with nothing frozen to answer them, are said not to run: the case has the day's facts and rows only. */
const NOT_RUN = new Set(["get_stocks", "web_search", "get_sec_filings"]);

/**
 * A Portfolio Manager, look back or Market Reviewer case (lib/agent/yardstick/account-cases.ts):
 * today's instructions and its run's facts, the whole run, graded by its
 * agent's rules. The Portfolio Manager and the look back go on turn by turn,
 * as their runs' steps do, until each answers with its write-up and no call:
 * their reads of the stocks get the day's rows, their other reads the case's
 * frozen state (the run's own replies, and the database as of its moment),
 * their writes a stub, and nothing is run. The Market Reviewer is its one
 * call, with OpenAI's web search live: the search reads today's web, so a
 * case grades how it reads its day's facts, not what the search found.
 */
async function runAccountCase(name: string, c: HeroCase, runs: number, writtenPath: string | null, inputsOnly: boolean): Promise<{ name: string; passes: number; runs: number; lookFor: string }> {
  // The Portfolio Manager and the look back: turn by turn, the tools made the same way (managerArgs).
  const pm = c.mode === "portfolio-manager" || c.mode === "look-back";
  const now = await caseNow(c);
  // Its record's up-front calls, answered from the case's frozen state as the model's own reads are.
  const own = recordOfCase(c)!;
  const calls = own.calls?.length ? await upFrontCalls(c, own, now, await frozenOf(c, now, []), null) : undefined;
  const { record, input, request, missing } = accountRequestOf(c, now, calls);
  // Its first message as its run sends it: its up-front calls before it (lib/agent/engine/calls.ts).
  const opening = firstMessages(request, record.model, record.api);
  const day = Object.keys(c.sentFacts ?? {});
  const cut = Object.keys(c.cutFacts ?? {});
  const none = missing.filter((id) => !cut.includes(id));
  console.log(`${name}: Facts: the run's own, as sent on its day (${day.join(", ") || "none"}); written at the cut as of its moment (${cut.join(", ") || "none"})${none.length ? `; nothing that day: ${none.join(", ")}` : ""}.`);
  const rows = c.dayReads?.get_theses ?? {};
  const held = Object.values(rows).filter((r) => r.status === "HOLDING").map((r) => String(r.ticker));
  const tools = pm ? managerTools(c, record, held, Object.keys(rows)) : {};
  const shown = `${request.instructions}\n${JSON.stringify(opening)}`;
  if (writtenPath) {
    mkdirSync(`${dirname(writtenPath)}/inputs`, { recursive: true });
    writeFileSync(`${dirname(writtenPath)}/inputs/${name}.txt`, shown);
    const defs = await Promise.all(Object.entries(toolsForModel(record.model, record.api, tools)).map(async ([n, t]) => ({ name: n, description: (t as { description?: string }).description ?? "", schema: await asSchema((t as { inputSchema: never }).inputSchema).jsonSchema })));
    writeFileSync(`${dirname(writtenPath)}/inputs/${name}.tools.json`, JSON.stringify(pm ? defs : [{ name: "web_search", provider: "openai.tools.webSearch" }], null, 1));
    // What the model reads, as every case writes it (scripts/request-tokens.ts counts it).
    writeFileSync(`${dirname(writtenPath)}/inputs/${name}.model.json`, JSON.stringify({ system: request.instructions, messages: opening }, null, 1));
  }
  console.log(`\n# ${name} — ${record.model}, ${record.name}, instructions ${request.instructions.length.toLocaleString("en-US")} characters, first message ${request.message.length.toLocaleString("en-US")}, ${pm ? `${Object.keys(tools).length} tools` : "OpenAI's web search"}${pm ? `, ${Object.keys(rows).length} stocks' rows (${Object.values(rows).filter((r) => !r.notRecorded).length} recorded)` : ""}`);
  console.log(c.what);
  console.log(`Look for: ${c.lookFor}`);
  if (inputsOnly) return { name, passes: 0, runs: 0, lookFor: c.lookFor };
  if (!c.account) throw new Error(`${name} has no grade (account)`);
  const frozen = await frozenOf(c, now, []);

  const model = modelFor(record.model, { runId: null, call: "Main", source: "hero-case", api: record.api } as never);
  const providerOptions = { openai: { promptCacheKey: `hero-${name}` } };
  let passes = 0;
  let tokensIn = 0, tokensOut = 0;
  for (let i = 1; i <= runs; i++) {
    let graded: Graded;
    let said = "";
    const calls: Call[] = [];
    const invalid: Array<{ tool: string; error: string }> = [];
    let turns = 0;
    let reply: { digest?: string; notes?: ReviewNoteLike[] } = {};
    let searches: string[] = [];
    let error: string | null = null;
    if (pm) {
      // Turn by turn, as its run's steps: until its write-up, with no call.
      const messages: ModelMessage[] = [...opening];
      const maxTurns = c.maxTurns ?? 12;
      for (let turn = 1; turn <= maxTurns; turn++) {
        turns = turn;
        const r = await generateText({ model, system: cachedSystem("openai", request.instructions), messages, tools: cachedTools("openai", toolsForModel(record.model, record.api, tools)), stopWhen: stepCountIs(1), providerOptions });
        tokensIn += r.usage.inputTokens ?? 0;
        tokensOut += r.usage.outputTokens ?? 0;
        const all = r.toolCalls as Array<{ toolCallId: string; toolName: string; input: unknown; invalid?: boolean; error?: unknown }>;
        for (const t of all) {
          if (t.invalid) invalid.push({ tool: t.toolName, error: String((t.error as Error)?.message ?? t.error).slice(-400) });
          else calls.push({ toolName: t.toolName, input: t.input });
        }
        if (!all.length) {
          said = r.text;
          break;
        }
        messages.push(...(r.response.messages as ModelMessage[]));
        const answered = new Set((r.response.messages as ModelMessage[]).flatMap((m) => (m.role === "tool" ? (m.content as Array<{ toolCallId?: string }>).map((p) => p.toolCallId) : [])));
        const open = all.filter((t) => !answered.has(t.toolCallId));
        if (!open.length) continue;
        messages.push({
          role: "tool",
          content: await Promise.all(
            open.map(async (t) => ({
              type: "tool-result" as const,
              toolCallId: t.toolCallId,
              toolName: t.toolName,
              output: (t.toolName === "get_theses" && !t.invalid && ((t.input as { tickers?: string[] } | undefined)?.tickers?.length ?? 0) > 0
                ? await dayRead(c, t, (tools.get_theses as { toModelOutput?: ToModel } | undefined)?.toModelOutput)
                : ((t.invalid ? null : await frozenAnswer(t, frozen, tools)) ??
                  { type: "json", value: NOT_RUN.has(t.toolName) ? { ok: false, error: "Replay: this read isn't run; the case has its day's facts and stock rows only." } : { ok: true, summary: REPLAY_NOT_RUN } })) as { type: "json"; value: never },
            })),
          ),
        });
      }
      graded = c.mode === "look-back"
        ? gradeLookBack(c.account as LookBackGrade, { writeup: said, calls })
        : gradeManager(c.account as ManagerGrade, { writeup: said, calls, held, thesisOf: (t) => (rows[t]?.id as string | undefined) ?? null });
    } else {
      // Its call, as its run makes it (runAgent): its reply is data, with OpenAI's web search. Its get_theses isn't
      // given here: a Market Reviewer case has no day's rows to answer it from (Hindsight Issues ER-138).
      try {
        const r = await generateText({
          model,
          system: request.instructions,
          ...firstTurn(request, record.model, record.api),
          tools: toolsForModel(record.model, record.api, { web_search: openai.tools.webSearch({}) }) as ToolSet,
          output: Output.object({ schema: jsonSchema(record.reply!.schema(input)), name: record.reply!.name }),
          ...(record.maxOutputTokens ? { maxOutputTokens: record.maxOutputTokens } : {}),
          stopWhen: stepCountIs(record.maxSteps),
          providerOptions,
        });
        tokensIn += r.usage.inputTokens ?? 0;
        tokensOut += r.usage.outputTokens ?? 0;
        reply = (r.output ?? {}) as typeof reply;
        searches = r.steps.flatMap((s) => (s.toolResults ?? []).flatMap((x) => {
          const action = (x.output as { action?: { type?: string; query?: string } } | undefined)?.action;
          return action?.type === "search" && action.query ? [action.query] : [];
        }));
      } catch (err) {
        error = NoObjectGeneratedError.isInstance(err) ? "The reply wasn't the shape asked for." : err instanceof Error ? err.message : String(err);
      }
      said = reply.digest ?? "";
      graded = error ? { pass: false, broken: [`the call failed: ${error}`], seen: {} } : gradeReviewer(c.account as ReviewerGrade, { digest: said, notes: reply.notes ?? [] });
    }
    if (graded.pass) passes++;
    console.log(`## run ${i} — ${graded.pass ? "pass" : `fail: ${graded.broken.length} broken`}${turns > 1 ? ` (${turns} turns)` : ""}`);
    for (const b of graded.broken) console.log(`BROKEN ${b}`);
    if (said.trim()) console.log(said.trim().length > 900 ? said.trim().slice(0, 900) + "…" : said.trim());
    for (const n of reply.notes ?? []) console.log(`NOTE ${n.tickers.join(",")} · ${n.impact} · ${n.effect}: ${n.text.replace(/\s+/g, " ").slice(0, 200)}`);
    if (searches.length) console.log(`SEARCHED ${searches.map((q) => `“${q}”`).join(" · ")}`);
    for (const call of calls) console.log(`CALL ${brief(call)}`);
    for (const bad of invalid) console.log(`INVALID ${bad.tool}: ${bad.error}`);
    console.log(`GRADES ${JSON.stringify(graded.seen)}`);
    if (writtenPath) appendFileSync(writtenPath, JSON.stringify({ case: name, mode: c.mode, run: i, pass: graded.pass, broken: graded.broken, seen: graded.seen, said: said.trim(), notes: reply.notes ?? [], narration: said.trim(), saved: [...writtenBy(calls), ...(reply.notes ?? []).map((n) => ({ tool: "market_note", field: "text", text: n.text }))], searches, invalid, calls: calls.map((x) => ({ tool: x.toolName, input: x.input })) }) + "\n");
  }
  console.log(`\n${name}: ${passes}/${runs} pass — tokens in ${tokensIn.toLocaleString("en-US")}, out ${tokensOut.toLocaleString("en-US")}`);
  return { name, passes, runs, lookFor: c.lookFor };
}

async function main() {
  const args = process.argv.slice(2);
  const runsAt = args.indexOf("--runs");
  const runs = runsAt >= 0 ? Number(args[runsAt + 1]) : 6;
  const writtenAt = args.indexOf("--written");
  const writtenPath = writtenAt >= 0 ? args[writtenAt + 1] : null;
  const names = args.includes("--all")
    ? readdirSync("scripts/hero-cases").filter((f) => f.endsWith(".json") && f !== "account-grades.json").map((f) => f.replace(/\.json$/, "")).sort()
    : args.filter((a) => !a.startsWith("--") && a !== String(runs) && a !== writtenPath);
  if (names.length === 0) throw new Error("usage: hero-case.ts <case>... | --all  [--runs N] [--print]");
  // --print: each case's system prompt, built as a run builds it, and no model call.
  if (args.includes("--print")) {
    for (const name of names) {
      const c = JSON.parse(readFileSync(`scripts/hero-cases/${name}.json`, "utf8")) as HeroCase;
      console.log(`===== ${name} (${c.mode})\n${systemFor(c, await caseNow(c))}`);
    }
    return;
  }
  const results = [];
  const inSession = args.includes("--live-reads-in-session");
  // --inputs-only: save what each case is shown (beside --written) and call no model.
  // --rebuilt-facts: a trigger or morning case's facts written by today's code from what the case saved, not as its run was sent them (to score a change to how a fact is written).
  for (const name of names) results.push(await runCase(name, runs, writtenPath, inSession, args.includes("--live-search"), args.includes("--inputs-only"), args.includes("--rebuilt-facts")));
  console.log("\n| Case | Pass | Looks for |\n|---|---|---|");
  for (const r of results) console.log(`| ${r.name} | ${r.passes}/${r.runs} | ${r.lookFor} |`);
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
