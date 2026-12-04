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
 */
import { readFileSync, writeFileSync } from "fs";
import { prisma } from "@/lib/prisma";
import type { ModelMessage } from "ai";
import { buildRunInput } from "@/lib/agent/run-input";
import { resolveAlpacaCredentials } from "@/lib/actions/api-keys.actions";
import { getWatchlistSymbols } from "@/lib/agent/watchlist-symbols";
import { BRIEF_FIELDS } from "@/lib/agent/analyst-brief";
import { createResearchTools } from "@/lib/agent/tools";
import { loadLevelSources, resolveThesisLadder } from "@/lib/agent/triggers/load-levels";
import { loadExistingThesis, loadWriterAnalyst } from "@/lib/agent/run-thesis-writer";
import { etDateOf } from "@/lib/market-data/intraday-window";
import { factsSentFirst, REQUEST_ROLE, type RequestRecord } from "@/lib/agent/run-requests";
import type { DayFacts } from "@/lib/agent/yardstick/day-facts";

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
    const c = JSON.parse(readFileSync(file, "utf8")) as { mode: string; source?: { runId?: string }; sentFacts?: DayFacts };
    if (c.mode !== "tactical" && c.mode !== "research-run") { console.log(`${name}: a ${c.mode} case; only trigger and morning cases read the day's facts`); continue; }
    if (!c.source?.runId) { console.log(`${name}: no source.runId`); continue; }
    const facts = await sentFactsOf(c.source.runId);
    if (!facts) { console.log(`${name}: its run kept no named parts; its facts stay as it was cut`); continue; }
    // Kept just before `source`, as a cut writes it.
    const out = Object.fromEntries(Object.entries(c).filter(([k]) => k !== "sentFacts").flatMap(([k, v]) => (k === "source" ? [["sentFacts", facts], [k, v]] : [[k, v]])));
    writeFileSync(file, caseJson(out));
    console.log(`${name}: ${Object.keys(facts).join(", ")}`);
  }
}

async function main() {
  if (process.argv[2] === "--sent-facts") return addSentFacts(process.argv.slice(3));
  const [runId, tickerArg, name, flag, atTool] = process.argv.slice(2);
  if (!runId || !tickerArg || !name || (flag && (flag !== "--at" || !atTool))) throw new Error("usage: hero-case-from-run.ts <runId> <TICKER|-> <case-name> [--at <tool>]");
  const ticker = tickerArg.toUpperCase();
  const run = await prisma.researchRun.findUniqueOrThrow({ where: { id: runId }, select: { mode: true, parameters: true, agentConfigId: true, userId: true, startedAt: true, environment: true } });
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
    notes.push("promptArgs.savedRow is the stock as it is today: the playbook and situations are built from it; the stock's row the model reads is sentFacts.the_stock, the run's own, when the run kept it.");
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
  const out = {
    what: `${ticker} ${etDateOf(run.startedAt)}, ${run.mode} run ${runId} for ${analyst.name}. FILL IN: what the decision point is.`,
    lookFor: "FILL IN: the question the replay answers.",
    ...(sentFacts ? { sentFacts } : {}),
    source: { runId, ticker, thesisId, cutBeforeMessage: cut, theRunDid: decided, notes },
    expect: { call: [{ tool: "update_thesis" }], never: [] },
    mode, runMode, promptArgs, toolCtx, messages: kept,
  };
  const file = `scripts/hero-cases/${name}.json`;
  writeFileSync(file, caseJson(out));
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
  const record = rows.map((r) => JSON.parse(r.content) as { call: string; requests: Array<{ messages?: Array<{ role: string; content: unknown }> }> }).find((r) => r.call === "Research");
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
  writeFileSync(file, caseJson(out));
  console.log(`${file}: the run's first message, ${text.length.toLocaleString("en-US")} characters`);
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
  writeFileSync(file, caseJson(out));
  console.log(`${file}: ${cut} messages kept of ${messages.length}; the chat then did: ${answered.join(" | ")}`);
  console.log("note: the owner's words are copied as they are — paraphrase them before the file is committed.");
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
